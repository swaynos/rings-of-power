import { closeSync, existsSync, fsyncSync, lstatSync, openSync, opendirSync, readFileSync, realpathSync, statfsSync, unlinkSync, writeFileSync, constants } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { createHash, randomUUID } from "node:crypto";

export const storageLimits = {
  storeBytes: 512 * 1024 ** 2, totalBytes: 2 * 1024 ** 3, freeBytes: 10 * 1024 ** 3,
  // Includes WAL-index growth, lock/control files and page-alignment overhead.
  overheadBytes: 2 * 1024 ** 2, entries: 512, depth: 2,
} as const;
export class StorageBlockedError extends Error {
  constructor(message: string) {
    super(`Rings resource-blocked: ${message}. Preserve data. Inspect /rings-doctor, provide space, then use /rings-resource-clear. No Stop, cancellation, receipt settlement or resume is implied.`);
    this.name = "StorageBlockedError";
  }
}
export type StoragePolicy = {
  root?: string; storeBytes?: number; totalBytes?: number; freeBytes?: number; overheadBytes?: number;
  available?: () => number;
};
export type StorageStatus = {
  root: string; mainBytes: number; walBytes: number; sidecarBytes: number; storeBytes: number;
  physicalStoreBytes: number; checkpointReserveBytes: number;
  totalBytes: number; freeBytes: number; limits: { storeBytes: number; totalBytes: number; freeBytes: number; overheadBytes: number };
  blocked: boolean; reason?: string; lockPresent: boolean;
  current: { blocked: boolean; reason?: string };
  incident?: ResourceIncident;
};
export type ResourceIncident = { version: 1; triggeredAt: string; reason: string;
  measurements?: { freeBytes: number; storeBytes: number; totalBytes: number; checkpointReserveBytes: number };
};
const absent = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
function size(path: string): number {
  try {
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1) throw new StorageBlockedError(`non-regular, linked or aliased resource: ${path}`);
    return stat.size;
  } catch (error) { if (absent(error)) return 0; throw error; }
}
function boundedText(path: string): string | undefined {
  try {
    if (size(path) > 4096) throw new StorageBlockedError(`oversized control record: ${path}`);
    return readFileSync(path, "utf8");
  } catch (error) { if (absent(error)) return; throw error; }
}

/** One domain lock serializes cooperating processes and plugin scopes. It is
 * never expired or stolen. A crash requires explicit operator reconciliation.
 * Budgeted stores must share this root; external/uncooperative writers are not
 * claimed to be constrained by this plugin. */
export class StorageBudget {
  readonly root: string;
  readonly limits: StorageStatus["limits"];
  readonly lock: string;
  readonly fence: string;
  private localFailure = "";
  private recovering = false;
  constructor(readonly path: string, private policy: StoragePolicy = {}) {
    if (policy.root && !isAbsolute(policy.root)) throw new Error("Storage budget root must be absolute");
    const canonicalParent = realpathSync(dirname(resolve(path)));
    this.path = join(canonicalParent, basename(path));
    const defaultRoot = join(homedir(), ".local/share/rings-of-power");
    const selected = policy.root ?? (canonicalParent === defaultRoot || canonicalParent.startsWith(defaultRoot + sep) ? defaultRoot : canonicalParent);
    this.root = realpathSync(selected);
    this.lock = join(this.root, ".rings-write.lock");
    this.fence = join(this.root, ".rings-resource-blocked-" + createHash("sha256").update(this.path).digest("hex").slice(0, 24));
    this.limits = {
      storeBytes: policy.storeBytes ?? storageLimits.storeBytes, totalBytes: policy.totalBytes ?? storageLimits.totalBytes,
      freeBytes: policy.freeBytes ?? storageLimits.freeBytes, overheadBytes: policy.overheadBytes ?? storageLimits.overheadBytes,
    };
    for (const [key, value] of Object.entries(this.limits))
      if (!Number.isSafeInteger(value) || value < (key === "freeBytes" ? 0 : 1)) throw new Error("Invalid Rings storage budget");
    if (!this.path.startsWith(this.root + sep)) throw new Error("Store is outside its declared storage budget root");
    if (relative(this.root, dirname(this.path)).split(sep).filter(Boolean).length > storageLimits.depth)
      throw new Error("Store is deeper than its bounded storage inventory; select a closer shared budget root");
  }
  private totals(): { total: number; checkpoint: number } {
    let total = 0, checkpoint = 0, entries = 0;
    const walk = (directory: string, depth: number) => {
      const stream = opendirSync(directory);
      try {
        for (;;) {
          const entry = stream.readSync(); if (!entry) break;
          if (++entries > storageLimits.entries) throw new StorageBlockedError("storage inventory limit reached");
          if (["releases", "node_modules", ".git"].includes(entry.name)) continue;
          const path = join(directory, entry.name);
          if (entry.isDirectory() && depth < storageLimits.depth) walk(path, depth + 1);
          // Conservatively count all files in this bounded domain, including
          // nonstandard custom store names. Package bytes are excluded above.
          else if (entry.name !== ".rings-write.lock" && !entry.name.startsWith(".rings-resource-blocked-") && !entry.isDirectory()) {
            const bytes = size(path); total += bytes;
            // A later native checkpoint/close can copy WAL pages into main
            // without another Store mutation. Keep that space reserved until
            // WAL shrinks; do not let another location spend it meanwhile.
            if (entry.name.endsWith("-wal")) { checkpoint += bytes; total += bytes; }
          }
        }
      } finally { stream.closeSync(); }
    };
    walk(this.root, 0);
    return { total, checkpoint };
  }
  status(ignoreFence = false): StorageStatus {
    const mainBytes = size(this.path), walBytes = size(this.path + "-wal");
    const sidecarBytes = size(this.path + "-shm") + size(this.path + "-journal");
    const { total: totalBytes, checkpoint: checkpointReserveBytes } = this.totals();
    const disk = this.policy.available ? undefined : statfsSync(this.root);
    const freeBytes = this.policy.available?.() ?? disk!.bavail * disk!.bsize;
    if (!Number.isSafeInteger(freeBytes) || freeBytes < 0) throw new StorageBlockedError("available disk space is unverified");
    const persisted = ignoreFence ? undefined : boundedText(this.fence);
    let incident: ResourceIncident | undefined;
    let persistedReason = persisted;
    if (persisted?.startsWith("{")) {
      try {
        const value = JSON.parse(persisted) as ResourceIncident;
        if (value.version !== 1 || typeof value.reason !== "string" || !Number.isFinite(Date.parse(value.triggeredAt))) throw new Error("Invalid resource incident");
        incident = value; persistedReason = value.reason;
      } catch { persistedReason = "invalid resource-fence record; inspect before clearing"; }
    }
    const currentReason = (mainBytes + 2 * walBytes + sidecarBytes + this.limits.overheadBytes > this.limits.storeBytes ? "per-store allowance exhausted" : "")
      || (totalBytes + this.limits.overheadBytes > this.limits.totalBytes ? "aggregate coordination allowance exhausted" : "")
      || (freeBytes - checkpointReserveBytes < this.limits.freeBytes + this.limits.overheadBytes ? "minimum free disk reserve reached" : "");
    const reason = (!ignoreFence && (this.localFailure || (persistedReason !== undefined ? persistedReason || "incomplete resource-fence record; inspect before clearing" : ""))) || currentReason;
    return { root: this.root, mainBytes, walBytes, sidecarBytes, physicalStoreBytes: mainBytes + walBytes + sidecarBytes,
      storeBytes: mainBytes + 2 * walBytes + sidecarBytes, checkpointReserveBytes,
      totalBytes, freeBytes, limits: this.limits, blocked: !!reason, ...(reason ? { reason } : {}), lockPresent: existsSync(this.lock),
      current: { blocked: !!currentReason, ...(currentReason ? { reason: currentReason } : {}) }, ...(incident ? { incident } : {}) };
  }
  assertAvailable(): StorageStatus {
    const status = this.status();
    if (status.blocked) { this.block(status.reason!, status); throw new StorageBlockedError(status.reason!); }
    if (status.lockPresent) throw new StorageBlockedError(`write reservation is held: ${this.lock}; inspect its owner`);
    return status;
  }
  block(reason: string, measurements?: StorageStatus): void {
    // One bounded fence, never a growing incident log. If the disk itself
    // refuses this write, this instance stays blocked and existing durable
    // native admission obligations still prevent replay after reload.
    try {
      const fd = openSync(this.fence, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
      try {
        const status = measurements ?? this.status(true);
        const incident: ResourceIncident = { version: 1, triggeredAt: new Date().toISOString(), reason: reason.slice(0, 1500),
          measurements: { freeBytes: status.freeBytes, storeBytes: status.storeBytes, totalBytes: status.totalBytes, checkpointReserveBytes: status.checkpointReserveBytes } };
        writeFileSync(fd, JSON.stringify(incident)); fsyncSync(fd);
      } finally { closeSync(fd); }
      this.localFailure = "";
    }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") this.localFailure = "";
      else this.localFailure ||= reason.slice(0, 1500);
    }
  }
  exclusive<A>(work: (status: StorageStatus) => A, clearing = false): A {
    if (this.recovering) {
      const status = this.status(true);
      if (status.blocked) throw new StorageBlockedError(status.reason!);
      return work(status);
    }
    let fd: number;
    try { fd = openSync(this.lock, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new StorageBlockedError(`write reservation is held: ${this.lock}; never remove a live or unverified owner`);
      throw error;
    }
    const token = JSON.stringify({ pid: process.pid, token: randomUUID(), path: this.path });
    try {
      writeFileSync(fd, token);
      const status = this.status(clearing);
      if (status.blocked) { this.block(status.reason!, status); throw new StorageBlockedError(status.reason!); }
      return work(status);
    } finally {
      closeSync(fd);
      if (boundedText(this.lock) === token) unlinkSync(this.lock);
      else this.block("write-reservation identity changed; inspect before any further work");
    }
  }
  /** cache_spill=OFF ensures each dirty page is written to WAL at most once at
   * commit. max_page_count bounds the complete page set. Reserve worst-case
   * main growth PLUS a full page-set WAL append, not a guessed JSON multiplier. */
  pageAllowance(status: StorageStatus, pageSize: number, pageCount: number): number {
    if (!Number.isSafeInteger(pageSize) || pageSize < 512 || pageSize > 65536 || (pageSize & (pageSize - 1)) !== 0
      || !Number.isSafeInteger(pageCount) || pageCount < 0) throw new StorageBlockedError("SQLite page geometry is unverified");
    const walIndexReserve = 65536 + Math.ceil((status.walBytes / (pageSize + 24) + Math.ceil(this.limits.storeBytes / pageSize) + 1) / 4062) * 32768;
    const allowance = Math.min(this.limits.storeBytes - status.storeBytes, this.limits.totalBytes - status.totalBytes,
      status.freeBytes - status.checkpointReserveBytes - this.limits.freeBytes) - Math.max(this.limits.overheadBytes, walIndexReserve);
    // Main growth, a full WAL append, AND the pending-checkpoint reservation
    // for that append are all covered before SQLite can mutate anything.
    const pages = Math.floor((allowance + status.mainBytes - 64) / (3 * pageSize + 48));
    if (pages < Math.max(pageCount, Math.ceil(status.mainBytes / pageSize))) {
      this.block("insufficient allowance for a complete atomic SQLite transaction");
      throw new StorageBlockedError("insufficient allowance for a complete atomic SQLite transaction");
    }
    return pages;
  }
  clear(): void {
    this.exclusive(() => {
      try { unlinkSync(this.fence); } catch (error) { if (!absent(error)) throw error; }
      this.localFailure = "";
    }, true);
  }
  /** Human recovery may persist Stop while the resource fence remains in
   * place. All actual space checks and the cross-process reservation still
   * apply; this never authorizes an ordinary model-side mutation. */
  recoverStop<A>(work: () => A): A {
    return this.exclusive(() => {
      this.recovering = true;
      try { return work(); } finally { this.recovering = false; }
    }, true);
  }
}
