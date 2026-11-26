import assert from "node:assert/strict";
import test from "node:test";
import { total } from "./invoice.mjs";

test("zero discount preserves the price", () => {
  assert.equal(total(100, 0, 0), 100);
});

test("fractional discount applies before tax", () => {
  assert.ok(Math.abs(total(100, 0.2, 0.1) - 88) < 1e-9);
});

test("full discount leaves no taxable amount", () => {
  assert.equal(total(100, 1, 0.2), 0);
});

test("tax applies when there is no discount", () => {
  assert.equal(total(50, 0, 0.2), 60);
});
