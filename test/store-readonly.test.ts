import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Store, StorageBudget, StorageBlockedError, fencedReadOnlyValidation, preflightExistingStore } from "../src/store.js";

const artifacts = join(process.cwd(), ".artifacts/local-store-repair-analysis");
mkdirSync(artifacts, { recursive: true });
const root = mkdtempSync(join(artifacts, "store-tests-"));
const cantOpen = () => Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 14 });
function fixture(sql = "", wal = true) {
  const path = join(mkdtempSync(join(root, "case-")), "council.sqlite");
  const store = new Store(path);
  if (sql) store.db.exec(sql);
  store.close();
  chmodSync(path, 0o640);
  assert.equal(readFileSync(path)[18], wal ? 2 : 1);
  for (const suffix of ["-wal", "-shm", "-journal"]) assert.equal(existsSync(path + suffix), false);
  return path;
}

function readonlyFailure(path: string, options: { error?: unknown; query?: boolean; onCopyClose?: () => void } = {}) {
  const error = options.error ?? cantOpen();
  const copies: string[] = [];
  let originalClosed = false;
  const open = (file: string, settings: { readOnly: true }) => {
    assert.deepEqual(settings, { readOnly: true });
    if (file === path) {
      if (!options.query) throw error;
      const memory = new DatabaseSync(":memory:");
      return new Proxy(memory, { get(target, key) {
        if (key === "prepare") return () => { throw error; };
        if (key === "close") return () => { originalClosed = true; target.close(); };
        return Reflect.get(target, key, target);
      } });
    }
    const url = new URL(file);
    assert.equal(url.protocol, "file:");
    assert.equal(url.searchParams.get("immutable"), "1");
    const copy = fileURLToPath(url);
    assert.notEqual(copy, path, "immutable must NEVER target the original");
    assert.equal(statSync(dirname(copy)).mode & 0o777, 0o700);
    assert.equal(statSync(copy).mode & 0o777, 0o600);
    copies.push(copy);
    const db = new DatabaseSync(file, settings);
    return new Proxy(db, { get(target, key) {
      if (key === "close") return () => { target.close(); options.onCopyClose?.(); };
      const member: unknown = Reflect.get(target, key, target);
      return typeof member === "function" ? member.bind(target) : member;
    } });
  };
  return { open, copies, closed: () => originalClosed };
}

for (const query of [false, true]) {
  test(`CANTOPEN during ${query ? "first schema query" : "constructor"} validates only a private immutable copy`, () => {
    const path = fixture();
    const before = readFileSync(path);
    const failing = readonlyFailure(path, { query });
    const recheck = preflightExistingStore(path, failing.open);
    assert.equal(typeof recheck, "function");
    recheck!();
    assert.equal(failing.closed(), query);
    assert.equal(failing.copies.length, 1);
    assert.equal(existsSync(dirname(failing.copies[0]!)), false, "temporary directory is removed before writable phase");
    assert.deepEqual(readFileSync(path), before);
    assert.equal(statSync(path).mode & 0o777, 0o640);
    for (const suffix of ["-wal", "-shm", "-journal"]) assert.equal(existsSync(path + suffix), false);
    const reopened = new Store(path);
    try { assert.deepEqual(reopened.list(), []); } finally { reopened.close(); }
  });
}

test("only primary CANTOPEN or its exact SQLite message fallback permits private validation", () => {
  const accepted = [
    cantOpen(),
    Object.assign(new Error("extended CANTOPEN"), { errcode: 270 }),
    Object.assign(new Error("CANTOPEN"), { code: "SQLITE_CANTOPEN" }),
    Object.assign(new Error("native CANTOPEN"), { name: "SQLiteError", errno: 14 }),
    Object.assign(new Error("Unable to open database file"), { code: "ERR_SQLITE_ERROR" }),
  ];
  for (const error of accepted) {
    const path = fixture();
    const failing = readonlyFailure(path, { error });
    preflightExistingStore(path, failing.open)!();
    assert.equal(failing.copies.length, 1);
  }
  const blocked = [
    new Error("unable to open database file"),
    Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 5 }),
    Object.assign(new Error("unable to open database file"), { code: "ERR_SQLITE_ERROR", errcode: 26 }),
    Object.assign(new Error("unable to open database file: permission denied"), { code: "ERR_SQLITE_ERROR" }),
    Object.assign(new Error("database is locked"), { code: "ERR_SQLITE_ERROR" }),
  ];
  for (const error of blocked) {
    const path = fixture();
    const failing = readonlyFailure(path, { error });
    assert.throws(() => preflightExistingStore(path, failing.open), value => value === error);
    assert.deepEqual(failing.copies, []);
  }
});

test("unsupported private images reject without writable original open or original metadata/sidecar changes", () => {
  for (const sql of [
    "UPDATE contract SET version=99;",
    "DROP TABLE contract; CREATE TABLE unrelated(value TEXT);",
    "INSERT INTO workflows VALUES('fixture','{}'); DROP TABLE session_index;",
  ]) {
    const path = fixture(sql);
    const before = readFileSync(path);
    const failing = readonlyFailure(path);
    assert.throws(() => preflightExistingStore(path, failing.open), /Unsupported|not a Rings|session index/);
    assert.deepEqual(readFileSync(path), before);
    assert.equal(statSync(path).mode & 0o777, 0o640);
    assert.equal(existsSync(dirname(failing.copies[0]!)), false);
    for (const suffix of ["-wal", "-shm", "-journal"]) assert.equal(existsSync(path + suffix), false);
  }
});

test("present, empty or dangling WAL/SHM/journal paths block the main-image fallback", () => {
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    const path = fixture();
    writeFileSync(path + suffix, "");
    const failing = readonlyFailure(path);
    assert.throws(() => preflightExistingStore(path, failing.open), /sidecar present/);
    assert.deepEqual(failing.copies, []);
    assert.equal(statSync(path + suffix).size, 0);
  }
  const path = fixture();
  symlinkSync(join(root, "missing"), path + "-wal");
  assert.throws(() => preflightExistingStore(path, readonlyFailure(path).open), /sidecar present/);
  assert.equal(lstatSync(path + "-wal").isSymbolicLink(), true);
});

test("committed unsupported contract in pending WAL is not hidden by a main-file snapshot", () => {
  const path = fixture();
  const writer = new DatabaseSync(path);
  writer.function("rings_writer_epoch", () => 2); // This fixture deliberately injects corruption using a current writer.
  try {
    writer.exec("PRAGMA wal_autocheckpoint=0; UPDATE contract SET version=99;");
    const copy = join(root, "stale main #?.sqlite");
    copyFileSync(path, copy);
    const stale = new DatabaseSync(pathToFileURL(copy).href + "?immutable=1", { readOnly: true });
    try { assert.equal(stale.prepare("SELECT version FROM contract").get()!.version, 2); } finally { stale.close(); }
    assert.throws(() => preflightExistingStore(path), /Unsupported/);
    const before = readFileSync(path);
    const failing = readonlyFailure(path);
    assert.throws(() => preflightExistingStore(path, failing.open), /sidecar present/);
    assert.deepEqual(failing.copies, []);
    assert.deepEqual(readFileSync(path), before);
  } finally { writer.close(); }
});

test("source byte changes and new journals during validation fail closed and clean the copy", () => {
  for (const journal of [false, true]) {
    const path = fixture();
    const failing = readonlyFailure(path, { onCopyClose: () => {
      if (journal) writeFileSync(path + "-journal", "");
      else { const data = readFileSync(path); data[data.length - 1] = data[data.length - 1]! ^ 1; writeFileSync(path, data); }
    } });
    assert.throws(() => preflightExistingStore(path, failing.open), /Store changed|sidecar present/);
    assert.equal(existsSync(dirname(failing.copies[0]!)), false);
  }
});

test("returned guard rechecks content and sidecars immediately before writable open", () => {
  for (const journal of [false, true]) {
    const path = fixture();
    const recheck = preflightExistingStore(path, readonlyFailure(path).open)!;
    if (journal) writeFileSync(path + "-wal", "");
    else chmodSync(path, 0o600);
    assert.throws(recheck, /Store changed|sidecar present/);
  }
});

test("non-WAL/corrupt images and private-copy open failures cannot authorize writable originals", () => {
  const path = fixture("PRAGMA journal_mode=DELETE;", false);
  const failing = readonlyFailure(path);
  assert.throws(() => preflightExistingStore(path, failing.open), /sidecar-free WAL/);
  assert.deepEqual(failing.copies, []);
  const corrupt = fixture();
  const damaged = readFileSync(corrupt);
  damaged.fill(120, 100, 120);
  writeFileSync(corrupt, damaged);
  const corrupted = readonlyFailure(corrupt);
  assert.throws(() => preflightExistingStore(corrupt, corrupted.open), /malformed|not a database/i);
  assert.deepEqual(readFileSync(corrupt), damaged);
  assert.equal(existsSync(dirname(corrupted.copies[0]!)), false);
  const valid = fixture();
  let copyDirectory = "";
  const error = new Error("private copy cannot open");
  assert.throws(() => preflightExistingStore(valid, file => {
    if (file === valid) throw cantOpen();
    copyDirectory = dirname(fileURLToPath(file));
    throw error;
  }), value => value === error);
  assert.equal(existsSync(copyDirectory), false);
});

test("CANTOPEN private validation remains available while a durable resource fence blocks managed writes", () => {
  const source = fixture();
  const root = mkdtempSync(join(tmpdir(), "rings-fenced-readonly-"));
  try {
    const path = join(root, "council.sqlite");
    copyFileSync(source, path);
    const budget = new StorageBudget(path, { root, storeBytes: 1024 ** 3, totalBytes: 2 * 1024 ** 3, freeBytes: 0, overheadBytes: 65536 });
    budget.block("rehearsed durable fence");
    assert.ok(existsSync(budget.fence));
    assert.throws(() => budget.assertAvailable(), StorageBlockedError);
    let validations = 0;
    const failing = readonlyFailure(path);
    const recheck = preflightExistingStore(path, failing.open, {
      fallback: work => fencedReadOnlyValidation(budget, path, () => { validations++; return work(); }),
    });
    assert.equal(typeof recheck, "function");
    recheck!();
    assert.equal(validations, 1, "fallback performs the bounded private validation");
    assert.equal(failing.copies.length, 1);
    // Read-only validation does not clear or weaken the fence for managed writes.
    assert.throws(() => budget.assertAvailable(), StorageBlockedError);
    // Explicit human recovery clears only through the healthy budget.
    budget.clear();
    assert.equal(existsSync(budget.fence), false);
    budget.assertAvailable();
  } finally { rmSync(root, { recursive: true, force: true }); }
});
