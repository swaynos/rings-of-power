import assert from "node:assert/strict";
import test from "node:test";
import { flush } from "./outbox.mjs";

const edit = (id) => ({ id, text: `note ${id}` });

test("successful flush sends in order and empties the queue", async () => {
  const pending = [edit(1), edit(2)];
  const sent = [];
  await flush(pending, async (item) => { sent.push(item.id); });
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(pending, []);
});

test("first-send failure retains every queued edit", async () => {
  const pending = [edit(1), edit(2)];
  await assert.rejects(flush(pending, async () => { throw new Error("offline"); }), /offline/);
  assert.deepEqual(pending, [edit(1), edit(2)]);
});

test("partial acknowledgement retains failed edits for retry", async () => {
  const pending = [edit(1), edit(2), edit(3)];
  const acknowledged = [];
  await assert.rejects(flush(pending, async (item) => {
    if (item.id === 2) throw new Error("connection lost");
    acknowledged.push(item.id);
  }), /connection lost/);
  assert.deepEqual(pending, [edit(2), edit(3)]);
  await flush(pending, async (item) => { acknowledged.push(item.id); });
  assert.deepEqual(acknowledged, [1, 2, 3]);
  assert.deepEqual(pending, []);
});

test("edits appended during a send are delivered in order", async () => {
  const pending = [edit(1)];
  const sent = [];
  await flush(pending, async (item) => {
    sent.push(item.id);
    if (item.id === 1) pending.push(edit(2));
  });
  assert.deepEqual(sent, [1, 2]);
  assert.deepEqual(pending, []);
});

test("empty queue does not call the sender", async () => {
  await flush([], async () => { assert.fail("unexpected send"); });
});
