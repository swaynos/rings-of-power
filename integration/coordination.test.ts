import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Deferred, Effect, type Scope } from "effect";
import { Session } from "@opencode/schema/session";
import { Location } from "@opencode/schema/location";
import { AbsolutePath } from "@opencode/schema/schema";
import { Agent } from "@opencode/plugin/effect";
import { fixture, model, ownerAgent, response, task, broken, fixed } from "./fixture.js";

const objection = {
  protectedProperty: "Correct discount semantics", evidence: "invoice.mjs subtracts a fractional discount as an amount",
  consequence: "The total is incorrect", resolutionConditions: "Apply the fraction before tax and retain the fixed tests",
};
const ruling = {
  side: "middle-earth", reason: "The proposal needs a precise invariant", evidence: "invoice.mjs and invoice.test.mjs",
  switchCondition: "A revised plan explicitly applies the fraction before tax",
};
const revision = createHash("sha256").update(broken).digest("hex");
const contract = {
  goal: "Correct the invoice without changing unrelated work",
  subgoal: "Apply fractional discounts before tax",
  assignment: { ...task, references: ["invoice.test.mjs"] },
};

test("opt-in vertical slice: durable owner, review, two fresh Wizards, held edits, bounded builder and reload", { timeout: 60000 }, async () => {
  let ownerStep = 0; let reviewerStep = 0; let wizardStep = 0; let workerStep = 0; let requests = 0;
  const f = await fixture(async (body) => {
    assert.ok(++requests < 50, "Bounded fixture");
    const tools: string[] = body.tools.map((tool: { name: string }) => tool.name);
    let call;
    if (tools.includes("rings_assess")) {
      assert.deepEqual([...tools].sort(), ["read", "rings_assess"]);
      switch (++reviewerStep) {
        case 1: call = { name: "read", arguments: { path: "invoice.mjs" } }; break;
        case 2: call = { name: "rings_assess", arguments: { objection } }; break;
      }
    } else if (tools.includes("rings_rule")) {
      assert.deepEqual([...tools].sort(), ["read", "rings_rule"]);
      switch (++wizardStep) {
        case 1: case 4: call = { name: "read", arguments: { path: "invoice.mjs" } }; break;
        case 2: call = { name: "rings_rule", arguments: ruling }; break;
        // A side switch with no invalidated premise must fail before recording.
        case 5: call = { name: "rings_rule", arguments: { ...ruling, side: "human" } }; break;
        case 6: call = { name: "rings_rule", arguments: { ...ruling, side: "human",
          invalidatedPremise: "The revised plan now states the missing invariant" } }; break;
      }
    } else if (tools.includes("rings_write")) {
      assert.deepEqual([...tools].sort(), ["rings_edit", "rings_read", "rings_write"]);
      switch (++workerStep) {
        case 1: call = { name: "rings_read", arguments: { path: "invoice.test.mjs" } }; break;
        case 2: call = { name: "rings_write", arguments: { path: "invoice.test.mjs", content: "lost", expectedRevision: revision } }; break;
        case 3: call = { name: "rings_read", arguments: { path: "invoice.mjs" } }; break;
        case 4: call = { name: "rings_edit", arguments: {
          path: "invoice.mjs", oldString: broken.trim(), newString: fixed.trim(), expectedRevision: revision,
        } }; break;
      }
    } else {
      assert.ok(tools.includes("rings_review"));
      assert.ok(!tools.includes("shell") && !tools.includes("write") && !tools.includes("subagent"));
      switch (++ownerStep) {
        case 1: case 3: case 11: call = { name: "rings_delegate", arguments: contract.assignment }; break;
        case 2: call = { name: "rings_review", arguments: { proposal: task.task } }; break;
        case 4: case 5: call = { name: "rings_resolve", arguments: { deadlock: "We disagree on whether the plan is precise enough" } }; break;
        case 6: call = { name: "rings_resolve", arguments: { deadlock: "Unchanged evidence is insufficient",
          evidence_delta: { path: "invoice.mjs", revision } } }; break;
        case 7: call = { name: "rings_resolve", arguments: { deadlock: "Review this revised plan",
          plan_delta: "Multiply price by (1-discount) before applying (1+tax). Keep fixed tests unchanged." } }; break;
        case 8: call = { name: "rings_resolve", arguments: { deadlock: "Third round must be rejected",
          plan_delta: "Another revision" } }; break;
        case 9: call = { name: "rings_delegate", arguments: { ...contract.assignment, files: ["user-notes.txt"] } }; break;
        case 10: call = { name: "rings_delegate", arguments: { ...contract.assignment, checks: ["new unapproved check"] } }; break;
        case 12: call = { name: "read", arguments: { path: "invoice.mjs" } }; break;
        case 13: call = { name: "rings_status", arguments: {} }; break;
      }
    }
    return response(requests, call);
  }, { coordination: true });
  let controllerID: Session.ID;
  let ownerID: Session.ID;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controller = yield* host.session.create({
      title: "Coordination fixture", agent: ownerAgent, model, location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    controllerID = controller.id;
    yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: JSON.stringify(contract) });
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const owner = sessions.data.find((session: Session.Info) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    assert.ok(owner);
    ownerID = owner.id;
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("25 seconds"));
    const all: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const owners = all.filter((session) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    const reviewers = all.filter((session) => (session.metadata?.ringsRole as { role?: string })?.role === "reviewer");
    const wizards = all.filter((session) => (session.metadata?.ringsRole as { role?: string })?.role === "wizard");
    const workers = all.filter((session) => session.metadata?.ringsWorker);
    assert.equal(owners.length, 1); assert.equal(reviewers.length, 1);
    assert.equal(wizards.length, 2); assert.equal(workers.length, 1);
    assert.ok(all.every((session) => !session.parentID), "No native notice should wake a stopped controller");
    const history = JSON.stringify(yield* host.session.context({ sessionID: owner.id }));
    assert.match(history, /unresolved hold/);
    assert.match(history, /concrete evidence_delta or plan_delta/);
    assert.match(history, /two-round cap/);
    assert.match(history, /expands the approved contract/);
    assert.match(history, /verified\\":false/);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), fixed);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "user-notes.txt"), "utf8")), "Keep this user work.\n");
    const builderHistory = JSON.stringify(yield* host.session.context({ sessionID: workers[0]!.id }));
    assert.match(builderHistory, /File outside worker scope/);
    yield* host.session.command({ sessionID: controller.id, name: "rings-status", text: "" });
    const inbox = JSON.stringify(yield* host.session.inbox.list({ sessionID: controller.id }));
    assert.match(inbox, /rings-wizard/);
    assert.match(inbox, /invalidatedPremise/);
    assert.match(inbox, /ready/);
  })));
  const before = requests;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    yield* host.session.get({ sessionID: ownerID! });
    yield* host.session.command({ sessionID: controllerID!, name: "rings-status", text: "" });
    const inbox = JSON.stringify(yield* host.session.inbox.list({ sessionID: controllerID! }));
    assert.match(inbox, /invalidatedPremise/);
    assert.match(inbox, /ready/);
    assert.equal(requests, before, "Reload must not replay work or make model calls");
  })));
});

test("changed file evidence admits Round 2, then a retained hold escalates without a third Wizard", { timeout: 30000 }, async () => {
  let requests = 0; let ownerStep = 0; let reviewerStep = 0; let wizardStep = 0;
  let directory = "";
  const f = await fixture(async (body) => {
    const tools = body.tools.map((tool: { name: string }) => tool.name);
    let call;
    if (tools.includes("rings_assess")) {
      if (++reviewerStep === 1) call = { name: "rings_assess", arguments: { objection } };
    } else if (tools.includes("rings_rule")) {
      if (++wizardStep === 1 || wizardStep === 3) call = { name: "rings_rule", arguments: ruling };
    } else {
      switch (++ownerStep) {
        case 1: call = { name: "rings_review", arguments: { proposal: task.task } }; break;
        case 2: call = { name: "rings_resolve", arguments: { deadlock: "The invariant is disputed" } }; break;
        case 3: {
          await appendFile(join(directory, "invoice.test.mjs"), "// New human-supplied evidence\n");
          const current = await readFile(join(directory, "invoice.test.mjs"));
          call = { name: "rings_resolve", arguments: { deadlock: "Inspect the changed evidence",
            evidence_delta: { path: "invoice.test.mjs", revision: createHash("sha256").update(current).digest("hex") } } };
          break;
        }
        case 4: call = { name: "rings_delegate", arguments: task }; break;
        case 5: call = { name: "rings_resolve", arguments: { deadlock: "A third round is forbidden", plan_delta: "Changed again" } }; break;
      }
    }
    return response(++requests, call);
  }, { coordination: true });
  directory = f.directory;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controller = yield* host.session.create({
      title: "Evidence gate fixture", agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: JSON.stringify(contract) });
    const sessions: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const owner = sessions.find((session) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    assert.ok(owner);
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    const history = JSON.stringify(yield* host.session.context({ sessionID: owner.id }));
    assert.match(history, /escalated/);
    assert.match(history, /unresolved hold/);
    assert.match(history, /two-round cap/);
    const all: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    assert.equal(all.filter((session) => (session.metadata?.ringsRole as { role?: string })?.role === "wizard").length, 2);
    assert.equal(all.filter((session) => session.metadata?.ringsWorker).length, 0);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), broken);
  })));
});

test("Stop during review survives reload; explicit reconciliation retains the review requirement", { timeout: 30000 }, async () => {
  const waiting = Deferred.makeUnsafe<void>();
  let requests = 0; let stopOnReview = true;
  const f = await fixture(async (body, request) => {
    const tools = body.tools.map((tool: { name: string }) => tool.name);
    if (tools.includes("rings_assess") && stopOnReview) {
      Effect.runSync(Deferred.succeed(waiting, undefined));
      return new Promise<Response>((_, reject) => {
        if (request.signal.aborted) reject(new Error("Stopped"));
        else request.signal.addEventListener("abort", () => reject(new Error("Stopped")), { once: true });
      });
    }
    return response(++requests, requests === 1
      ? { name: "rings_review", arguments: { proposal: task.task } } : undefined);
  }, { coordination: true });
  let controllerID: Session.ID;
  let reviewerID: Session.ID;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controller = yield* host.session.create({
      title: "Stopped review fixture", agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    controllerID = controller.id;
    yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: JSON.stringify(contract) });
    yield* Deferred.await(waiting).pipe(Effect.timeout("5 seconds"));
    const sessions: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const owner = sessions.find((session) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    const reviewer = sessions.find((session) => (session.metadata?.ringsRole as { role?: string })?.role === "reviewer");
    assert.ok(owner && reviewer);
    reviewerID = reviewer.id;
    yield* host.session.interrupt({ sessionID: owner.id, resume: false });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.wait({ sessionID: reviewer.id }).pipe(Effect.timeout("5 seconds"));
    assert.equal((yield* host.session.get({ sessionID: reviewer.id })).outcome, "interrupted");
  })));
  stopOnReview = false;
  const before = requests;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    yield* host.session.command({ sessionID: controllerID!, name: "rings-status", text: "" });
    let inbox = JSON.stringify(yield* host.session.inbox.list({ sessionID: controllerID! }));
    assert.match(inbox, /reviewing/);
    assert.match(inbox, new RegExp(reviewerID!));
    yield* host.session.command({ sessionID: controllerID!, name: "rings-reconcile", text: "" });
    yield* host.session.command({ sessionID: controllerID!, name: "rings-status", text: "" });
    inbox = JSON.stringify(yield* host.session.inbox.list({ sessionID: controllerID! }));
    assert.match(inbox, /needs-review/);
    assert.equal(requests, before, "Reconciliation must not launch another model request");
  })));
});

test("direct resolution reuses the reviewer and spends no Wizard requests", { timeout: 30000 }, async () => {
  let requests = 0; let owner = 0; let reviewer = 0;
  const f = await fixture(async (body) => {
    const tools = body.tools.map((tool: { name: string }) => tool.name);
    let call;
    if (tools.includes("rings_assess")) {
      const step = ++reviewer;
      if (step === 1 || step === 3) call = { name: "rings_assess", arguments: { objection: step === 1 ? objection : null } };
    } else {
      const step = ++owner;
      if (step <= 2) call = { name: "rings_review", arguments: { proposal: step === 1 ? task.task : "A revised precise plan" } };
    }
    assert.ok(!tools.includes("rings_rule"));
    return response(++requests, call);
  }, { coordination: true });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controller = yield* host.session.create({
      title: "Direct resolution fixture", agent: ownerAgent, model, location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: JSON.stringify(contract) });
    const sessions = yield* host.session.list({ directory: AbsolutePath.make(f.directory) });
    const child = sessions.data.find((session: Session.Info) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    assert.ok(child);
    yield* host.session.wait({ sessionID: child.id }).pipe(Effect.timeout("10 seconds"));
    const all: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    assert.equal(all.filter((session) => (session.metadata?.ringsRole as { role?: string })?.role === "reviewer").length, 1);
    const history = JSON.stringify(yield* host.session.context({ sessionID: child.id }));
    assert.match(history, /ready/);
    assert.equal(owner, 3);
  })));
});

test("holds apply at the write boundary and survive agent switches or disabling coordination", { timeout: 30000 }, async () => {
  let requests = 0; let ownerStep = 0; let reviewerStep = 0;
  let attemptWrite = true;
  const options = { coordination: true };
  const f = await fixture(async (body) => {
    const tools: string[] = (body.tools ?? []).map((tool: { name: string }) => tool.name);
    let call;
    if (tools.includes("rings_assess")) {
      if (++reviewerStep === 1) call = { name: "rings_assess", arguments: { objection } };
    } else if (tools.includes("rings_review")) {
      const step = ++ownerStep;
      if (step === 1) call = { name: "rings_review", arguments: { proposal: task.task } };
      if (step === 3) call = { name: "rings_delegate", arguments: task };
    } else if (tools.includes("rings_write")) {
      // Deliberately repeat the same forbidden write to prove the execution boundary.
      if (attemptWrite) {
        attemptWrite = false;
        call = { name: "rings_write", arguments: { path: "invoice.mjs", content: fixed, expectedRevision: revision } };
      }
    } else assert.deepEqual(tools, []);
    return response(++requests, call);
  }, options);
  let ownerID: Session.ID; let workerID: Session.ID;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controller = yield* host.session.create({
      title: "Hold boundary fixture", agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: JSON.stringify(contract) });
    const sessions: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const owner = sessions.find((session) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    assert.ok(owner);
    ownerID = owner.id;
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    yield* host.session.switchAgent({ sessionID: owner.id, agent: ownerAgent });
    yield* host.session.prompt({ sessionID: owner.id, text: "An agent switch must not erase the hold." });
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("5 seconds"));
    assert.match(JSON.stringify(yield* host.session.context({ sessionID: owner.id })), /unresolved hold/);
    // Simulate a previously admitted builder reaching its write after a hold was recorded.
    const worker = yield* host.session.create({
      title: "Held builder fixture", agent: Agent.ID.make("rings-worker"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
      metadata: { ringsWorker: { owner: owner.id, goalID: controller.id, task } },
      permissions: [
        { action: "*", resource: "*", effect: "deny" },
        { action: "rings_write", resource: "*", effect: "allow" },
        { action: "edit", resource: "invoice.mjs", effect: "allow" },
      ],
    });
    workerID = worker.id;
    yield* host.session.prompt({ sessionID: worker.id, text: "Attempt a held write." });
    yield* host.session.wait({ sessionID: worker.id }).pipe(Effect.timeout("5 seconds"));
    assert.match(JSON.stringify(yield* host.session.context({ sessionID: worker.id })), /unresolved hold/);
  })));
  options.coordination = false;
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const before = requests;
    yield* host.session.prompt({ sessionID: ownerID!, text: "A disabled role must be inert even after switching agents." });
    yield* host.session.wait({ sessionID: ownerID! }).pipe(Effect.timeout("5 seconds"));
    assert.equal(requests, before + 1);
    attemptWrite = true;
    yield* host.session.prompt({ sessionID: workerID!, text: "Disabling coordination must not drop a persisted hold." });
    yield* host.session.wait({ sessionID: workerID! }).pipe(Effect.timeout("5 seconds"));
    assert.match(JSON.stringify(yield* host.session.context({ sessionID: workerID! })), /coordination is disabled/);
    assert.equal(yield* Effect.promise(() => readFile(join(f.directory, "invoice.mjs"), "utf8")), broken);
  })));
});

test("post-Wizard direct review clears a revised proposal with one Wizard, and /rings-goal rejects malformed or subordinate callers", { timeout: 30000 }, async () => {
  let requests = 0; let ownerStep = 0; let reviewerStep = 0; let wizardStep = 0;
  const f = await fixture(async (body) => {
    const tools: string[] = body.tools.map((tool: { name: string }) => tool.name);
    let call;
    if (tools.includes("rings_assess")) {
      const step = ++reviewerStep;
      if (step === 1 || step === 3) call = { name: "rings_assess", arguments: { objection: step === 1 ? objection : null } };
    } else if (tools.includes("rings_rule")) {
      if (++wizardStep === 1) call = { name: "rings_rule", arguments: ruling };
    } else {
      switch (++ownerStep) {
        case 1: call = { name: "rings_review", arguments: { proposal: task.task } }; break;
        case 2: call = { name: "rings_resolve", arguments: { deadlock: "Contest Round 1" } }; break;
        case 3: call = { name: "rings_review", arguments: { proposal: task.task } }; break;
        case 4: call = { name: "rings_review", arguments: { proposal: "Apply (1-discount) before (1+tax) and keep tests intact" } }; break;
      }
    }
    return response(++requests, call);
  }, { coordination: true });
  await Effect.runPromise(Effect.scoped(Effect.gen(function*(): Effect.fn.Return<void, unknown, Scope.Scope> {
    const host = yield* f.host;
    const controller = yield* host.session.create({
      title: "Post-Wizard direct review", agent: ownerAgent, model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    const invalidJson = yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: "not-json" }).pipe(Effect.exit);
    assert.equal(invalidJson._tag, "Failure");
    const subordinate = yield* host.session.create({
      title: "Subordinate caller", agent: Agent.ID.make("rings-worker"), model,
      location: Location.Ref.make({ directory: AbsolutePath.make(f.directory) }),
    });
    const badCaller = yield* host.session.command({ sessionID: subordinate.id, name: "rings-goal", text: JSON.stringify(contract) }).pipe(Effect.exit);
    assert.equal(badCaller._tag, "Failure");
    yield* host.session.command({ sessionID: controller.id, name: "rings-goal", text: JSON.stringify(contract) });
    const sessions: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    const owner = sessions.find((session) => (session.metadata?.ringsRole as { role?: string })?.role === "owner");
    assert.ok(owner);
    yield* host.session.wait({ sessionID: owner.id }).pipe(Effect.timeout("10 seconds"));
    const history = JSON.stringify(yield* host.session.context({ sessionID: owner.id }));
    assert.match(history, /Revise the proposal before re-reviewing/);
    assert.match(history, /ready/);
    const all: Session.Info[] = (yield* host.session.list({ directory: AbsolutePath.make(f.directory) })).data;
    assert.equal(all.filter((session) => (session.metadata?.ringsRole as { role?: string })?.role === "wizard").length, 1);
  })));
});
