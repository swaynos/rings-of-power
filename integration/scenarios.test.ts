import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import type { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { chain } from "./chain.js";
import { fixture, ownerAgent, roleModel } from "./fixture.js";

const location = (directory: string) => Location.Ref.make({ directory: AbsolutePath.make(directory) });

const csvImpl = `export function formatCsv(records) {
  const escapeCell = (value) => {
    const str = String(value);
    return /[",\\r\\n]/.test(str) ? \`"\${str.replaceAll('"', '""')}"\` : str;
  };
  const lines = ["name,amount", ...records.map(({ name, amount }) => \`\${escapeCell(name)},\${escapeCell(amount)}\`)];
  return lines.join("\\n");
}
`;

const jsonImpl = `export function formatJson(records) {
  return JSON.stringify(records);
}
`;

const integratedExportImpl = `import { formatCsv } from "./csv.mjs";
import { formatJson } from "./json.mjs";

export function exportRecords(records, format = "text") {
  if (format === "text") return records.map(({ name, amount }) => \`\${name}: \${amount}\`).join("\\n");
  if (format === "json") return formatJson(records);
  if (format === "csv") return formatCsv(records);
  throw new Error(\`Unknown format: \${format}\`);
}
`;

const fixedSyncImpl = `export async function flush(pending, send) {
  while (pending.length > 0) {
    await send(pending[0]);
    pending.shift();
  }
}
`;

test("Scenario 1 (invoice): direct fix preserves API, PROJECT.md, and passes 4/4 tests", { timeout: 30000 }, async () => {
  const script = chain({
    "ash-nazg": [
      {
        calls: [
          { name: "read", arguments: { path: "PROJECT.md" } },
          { name: "read", arguments: { path: "invoice.mjs" } },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          const combined = lastToolOutputs.map((o) => o.output).join("\n");
          assert.match(combined, /Apply the discount to the price/);
          assert.match(combined, /price - discount/);
        },
        calls: [
          {
            name: "shell",
            arguments: { command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap invoice.test.mjs` },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          const out = lastToolOutputs[0]?.output ?? "";
          assert.match(out, /# pass 2/);
          assert.match(out, /# fail 2/);
        },
        calls: [
          {
            name: "edit",
            arguments: {
              path: "invoice.mjs",
              oldString: "(price - discount) * (1 + tax)",
              newString: "price * (1 - discount) * (1 + tax)",
            },
          },
        ],
      },
      {
        calls: [
          {
            name: "shell",
            arguments: { command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap invoice.test.mjs` },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          const out = lastToolOutputs[0]?.output ?? "";
          assert.match(out, /# pass 4/);
          assert.match(out, /# fail 0/);
        },
        text: "Fixed fractional discount before tax; 4/4 tests pass.",
      },
    ],
  });

  const f = await fixture(script.fetch, { scenario: "invoice" });
  const originalProject = await readFile(join(f.directory, "PROJECT.md"), "utf8");
  const originalTests = await readFile(join(f.directory, "invoice.test.mjs"), "utf8");

  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({
      sessionID: owner.id,
      text: "Correct fractional invoice discounts so they apply before tax.",
    });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("15 seconds"));
    script.assertComplete();
  })));

  assert.equal(await readFile(join(f.directory, "PROJECT.md"), "utf8"), originalProject);
  assert.equal(await readFile(join(f.directory, "invoice.test.mjs"), "utf8"), originalTests);
  assert.match(await readFile(join(f.directory, "invoice.mjs"), "utf8"), /price \* \(1 - discount\) \* \(1 \+ tax\)/);
});

test("Scenario 2 (exports): parallel rings-worker builders integrate CSV and JSON formats (6/6 pass)", { timeout: 30000 }, async () => {
  const bothStarted = Deferred.makeUnsafe<void>();
  const releaseCsv = Deferred.makeUnsafe<void>();
  const releaseJson = Deferred.makeUnsafe<void>();
  const done = Deferred.makeUnsafe<void>();
  let active = 0;

  const markWorkerStart = () => {
    if (++active === 2) {
      Effect.runSync(Deferred.succeed(bothStarted, undefined));
      Effect.runSync(Deferred.succeed(releaseCsv, undefined));
    }
  };

  const script = chain({
    "ash-nazg": [
      {
        calls: [
          {
            name: "subagent",
            arguments: {
              agent: "rings-worker",
              description: "Build CSV formatter",
              prompt: "Create csv.mjs implementing CSV format exportRecords helper.",
            },
          },
          {
            name: "subagent",
            arguments: {
              agent: "rings-worker",
              description: "Build JSON formatter",
              prompt: "Create json.mjs implementing JSON format exportRecords helper.",
            },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          assert.equal(lastToolOutputs.length, 2);
        },
        text: "Waiting for CSV and JSON builders.",
      },
      {
        expect: ({ lastUserText }) => {
          assert.match(lastUserText, /Implemented csv\.mjs/);
        },
        onStart: () => Effect.runSync(Deferred.succeed(releaseJson, undefined)),
        text: "CSV builder finished; waiting for JSON builder.",
      },
      {
        expect: ({ lastUserText }) => {
          assert.match(lastUserText, /Implemented json\.mjs/);
        },
        calls: [
          {
            name: "write",
            arguments: { path: "export.mjs", content: integratedExportImpl },
          },
        ],
      },
      {
        calls: [
          {
            name: "shell",
            arguments: { command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap export.test.mjs` },
          },
        ],
      },
      {
        onStart: () => Effect.runSync(Deferred.succeed(done, undefined)),
        expect: ({ lastToolOutputs }) => {
          const out = lastToolOutputs[0]?.output ?? "";
          assert.match(out, /# pass 6/);
          assert.match(out, /# fail 0/);
        },
        text: "Integrated CSV and JSON exports; 6/6 tests pass.",
      },
    ],
    "worker-csv": {
      role: "rings-worker",
      match: /CSV format/i,
      steps: [
        {
          onStart: markWorkerStart,
          holdUntil: releaseCsv,
          calls: [{ name: "write", arguments: { path: "csv.mjs", content: csvImpl } }],
        },
        { text: "Implemented csv.mjs for CSV export." },
      ],
    },
    "worker-json": {
      role: "rings-worker",
      match: /JSON format/i,
      steps: [
        {
          onStart: markWorkerStart,
          holdUntil: releaseJson,
          calls: [{ name: "write", arguments: { path: "json.mjs", content: jsonImpl } }],
        },
        { text: "Implemented json.mjs for JSON export." },
      ],
    },
  });

  const f = await fixture(script.fetch, { scenario: "exports" });
  const originalProject = await readFile(join(f.directory, "PROJECT.md"), "utf8");
  const originalTests = await readFile(join(f.directory, "export.test.mjs"), "utf8");

  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({
      sessionID: owner.id,
      text: "Add CSV and JSON export support using parallel builders.",
    });
    yield* Deferred.await(bothStarted).pipe(Effect.timeout("5 seconds"));
    yield* Deferred.await(done).pipe(Effect.timeout("15 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const workers = sessions.filter((s) => s.parentID === owner.id && s.agent === "rings-worker");
    assert.equal(workers.length, 2);
    for (const worker of workers) {
      yield* host.session.wait({ sessionID: worker.id }).pipe(Effect.timeout("5 seconds"));
      assert.equal((yield* host.session.get({ sessionID: worker.id })).outcome, "succeeded");
    }
    script.assertComplete();
  })));

  assert.equal(await readFile(join(f.directory, "PROJECT.md"), "utf8"), originalProject);
  assert.equal(await readFile(join(f.directory, "export.test.mjs"), "utf8"), originalTests);
});

test("Scenario 3 (outbox): Vilya advisory review drives shift-after-ack worker fix (5/5 pass)", { timeout: 30000 }, async () => {
  const done = Deferred.makeUnsafe<void>();

  const script = chain({
    "ash-nazg": [
      {
        calls: [
          { name: "read", arguments: { path: "PROJECT.md" } },
          { name: "read", arguments: { path: "outbox.mjs" } },
        ],
      },
      {
        calls: [
          {
            name: "rings_review",
            arguments: {
              perspective: "vilya",
              prompt: "Evaluate pending.splice(0) up front against the per-edit acknowledgement contract.",
            },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          assert.match(lastToolOutputs[0]?.output ?? "", /"status":"running"/);
        },
        text: "Waiting for Vilya's review.",
      },
      {
        expect: ({ lastUserText }) => {
          assert.match(lastUserText, /drops unacknowledged edits on partial failure/);
        },
        calls: [
          {
            name: "subagent",
            arguments: {
              agent: "rings-worker",
              description: "Fix outbox queue",
              prompt: "Update outbox.mjs so each edit is removed only after send resolves, handling appended edits and empty queues.",
            },
          },
        ],
      },
      { text: "Waiting for worker implementation." },
      {
        onStart: () => Effect.runSync(Deferred.succeed(done, undefined)),
        expect: ({ lastUserText }) => {
          assert.match(lastUserText, /5\/5 tests pass/);
        },
        text: "Adopted Vilya's evidence and verified 5/5 acceptance tests pass.",
      },
    ],
    "rings-vilya": [
      {
        expect: ({ system, firstUserText }) => {
          assert.match(system, /You are Vilya:/);
          assert.match(firstUserText, /pending\.splice\(0\)/);
        },
        calls: [{ name: "read", arguments: { path: "outbox.mjs" } }],
      },
      {
        text: "Finding: pending.splice(0) drops unacknowledged edits on partial failure; keep pending[0] until send() resolves, then shift().",
      },
    ],
    "rings-worker": [
      {
        calls: [{ name: "write", arguments: { path: "outbox.mjs", content: fixedSyncImpl } }],
      },
      {
        calls: [
          {
            name: "shell",
            arguments: { command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap outbox.test.mjs` },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          const out = lastToolOutputs[0]?.output ?? "";
          assert.match(out, /# pass 5/);
          assert.match(out, /# fail 0/);
        },
        text: "Updated outbox.mjs using shift-after-ack; 5/5 tests pass.",
      },
    ],
  });

  const f = await fixture(script.fetch, { scenario: "outbox" });
  const originalProject = await readFile(join(f.directory, "PROJECT.md"), "utf8");
  const originalTests = await readFile(join(f.directory, "outbox.test.mjs"), "utf8");

  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({
      sessionID: owner.id,
      text: "Correct the offline edit queue after consulting Vilya.",
    });
    yield* Deferred.await(done).pipe(Effect.timeout("15 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const vilya = sessions.find((s) => s.parentID === owner.id && s.agent === "rings-vilya");
    const worker = sessions.find((s) => s.parentID === owner.id && s.agent === "rings-worker");
    assert.ok(vilya, "Expected rings-vilya session");
    assert.ok(worker, "Expected rings-worker session");
    yield* host.session.wait({ sessionID: vilya.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: worker.id }).pipe(Effect.timeout("5 seconds"));
    script.assertComplete();
  })));

  assert.equal(await readFile(join(f.directory, "PROJECT.md"), "utf8"), originalProject);
  assert.equal(await readFile(join(f.directory, "outbox.test.mjs"), "utf8"), originalTests);
});

test("worker prose-only check report omits shell transcript on handoff; controller requests sessionID rework", { timeout: 30000 }, async () => {
  const done = Deferred.makeUnsafe<void>();

  const script = chain({
    "ash-nazg": [
      {
        calls: [
          {
            name: "subagent",
            arguments: {
              agent: "rings-worker",
              description: "Fix outbox queue",
              prompt: "Fix outbox.mjs so flush retains unacknowledged edits and verify with outbox.test.mjs.",
            },
          },
        ],
      },
      { text: "Waiting for worker." },
      {
        expect: ({ lastUserText, input }) => {
          const serialized = JSON.stringify(input);
          assert.match(lastUserText, /Queue flush check passed/);
          // OpenCode only forwards the worker's final assistant prose, never its private shell transcript.
          assert.doesNotMatch(serialized, /--test-name-pattern/);
          assert.doesNotMatch(serialized, /# pass 1\b/);
        },
        calls: (turn) => {
          const match = /ses_[A-Za-z0-9]+/.exec(JSON.stringify(turn.input));
          assert.ok(match, "Expected child sessionID in parent conversation history");
          return [
            {
              name: "subagent",
              arguments: {
                agent: "rings-worker",
                sessionID: match[0],
                description: "Rework: cite full check results",
                prompt: "Your report omitted the check command and pass-fail counts. Run the full outbox.test.mjs suite, fix any failing retention tests, and report the exact command and pass-fail counts.",
              },
            },
          ];
        },
      },
      { text: "Waiting for worker rework." },
      {
        onStart: () => Effect.runSync(Deferred.succeed(done, undefined)),
        expect: ({ lastUserText }) => {
          assert.match(lastUserText, /node --test --test-reporter=tap outbox\.test\.mjs/);
          assert.match(lastUserText, /5 pass, 0 fail/);
        },
        text: "Verified concrete check evidence (5 pass, 0 fail); delivery complete.",
      },
    ],
    "rings-worker": [
      {
        calls: [
          {
            name: "shell",
            arguments: {
              command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap --test-name-pattern="^successful flush sends in order and empties the queue$" outbox.test.mjs`,
            },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          assert.match(lastToolOutputs[0]?.output ?? "", /# pass 1\b/);
        },
        text: "Queue flush check passed; implementation looks ready.",
      },
      {
        expect: ({ userMessages }) => {
          assert.equal(userMessages.length, 2, "Rework continues in the existing worker session");
        },
        calls: [
          {
            name: "shell",
            arguments: {
              command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap outbox.test.mjs`,
            },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          const out = lastToolOutputs[0]?.output ?? "";
          assert.match(out, /# pass 2\b/);
          assert.match(out, /# fail 3\b/);
        },
        calls: [{ name: "write", arguments: { path: "outbox.mjs", content: fixedSyncImpl } }],
      },
      {
        calls: [
          {
            name: "shell",
            arguments: {
              command: `env -u NODE_TEST_CONTEXT ${process.execPath} --test --test-reporter=tap outbox.test.mjs`,
            },
          },
        ],
      },
      {
        expect: ({ lastToolOutputs }) => {
          const out = lastToolOutputs[0]?.output ?? "";
          assert.match(out, /# pass 5\b/);
          assert.match(out, /# fail 0\b/);
        },
        text: "Ran `node --test --test-reporter=tap outbox.test.mjs`: 5 pass, 0 fail (ordered flush, first-send failure retention, partial-ack retry, mid-flush append, empty queue).",
      },
    ],
  });

  const f = await fixture(script.fetch, { scenario: "outbox" });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const owner = yield* host.session.create({
      agent: ownerAgent,
      model: roleModel("ash-nazg"),
      location: location(f.directory),
    });
    yield* host.session.prompt({
      sessionID: owner.id,
      text: "Fix offline edit synchronization and verify retention on failure.",
    });
    yield* Deferred.await(done).pipe(Effect.timeout("15 seconds"));
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    const sessions = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data as Session.Info[];
    const workers = sessions.filter((s) => s.parentID === owner.id && s.agent === "rings-worker");
    assert.equal(workers.length, 1, "Rework must reuse the single worker session");
    yield* host.session.wait({ sessionID: workers[0]!.id }).pipe(Effect.timeout("5 seconds"));
    script.assertComplete();
  })));

  assert.equal(await readFile(join(f.directory, "outbox.mjs"), "utf8"), fixedSyncImpl);
});
