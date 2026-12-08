import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync, openSync, closeSync, existsSync, constants, fstatSync, lstatSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { assertCurrent, invariant, SCHEMA, type Workflow } from "./schema.js";

function validateStoreContract(probe: DatabaseSync) {
  if (!probe.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='contract'").get()) throw new Error("statePath refers to a database that is not a Rings store");
  const rows = probe.prepare("SELECT version FROM contract").all() as Array<{ version: number }>;
  if (rows.length !== 1 || rows[0]!.version !== SCHEMA) throw new Error(`Unsupported Rings store schema; expected ${SCHEMA}. No migration is supported.`);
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

function storeImage(path: string) {
  const before = lstatSync(path, { bigint: true });
  if (!before.isFile() || before.nlink !== 1n) throw new Error("Read-only Store fallback requires a regular single-link file.");
  const identity = (s: typeof before) => [s.dev, s.ino, s.size, s.mode, s.uid, s.gid, s.nlink, s.mtimeNs, s.ctimeNs].join(":");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (identity(fstatSync(fd, { bigint: true })) !== identity(before)) throw new Error("Store changed during read-only fallback.");
    const data = readFileSync(fd);
    if (identity(fstatSync(fd, { bigint: true })) !== identity(before)
      || identity(lstatSync(path, { bigint: true })) !== identity(before)) throw new Error("Store changed during read-only fallback.");
    return { data, fingerprint: identity(before) + ":" + createHash("sha256").update(data).digest("hex") };
  } finally { closeSync(fd); }
}

/** Existing-file preflight; the returned guard must run just before writable open.
 * The injectable read-only opener permits testing runtime-specific open/query
 * failures without replacing SQLite globally or weakening contract validation.
 */
export function preflightExistingStore(path: string, openReadonly: (path: string, options: { readOnly: true }) => DatabaseSync = (file, options) => new DatabaseSync(file, options)): (() => void) | undefined {
  const validate = (file: string) => {
    let probe: DatabaseSync | undefined;
    try { probe = openReadonly(file, { readOnly: true }); validateStoreContract(probe); }
    finally { probe?.close(); }
  };
  try { validate(path); return; }
  catch (error) { if (!readonlyCantOpen(error)) throw error; }
  requireNoSidecars(path);
  const image = storeImage(path);
  if (!image.data.subarray(0, 16).equals(Buffer.from("SQLite format 3\0"))
    || image.data[18] !== 2 || image.data[19] !== 2) throw new Error("Read-only Store fallback requires a sidecar-free WAL database.");
  const recheck = () => {
    requireNoSidecars(path);
    if (storeImage(path).fingerprint !== image.fingerprint) throw new Error("Store changed during read-only fallback.");
    requireNoSidecars(path);
  };
  recheck();
  const temporary = mkdtempSync(join(tmpdir(), "rings-store-probe-"));
  try {
    chmodSync(temporary, 0o700);
    const copy = join(temporary, "image.sqlite");
    writeFileSync(copy, image.data, { mode: 0o600, flag: "wx" });
    chmodSync(copy, 0o600);
    recheck();
    // Immutable is safe only for this new private copy, never the live path.
    validate(pathToFileURL(copy).href + "?immutable=1");
    recheck();
    return recheck;
  } finally { rmSync(temporary, { recursive: true, force: true }); }
}

/** SQLite commits the projection, event, deduplication key, and outbox together. */
export class Store {
  readonly db: DatabaseSync;
  constructor(readonly path: string, private fault?: (point: string) => void) {
    let created = path === ":memory:";
    let recheck: (() => void) | undefined;
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
      try { const fd = openSync(path, "wx", 0o600); closeSync(fd); created = true; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
      // Validate without mutating an existing database's journal or permissions.
      if (!created && existsSync(path)) {
        recheck = preflightExistingStore(path);
      }
    }
    recheck?.();
    this.db = new DatabaseSync(path);
    try {
    if (recheck) validateStoreContract(this.db);
    this.db.exec("PRAGMA busy_timeout=5000;");
    const hasContract = this.db.prepare("SELECT name FROM sqlite_master WHERE type=? AND name=?").get("table", "contract");
    if (hasContract) {
      const rows = this.db.prepare("SELECT version FROM contract").all() as Array<{ version: number }>;
      if (rows.length !== 1 || rows[0]!.version !== SCHEMA) { this.db.close(); throw new Error(`Unsupported Rings store schema; expected ${SCHEMA}. No migration is supported.`); }
    } else if (this.db.prepare("SELECT name FROM sqlite_master WHERE type=? AND name NOT LIKE ?").get("table", "sqlite_%")) {
      this.db.close(); throw new Error("statePath refers to a database that is not a Rings store");
    }
    if (path !== ":memory:") for (const file of [path, `${path}-wal`, `${path}-shm`]) if (existsSync(file)) chmodSync(file, 0o600);
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;");
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec("CREATE TABLE IF NOT EXISTS contract (version INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS workflows (id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events (workflow TEXT NOT NULL, seq INTEGER NOT NULL, operation TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(workflow,seq), UNIQUE(workflow,operation)); CREATE TABLE IF NOT EXISTS leases (workflow TEXT PRIMARY KEY, owner TEXT NOT NULL, until_ms INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS session_index (sessionID TEXT PRIMARY KEY, workflow TEXT NOT NULL);");
      if (!this.db.prepare("SELECT version FROM contract").get()) this.db.prepare("INSERT INTO contract VALUES (?)").run(SCHEMA);
      this.db.exec("COMMIT");
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    } catch (error) { try { this.db.close(); } catch { /* Already closed by contract rejection. */ } throw error; }
  }
  get(id: string): Workflow | undefined {
    const row = this.db.prepare("SELECT body FROM workflows WHERE id=?").get(id) as { body: string } | undefined;
    if (!row) return;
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
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const old = this.get(id);
      if (this.db.prepare("SELECT 1 FROM events WHERE workflow=? AND operation=?").get(id, operation)) { this.db.exec("COMMIT"); return old!; }
      const state = apply(old); state.sequence = (old?.sequence ?? 0) + 1; invariant(state);
      const body = JSON.stringify(state);
      this.db.prepare("INSERT INTO events VALUES (?,?,?,?)").run(id, state.sequence, operation, body);
      this.fault?.("after-event");
      this.db.prepare("INSERT INTO workflows VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body").run(id, body);
      const sessions = new Set([
        ...Object.values(state.actors).flatMap(a => a.sessionID ? [a.sessionID] : []),
        ...Object.values(state.dispatches).flatMap(d => [...(d.observedSessions ?? []), ...(d.sessionID ? [d.sessionID] : [])]),
        ...Object.keys(state.cancellations),
      ]);
      this.db.prepare("DELETE FROM session_index WHERE workflow=?").run(id);
      for (const sid of sessions) this.db.prepare("INSERT INTO session_index VALUES (?,?)").run(sid, id);
      this.fault?.("before-commit");
      this.db.exec("COMMIT"); return state;
    } catch (error) { this.db.exec("ROLLBACK"); throw error; }
  }
  acquire(id: string, owner: string, now: number, duration: number): boolean {
    return this.db.prepare("INSERT INTO leases VALUES (?,?,?) ON CONFLICT(workflow) DO UPDATE SET owner=excluded.owner,until_ms=excluded.until_ms WHERE leases.until_ms<=?").run(id, owner, now + duration, now).changes === 1;
  }
  renew(id: string, token: string, now: number, duration: number): boolean { return this.db.prepare("UPDATE leases SET until_ms=? WHERE workflow=? AND owner=? AND until_ms>?").run(now + duration, id, token, now).changes === 1; }
  owns(id: string, token: string, now: number): boolean { return !!this.db.prepare("SELECT 1 FROM leases WHERE workflow=? AND owner=? AND until_ms>?").get(id, token, now); }
  leased(id: string, now: number): boolean { return !!this.db.prepare("SELECT 1 FROM leases WHERE workflow=? AND until_ms>?").get(id, now); }
  release(id: string, owner: string): void { this.db.prepare("DELETE FROM leases WHERE workflow=? AND owner=?").run(id, owner); }
  events(id: string): Array<{ seq: number; operation: string; body: string }> { return this.db.prepare("SELECT seq,operation,body FROM events WHERE workflow=? ORDER BY seq").all(id) as Array<{ seq: number; operation: string; body: string }>; }
  replay(id: string): Workflow | undefined {
    let state: Workflow | undefined;
    for (const e of this.events(id)) { const next: unknown = JSON.parse(e.body); assertCurrent(next); invariant(next); if (next.sequence !== (state?.sequence ?? 0) + 1) throw new Error("Event sequence gap"); state = next; }
    return state;
  }
  close(): void { this.db.close(); }
}
