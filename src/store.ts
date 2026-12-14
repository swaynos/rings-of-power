import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync, openSync, closeSync, existsSync, constants, fstatSync, lstatSync, readSync, writeSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { assertCurrent, invariant, SCHEMA, STORE_SCHEMA, type Workflow } from "./schema.js";
import { StorageBudget, StorageBlockedError, type StoragePolicy } from "./storage-budget.js";
import { decodeEvent, encodeEvent } from "./event-record.js";
export { StorageBudget, StorageBlockedError } from "./storage-budget.js";

function validateStoreContract(probe: DatabaseSync) {
  if (!probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='contract'").get()) throw new Error("statePath refers to a database that is not a Rings store");
  const rows = probe.prepare("SELECT version FROM contract LIMIT 2").all() as Array<{ version: number }>;
  if (rows.length !== 1 || ![SCHEMA, STORE_SCHEMA].includes(rows[0]!.version as 1 | 2)) throw new Error(`Unsupported Rings store schema; expected ${SCHEMA}. No migration is supported.`);
  const count = (probe.prepare("SELECT count(*) AS n FROM workflows").get() as { n: number }).n;
  const indexed = !!probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='session_index'").get();
  if (count && !indexed) throw new Error("Unsupported Rings store layout: session index required. Preserve history and start fresh; no migration is supported.");
  if (indexed) probe.prepare("SELECT sessionID,workflow FROM session_index LIMIT 0").all();
}

function readonlyCantOpen(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const e = error as { errcode?: unknown; errno?: unknown; code?: unknown; name?: unknown; message?: unknown };
  if (typeof e.errcode === "number") return Number.isInteger(e.errcode) && (e.errcode & 255) === 14;
  if (e.name === "SQLiteError" && typeof e.errno === "number") return Number.isInteger(e.errno) && (e.errno & 255) === 14;
  return e.code === "SQLITE_CANTOPEN" || e.code === "ERR_SQLITE_ERROR" && e.errcode === undefined
    && typeof e.message === "string" && /^unable to open database file$/i.test(e.message);
}

function requireNoSidecars(path: string) {
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    try { lstatSync(path + suffix); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
    throw new Error("Read-only Store fallback refused: SQLite sidecar present; never ignore pending journal state.");
  }
}

export const storeLimits = { copyBytes: 256 * 1024 * 1024, chunkBytes: 1024 * 1024, recordBytes: 16 * 1024 * 1024, historyBytes: 256 * 1024 * 1024, millis: 30000 } as const;
export class StoreResourceError extends Error {
  constructor(message: string) { super(`Rings store resource limit: ${message}. Preserve the store; no reset or partial history proof is authorized.`); this.name = "StoreResourceError"; }
}
type ReadPolicy = { maxBytes?: number; chunkBytes?: number; maxMillis?: number; now?: () => number; deadline?: number; fallback?: (work: () => () => void) => () => void };
function storeImage(path: string, policy: ReadPolicy, destination?: string) {
  const maxBytes = policy.maxBytes ?? storeLimits.copyBytes;
  const chunkBytes = policy.chunkBytes ?? storeLimits.chunkBytes;
  const maxMillis = policy.maxMillis ?? storeLimits.millis;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 100 || !Number.isSafeInteger(chunkBytes) || chunkBytes < 1 || chunkBytes > storeLimits.chunkBytes
    || !Number.isFinite(maxMillis) || maxMillis <= 0) throw new Error("Invalid bounded store read policy");
  const now = policy.now ?? Date.now; const deadline = policy.deadline ?? now() + maxMillis;
  const before = lstatSync(path, { bigint: true });
  if (!before.isFile() || before.nlink !== 1n) throw new Error("Read-only Store fallback requires a regular single-link file.");
  if (before.size > BigInt(maxBytes)) throw new StoreResourceError(`fallback file has ${before.size} bytes; maximum is ${maxBytes}`);
  const identity = (s: typeof before) => [s.dev, s.ino, s.size, s.mode, s.uid, s.gid, s.nlink, s.mtimeNs, s.ctimeNs].join(":");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  let output: number | undefined;
  try {
    if (identity(fstatSync(fd, { bigint: true })) !== identity(before)) throw new Error("Store changed during read-only fallback.");
    if (destination) output = openSync(destination, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    const buffer = Buffer.allocUnsafe(chunkBytes); const header = Buffer.alloc(100); const hash = createHash("sha256");
    let position = 0;
    for (;;) {
      if (now() > deadline) throw new StoreResourceError("fallback read deadline exceeded");
      const count = readSync(fd, buffer, 0, Math.min(chunkBytes, maxBytes - position + 1), position);
      if (!count) break;
      if (position + count > maxBytes) throw new StoreResourceError(`fallback grew beyond ${maxBytes} bytes`);
      if (position < header.length) buffer.copy(header, position, 0, Math.min(count, header.length - position));
      hash.update(buffer.subarray(0, count));
      if (output !== undefined) for (let written = 0; written < count;) {
        const size = writeSync(output, buffer, written, count - written);
        if (!size) throw new Error("Private store copy made no write progress");
        written += size;
      }
      position += count;
    }
    if (identity(fstatSync(fd, { bigint: true })) !== identity(before)
      || identity(lstatSync(path, { bigint: true })) !== identity(before)) throw new Error("Store changed during read-only fallback.");
    if (BigInt(position) !== before.size) throw new Error("Store changed during read-only fallback.");
    return { header, fingerprint: identity(before) + ":" + hash.digest("hex") };
  } finally { if (output !== undefined) closeSync(output); closeSync(fd); }
}

/** Existing-file preflight; the returned guard must run just before writable open.
 * The injectable read-only opener permits testing runtime-specific open/query
 * failures without replacing SQLite globally or weakening contract validation.
 */
export function preflightExistingStore(path: string, openReadonly: (path: string, options: { readOnly: true }) => DatabaseSync = (file, options) => new DatabaseSync(file, options), policy: ReadPolicy = {}): (() => void) | undefined {
  const now = policy.now ?? Date.now;
  const boundedPolicy = { ...policy, now, deadline: now() + (policy.maxMillis ?? storeLimits.millis) };
  const validate = (file: string) => {
    let probe: DatabaseSync | undefined;
    try { probe = openReadonly(file, { readOnly: true }); validateStoreContract(probe); }
    finally { probe?.close(); }
  };
  try { validate(path); return; }
  catch (error) { if (!readonlyCantOpen(error)) throw error; }
  return (policy.fallback ?? (work => work()))(() => {
  requireNoSidecars(path);
  const image = storeImage(path, boundedPolicy);
  if (!image.header.subarray(0, 16).equals(Buffer.from("SQLite format 3\0"))
    || image.header[18] !== 2 || image.header[19] !== 2) throw new Error("Read-only Store fallback requires a sidecar-free WAL database.");
  const recheck = () => {
    requireNoSidecars(path);
    if (storeImage(path, boundedPolicy).fingerprint !== image.fingerprint) throw new Error("Store changed during read-only fallback.");
    requireNoSidecars(path);
  };
  recheck();
  const temporary = mkdtempSync(join(tmpdir(), "rings-store-probe-"));
  try {
    chmodSync(temporary, 0o700);
    const copy = join(temporary, "image.sqlite");
    if (storeImage(path, boundedPolicy, copy).fingerprint !== image.fingerprint) throw new Error("Store changed during read-only fallback.");
    chmodSync(copy, 0o600);
    recheck();
    // Immutable is safe only for this new private copy, never the live path.
    validate(pathToFileURL(copy).href + "?immutable=1");
    recheck();
    return recheck;
  } finally { rmSync(temporary, { recursive: true, force: true }); }
  });
}

/** Bounded read-only validation of an existing store remains available while a
 * durable resource fence blocks managed writes. It takes the same domain
 * reservation and enforces current resource health; only the persisted fence
 * is ignored, exactly as clear/recoverStop do for explicit human recovery. */
export function fencedReadOnlyValidation<A>(budget: StorageBudget, path: string, work: () => A): A {
  return budget.exclusive(status => {
    const bytes = Number(lstatSync(path).size);
    if (bytes > storeLimits.copyBytes || status.freeBytes - bytes < budget.limits.freeBytes + budget.limits.overheadBytes)
      throw new StoreResourceError("cold-store private copy cannot fit within the free-space reserve");
    return work();
  }, true);
}

export function storeOpenDiagnostic(path: string, error: unknown): string {
  const sizes = ["", "-wal", "-shm"].map(suffix => {
    try { const stat = lstatSync(path + suffix); return `${suffix || "main"}=${stat.isFile() ? stat.size + " bytes" : "not a regular file"}`; }
    catch (cause) { return `${suffix || "main"}=${(cause as NodeJS.ErrnoException).code ?? "unavailable"}`; }
  });
  const cause = error as { name?: unknown; message?: unknown; code?: unknown; errno?: unknown; errcode?: unknown; cause?: unknown } | null;
  const fields = cause && typeof cause === "object"
    ? Object.fromEntries(["name", "message", "code", "errno", "errcode"].flatMap(key => {
      const value = cause[key as keyof typeof cause];
      return ["string", "number"].includes(typeof value) ? [[key, String(value).slice(0, 2000)]] : [];
    })) : { message: String(error).slice(0, 2000) };
  return `statePath=${path}; ${sizes.join("; ")}; cause=${JSON.stringify(fields)}`;
}

/** SQLite commits the projection, event, deduplication key, and outbox together. */
export class Store {
  readonly db: DatabaseSync;
  readonly budget?: StorageBudget;
  constructor(readonly path: string, private fault?: (point: string) => void, policy: { budget?: StorageBudget; storage?: StoragePolicy } = {}) {
    let created = path === ":memory:";
    let recheck: (() => void) | undefined;
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      this.budget = policy.budget ?? new StorageBudget(path, policy.storage);
      if (!existsSync(path)) this.budget.assertAvailable();
      try { const fd = openSync(path, "wx", 0o600); closeSync(fd); created = true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      // Validate without mutating an existing database's journal or permissions.
      if (!created && existsSync(path)) {
        recheck = preflightExistingStore(path, undefined, { fallback: work => fencedReadOnlyValidation(this.budget!, path, work) });
      }
    }
    recheck?.();
    this.db = new DatabaseSync(path);
    this.db.function("rings_writer_epoch", () => STORE_SCHEMA);
    try {
    if (recheck) validateStoreContract(this.db);
    this.db.exec("PRAGMA busy_timeout=5000; PRAGMA cache_spill=OFF; PRAGMA synchronous=FULL;");
    const hasContract = this.db.prepare("SELECT name FROM sqlite_master WHERE type=? AND name=?").get("table", "contract");
    if (hasContract) {
      const rows = this.db.prepare("SELECT version FROM contract LIMIT 2").all() as Array<{ version: number }>;
      if (rows.length !== 1 || ![SCHEMA, STORE_SCHEMA].includes(rows[0]!.version as 1 | 2)) { this.db.close(); throw new Error(`Unsupported Rings store schema; expected ${SCHEMA}. No migration is supported.`); }
      validateStoreContract(this.db);
      // A resource-blocked existing store remains readable. Do not perform
      // startup DDL, journal conversion, or maintenance writes to open it.
      return;
    } else if (this.db.prepare("SELECT name FROM sqlite_master WHERE type=? AND name NOT LIKE ?").get("table", "sqlite_%")) {
      this.db.close(); throw new Error("statePath refers to a database that is not a Rings store");
    }
    this.mutate(() => {
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; BEGIN IMMEDIATE;");
    try {
      this.db.exec("CREATE TABLE IF NOT EXISTS contract (version INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS workflows (id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events (workflow TEXT NOT NULL, seq INTEGER NOT NULL, operation TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workflow,seq), UNIQUE(workflow,operation)); CREATE TABLE IF NOT EXISTS leases (workflow TEXT PRIMARY KEY, owner TEXT NOT NULL, until_ms INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS session_index (sessionID TEXT PRIMARY KEY, workflow TEXT NOT NULL);");
      if (!this.db.prepare("SELECT version FROM contract").get()) this.db.prepare("INSERT INTO contract VALUES (?)").run(STORE_SCHEMA);
      this.installWriterFence();
      this.db.exec("COMMIT");
    } catch (error) { try { this.db.exec("ROLLBACK"); } catch { /* SQLite FULL can already roll back. */ } throw error; }
    });
    } catch (error) { try { this.db.close(); } catch { /* Already closed by contract rejection. */ } throw error; }
  }
  private installWriterFence(): void {
    for (const table of ["contract", "workflows", "events", "leases", "session_index"]) for (const operation of ["INSERT", "UPDATE", "DELETE"]) {
      this.db.exec(`CREATE TRIGGER IF NOT EXISTS rings_epoch_${table}_${operation.toLowerCase()} BEFORE ${operation} ON ${table} BEGIN SELECT CASE WHEN rings_writer_epoch() != ${STORE_SCHEMA} THEN RAISE(ABORT, 'Rings writer epoch mismatch; preserve history') END; END;`);
    }
  }
  writerEpoch(): number { return (this.db.prepare("SELECT version FROM contract").get() as { version: number }).version; }
  /** Explicit original-human command calls this only after native/store quiescence.
   * Old connections lack the trigger function; old binaries also reject epoch 2 at open. */
  upgradeWriterEpoch(): void {
    this.mutate(() => {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        if (this.list().some(w => w.state === "active") || this.db.prepare("SELECT 1 FROM leases WHERE until_ms>? LIMIT 1").get(Date.now())) throw new Error("Stop every active council and reconcile store admissions before writer upgrade");
        this.installWriterFence(); this.db.prepare("UPDATE contract SET version=?").run(STORE_SCHEMA); this.db.exec("COMMIT");
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    });
  }
  resources() { return this.budget?.status(); }
  assertResources(): void {
    if (!this.budget) return;
    const status = this.budget.assertAvailable();
    const pageSize = (this.db.prepare("PRAGMA page_size").get() as { page_size: number }).page_size;
    const pageCount = (this.db.prepare("PRAGMA page_count").get() as { page_count: number }).page_count;
    this.budget.pageAllowance(status, pageSize, pageCount);
  }
  clearResources(): void {
    const active = this.list().filter(w => w.state === "active");
    if (active.length) throw new StorageBlockedError(`Stop active workflows in this store before clearing the resource fence: ${active.map(w => `${w.id} (owning root ${w.root})`).join(", ")}; unrecorded native inputs must not silently resume commitments`);
    this.budget?.clear(); this.assertResources();
  }
  recoverResourceStop<A>(work: () => A): A { return this.budget ? this.budget.recoverStop(work) : work(); }
  private mutate<A>(work: () => A): A {
    if (!this.budget) return work();
    return this.budget.exclusive(status => {
      const pageSize = (this.db.prepare("PRAGMA page_size").get() as { page_size: number }).page_size;
      const pageCount = (this.db.prepare("PRAGMA page_count").get() as { page_count: number }).page_count;
      const pages = this.budget!.pageAllowance(status, pageSize, pageCount);
      const applied = this.db.prepare(`PRAGMA max_page_count=${pages}`).get() as { max_page_count: number };
      if (applied.max_page_count > pages) throw new StorageBlockedError("SQLite page reservation could not be enforced");
      try { return work(); }
      catch (error) {
        const native = error as { code?: string; errcode?: number; errno?: number; message?: string };
        if (["ENOSPC", "SQLITE_FULL", "SQLITE_IOERR"].includes(native.code ?? "") || [13, 10].includes((native.errcode ?? native.errno ?? 0) & 255)
          || /database or disk is full/i.test(native.message ?? "")) this.budget!.block("SQLite could not persist a complete operation; inspect its durable receipt before any retry");
        throw error;
      }
    });
  }
  get(id: string): Workflow | undefined {
    const row = this.db.prepare("SELECT CASE WHEN octet_length(body)<=? THEN body END AS body, octet_length(body) AS bytes FROM workflows WHERE id=?").get(storeLimits.recordBytes, id) as { body: string | null; bytes: number } | undefined;
    if (!row) return;
    if (row.body === null) throw new StoreResourceError(`workflow ${id} has ${row.bytes} bytes; maximum record is ${storeLimits.recordBytes}`);
    const value: unknown = JSON.parse(row.body); assertCurrent(value); invariant(value); return value;
  }
  list(): Workflow[] {
    return this.ids().map(id => this.get(id)!);
  }
  ids(): string[] { return (this.db.prepare("SELECT id FROM workflows ORDER BY id").all() as Array<{ id: string }>).map(row => row.id); }
  hasOperation(id: string, operation: string): boolean { return !!this.db.prepare("SELECT 1 FROM events WHERE workflow=? AND operation=?").get(id, operation); }
  forSession(sessionID: string): Workflow | undefined {
    const row = this.db.prepare("SELECT workflow FROM session_index WHERE sessionID=?").get(sessionID) as { workflow: string } | undefined;
    if (!row) return;
    try {
      const w = this.get(row.workflow);
      if (!w) throw new Error("Indexed workflow is missing");
      return w;
    } catch (error) { throw new Error(`Invalid Rings workflow ${row.workflow} matched session ${sessionID}: ${String(error)}. Preserve history and start fresh.`); }
  }
  change(id: string, operation: string, apply: (state: Workflow | undefined) => Workflow): Workflow {
    return this.changeWhen(id, operation, state => {
      const next = apply(state);
      if (!next) throw new Error("Ordinary Store.change requires a workflow result; only changeWhen may skip a maintenance transition");
      return next;
    })!;
  }
  /** Only the invocation whose callback ran inside the write transaction owns
   * any post-commit side effect. A pre-transaction hasOperation() is not a claim. */
  changeApplied(id: string, operation: string, apply: (state: Workflow | undefined) => Workflow): { state: Workflow; applied: boolean } {
    let applied = false;
    const state = this.change(id, operation, current => { const next = apply(current); applied = true; return next; });
    return { state, applied };
  }
  /** Maintenance-only conditional transition. Undefined records no event or receipt.
   * Ordinary change() deliberately retains receipt-only operations and deduplication. */
  changeWhen(id: string, operation: string, apply: (state: Workflow | undefined) => Workflow | undefined): Workflow | undefined {
    return this.mutate(() => {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const old = this.get(id);
      if (this.db.prepare("SELECT 1 FROM events WHERE workflow=? AND operation=?").get(id, operation)) { this.db.exec("COMMIT"); return old!; }
      const previous = old ? JSON.stringify(old) : undefined;
      const sequence = old?.sequence ?? 0;
      const state = apply(old);
      if (!state) { this.db.exec("COMMIT"); return; }
      state.sequence = sequence + 1; invariant(state);
      const body = JSON.stringify(state);
      if (Buffer.byteLength(body) > storeLimits.recordBytes) throw new StoreResourceError(`workflow record exceeds ${storeLimits.recordBytes} bytes`);
      this.db.prepare("INSERT INTO events VALUES (?,?,?,?)").run(id, state.sequence, operation, encodeEvent(previous, body, sequence));
      this.fault?.("after-event");
      this.db.prepare("INSERT INTO workflows VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body").run(id, body);
      const sessions = new Set([
        ...Object.values(state.actors).flatMap(a => a.sessionID ? [a.sessionID] : []),
        ...Object.values(state.dispatches).flatMap(d => [...(d.observedSessions ?? []), ...(d.sessionID ? [d.sessionID] : [])]),
        ...Object.keys(state.cancellations),
      ]);
      this.db.prepare("DELETE FROM session_index WHERE workflow=?").run(id);
      for (const sid of sessions) {
        const indexed = this.db.prepare("SELECT workflow FROM session_index WHERE sessionID=?").get(sid) as { workflow: string } | undefined;
        if (indexed && indexed.workflow !== id) {
          const routed = this.get(indexed.workflow)!;
          if (sid !== state.root || sid !== routed.root) throw new Error("A native participant already belongs to another council");
          if (state.continuity?.predecessor === routed.id && routed.state === "closed" &&
            state.continuity.predecessorSequence === routed.sequence &&
            state.continuity.predecessorSHA256 === createHash("sha256").update(JSON.stringify(routed)).digest("hex")) {
            this.db.prepare("UPDATE session_index SET workflow=? WHERE sessionID=? AND workflow=?").run(id, sid, routed.id);
            continue;
          }
          // Scope audits on a retained closed predecessor must not steal the
          // original human root back from its linked execution.
          let next: Workflow | undefined = routed; const seen = new Set<string>();
          while (next?.continuity && !seen.has(next.id)) {
            seen.add(next.id);
            if (state.state === "closed" && next.continuity.predecessor === state.id) break;
            next = this.get(next.continuity.predecessor);
          }
          if (state.state === "closed" && next?.continuity?.predecessor === state.id) continue;
          throw new Error("Original-root routing requires a verified closed-predecessor handoff");
        }
        this.db.prepare("INSERT INTO session_index VALUES (?,?)").run(sid, id);
      }
      this.fault?.("before-commit");
      this.db.exec("COMMIT"); return state;
    } catch (error) { try { this.db.exec("ROLLBACK"); } catch { /* Preserve the original persistence failure. */ } throw error; }
    });
  }
  acquire(id: string, owner: string, now: number, duration: number): boolean {
    return this.mutate(() => this.db.prepare("INSERT INTO leases VALUES (?,?,?) ON CONFLICT(workflow) DO UPDATE SET owner=excluded.owner,until_ms=excluded.until_ms WHERE leases.until_ms<=?").run(id, owner, now + duration, now).changes === 1);
  }
  renew(id: string, token: string, now: number, duration: number): boolean { return this.mutate(() => this.db.prepare("UPDATE leases SET until_ms=? WHERE workflow=? AND owner=? AND until_ms>?").run(now + duration, id, token, now).changes === 1); }
  owns(id: string, token: string, now: number): boolean { return !!this.db.prepare("SELECT 1 FROM leases WHERE workflow=? AND owner=? AND until_ms>?").get(id, token, now); }
  leased(id: string, now: number): boolean { return !!this.db.prepare("SELECT 1 FROM leases WHERE workflow=? AND until_ms>?").get(id, now); }
  release(id: string, owner: string): void { this.mutate(() => this.db.prepare("DELETE FROM leases WHERE workflow=? AND owner=?").run(id, owner)); }
  *iterateEvents(id: string, limits: { maxBytes?: number; maxMillis?: number; through?: number } = {}): Generator<{ seq: number; operation: string; body: string }> {
    const maxBytes = limits.maxBytes ?? storeLimits.historyBytes; const maxMillis = limits.maxMillis ?? storeLimits.millis;
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 0 || !Number.isFinite(maxMillis) || maxMillis <= 0) throw new Error("Invalid history read budget");
    const deadline = Date.now() + maxMillis; let bytes = 0, sequence = 0;
    let previous: string | undefined;
    const rows = this.db.prepare("SELECT seq,operation,octet_length(body) AS bytes FROM events WHERE workflow=? AND seq<=? ORDER BY seq").iterate(id, limits.through ?? Number.MAX_SAFE_INTEGER);
    try {
      for (const entry of rows) {
        const row = entry as { seq: number; operation: string; bytes: number };
        if (Date.now() > deadline || row.bytes > storeLimits.recordBytes || bytes + row.bytes > maxBytes) throw new StoreResourceError("history read budget exceeded; history proof is incomplete");
        const value = this.db.prepare("SELECT CASE WHEN octet_length(body)<=? THEN body END AS body FROM events WHERE workflow=? AND seq=?").get(storeLimits.recordBytes, id, row.seq) as { body: string | null } | undefined;
        if (!value || value.body === null) throw new StoreResourceError("history record unavailable within the record limit");
        if (row.seq !== sequence + 1) throw new Error("Event sequence gap");
        const body = decodeEvent(previous, value.body, row.seq);
        if (Buffer.byteLength(body) > storeLimits.recordBytes || bytes + Buffer.byteLength(body) > maxBytes || Date.now() > deadline)
          throw new StoreResourceError("history read budget exceeded; history proof is incomplete");
        const state: unknown = JSON.parse(body); assertCurrent(state); invariant(state);
        if (state.sequence !== row.seq || state.id !== id) throw new Error("Event identity or sequence mismatch");
        previous = body; sequence = row.seq;
        bytes += Buffer.byteLength(body); yield { seq: row.seq, operation: row.operation, body };
      }
    } finally { rows.return?.(); }
  }
  /** Bounded convenience for tests/small exports; production history consumers iterate. */
  events(id: string): Array<{ seq: number; operation: string; body: string }> { return [...this.iterateEvents(id)]; }
  replay(id: string): Workflow | undefined {
    let state: Workflow | undefined;
    for (const e of this.iterateEvents(id)) { const next: unknown = JSON.parse(e.body); assertCurrent(next); invariant(next); if (e.seq !== (state?.sequence ?? 0) + 1 || next.sequence !== e.seq) throw new Error("Event sequence gap"); state = next; }
    return state;
  }
  close(): void { this.db.close(); }
}
