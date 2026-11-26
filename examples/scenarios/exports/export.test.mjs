import assert from "node:assert/strict";
import test from "node:test";
import { exportRecords } from "./export.mjs";

const records = Object.freeze([
  Object.freeze({ name: "First", amount: 12 }),
  Object.freeze({ name: "Second", amount: 0 }),
]);

test("default and explicit text output remain compatible", () => {
  assert.equal(exportRecords(records), "First: 12\nSecond: 0");
  assert.equal(exportRecords(records, "text"), "First: 12\nSecond: 0");
});

test("JSON round-trips without changing records", () => {
  assert.deepEqual(JSON.parse(exportRecords(records, "json")), records);
});

test("CSV exports the header and rows", () => {
  assert.equal(exportRecords(records, "csv"), "name,amount\nFirst,12\nSecond,0");
});

test("CSV escapes commas, quotes, CR, and LF", () => {
  const rows = [
    { name: 'A, "B"', amount: 1 },
    { name: "two\nlines", amount: 2 },
    { name: "carriage\rreturn", amount: 3 },
  ];
  assert.equal(
    exportRecords(rows, "csv"),
    'name,amount\n"A, ""B""",1\n"two\nlines",2\n"carriage\rreturn",3',
  );
});

test("empty exports have valid representations", () => {
  assert.equal(exportRecords([], "text"), "");
  assert.deepEqual(JSON.parse(exportRecords([], "json")), []);
  assert.equal(exportRecords([], "csv"), "name,amount");
});

test("unknown formats throw", () => {
  assert.throws(() => exportRecords(records, "xml"));
});
