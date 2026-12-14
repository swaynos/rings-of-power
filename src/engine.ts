import { newGoal, goal, goalSummary, assertRepairAdmission, addRequirement, candidate, validateClaims, assertGoalAcceptance, recoveryBegin, recoveryFinish, waitFor, wake, requirementReady, requirementState, requirement, type Requirement, type Recovery, type GoalWait } from "./goals.js";
import { posix } from "node:path";
import { progressSignal } from "./progress.js";
import { assertActivation, contentHash, handoffCapsule, type GoalActivation, type Continuity } from "./continuity.js";
import { isDeepStrictEqual } from "node:util";
import { createHash } from "node:crypto";
import { Store } from "./store.js";
import { beginQuestion, decisionRefs, decisionVersion, dependenciesFor, obligationSatisfied, openDecision, reopenDecision, requireDecisions, settleQuestion, type DecisionInput, type DecisionRef, type HumanAnswer, type QuestionOrigin } from "./decisions.js";
import { prepareStopBoundary, statusEligible } from "./human-status.js";
import { SCHEMA, assertCurrent, invariant, perspectives, revision, envelopeContentHash, type Actor, type Assignment, type Concern, type Dispatch, type Evidence, type Objective, type Review, type Role, type Workflow } from "./schema.js";

export const stable = (...parts: string[]) => createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 24);
const required = (text: string, field: string) => { if (!text?.trim()) throw new Error(`${field} must not be empty`); return text; };
export class Engine {
  constructor(readonly store: Store, readonly now = Date.now, readonly reviewWindow = 120000) {}
  start(root: string, directory: string, objective: Omit<Objective, "revision">, operation: string): Workflow {
    return this.create(root, directory, objective, operation);
  }
  startLinked(root: string, directory: string, activation: GoalActivation, input: Pick<Objective, "kind" | "interpretation" | "constraints" | "acceptance">, texts: Array<{ source: string; text: string; sha256: string }>): Workflow {
    assertActivation(activation);
    if (activation.root !== root) throw new Error("Native activation belongs to another original human root");
    const id = `workflow-${stable(root, "native-goal", activation.id)}`;
    const existing = this.store.get(id);
    if (existing) {
      if (existing.root !== root || existing.continuity?.nativeGoalID !== activation.id) throw new Error("Native activation identity conflict");
      return existing; // Same exact activation never starts another executor.
    }
    const before = this.store.forSession(root);
    if (!before || before.root !== root || before.state !== "closed" || before.directory !== directory) throw new Error("Only a closed original-root council can have a linked execution; Stop is never bypassed");
    if (Object.keys(before.background).length || Object.values(before.cancellations).some(s => s !== "confirmed") ||
      Object.values(before.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state)) ||
      Object.values(before.messages).some(m => m.state === "sending")) throw new Error("Predecessor native effects remain unresolved");
    // A native new-goal handoff is not the human-only recovery of a
    // prematurely closed delivery. Do not route around known unmet gates.
    if (before.goal?.kind === "delivery") assertGoalAcceptance(before, before.acceptedArtifact!,
      Object.values(before.evidence).filter(e => e.result === "pass").map(e => e.id));
    const capsule = handoffCapsule(before, activation, texts);
    const objective = { ...input, source: capsule.continuity.source, text: activation.objective, references: [capsule.reference] };
    return this.create(root, directory, objective, `native-goal-handoff:${activation.id}`, capsule.continuity, before);
  }
  private create(root: string, directory: string, objective: Omit<Objective, "revision">, operation: string, continuity?: Continuity, predecessor?: Workflow): Workflow {
    if (this.store.writerEpoch() !== 2) throw new Error("Store writer upgrade required before starting a goal. Stop existing councils and use explicit /rings-upgrade; never start through an older writer epoch.");
    const id = `workflow-${continuity ? stable(root, "native-goal", continuity.nativeGoalID) : stable(root)}`;
    return this.store.change(id, operation, old => {
      if (continuity && (!predecessor || this.store.forSession(root)?.id !== predecessor.id ||
        contentHash(JSON.stringify(this.store.get(predecessor.id))) !== continuity.predecessorSHA256))
        throw new Error("Predecessor or original-root routing changed during delivery handoff");
      if (old) throw new Error("This session already has a workflow. Use its current tools or start a fresh session.");
      required(objective.text, "Objective"); required(objective.source, "Source"); required(objective.acceptance, "Acceptance");
      const w: Workflow = { schema: SCHEMA, id, root, directory, state: "active", generation: 0, sequence: 0, objectives: [{ ...objective, revision: 1 }], actors: { ash: { id: "ash", role: "ash-nazg", sessionID: root, parent: "" }, gm: { id: "gm", role: "game-master", parent: "ash" } }, coordination: { version: 1, decisions: {} }, goal: newGoal(objective), assignments: {}, reviews: {}, concerns: {}, evidence: {}, messages: {}, dispatches: {}, cancellations: {}, humanInputs: {}, humanExecution: false, background: {} };
      if (continuity && predecessor) {
        w.continuity = continuity;
        w.coordination = structuredClone(predecessor.coordination ?? { version: 1, decisions: {} });
        // A new candidate or linked execution must not replenish the repair
        // budget of a delivery obligation. Assessment-only history is not a
        // product repair attempt; its raw evidence remains in the full capsule.
        if (predecessor.goal?.kind === "delivery") {
          w.goal!.policy = structuredClone(predecessor.goal.policy);
          w.goal!.recoveries = Object.fromEntries(Object.entries(predecessor.goal.recoveries).map(([id, r]) => [id, { ...structuredClone(r), inheritedFrom: r.inheritedFrom ?? predecessor.id }]));
          w.goal!.diagnoses = structuredClone(predecessor.goal.diagnoses ?? {});
          // Assessment-only follow-ups cannot acquire product-conformance
          // gates. Prior approvals remain exact historical receipts, not an
          // invented approval gate for a separate newly authorized local MVP.
          if (objective.kind !== "assessment") for (const r of Object.values(predecessor.goal.requirements))
            if (r.id !== "objective" && r.purpose !== "approval") w.goal!.requirements[r.id] = structuredClone(r);
        }
      }
      this.dispatch(w, "gm", "ash", "Coordinate this objective. First call rings.plan. The engine will invite all Three. Preserve and decompose the original goal with goal_requirement; root objective is mandatory. Declare candidate with goal_candidate. Passing report accuracy is not product behavior.\n" + JSON.stringify(objective), operation);
      return w;
    });
  }
  actor(w: Workflow, sessionID: string): Actor {
    const a = Object.values(w.actors).find(a => a.sessionID === sessionID);
    if (!a) throw new Error("The calling session is not a registered participant"); return a;
  }
  edit(id: string, sessionID: string, operation: string, roles: Role[], action: (w: Workflow, actor: Actor) => void, active = true): Workflow {
    return this.store.change(id, operation, w => {
      if (!w) throw new Error("Workflow not found");
      if (active && w.state !== "active") throw new Error(`Workflow is ${w.state}; internal messages cannot resume it`);
      const actor = this.actor(w, sessionID);
      if (!roles.includes(actor.role)) throw new Error(`Role ${actor.role} cannot perform this operation`);
      action(w, actor); return w;
    });
  }
  private dispatch(w: Workflow, actor: string, parent: string, text: string, key: string, reference?: string): void {
    // An unbound persistent actor may already be starting. Queue behind that
    // creation, including uncertain starts: absence of a binding is not absence.
    if (w.actors[actor]?.sessionID || Object.values(w.dispatches).some(d => d.actor === actor && ["pending", "starting", "uncertain"].includes(d.state))) {
      this.send(w, parent, actor, reference ? "review" : "discussion", text, key, reference); return;
    }
    const id = `dispatch-${stable(key, actor)}`;
    w.dispatches[id] ??= { id, actor, parent, text, revision: revision(w), generation: w.generation, state: "pending", ...(reference ? { reference } : {}) };
  }
  private send(w: Workflow, from: string, to: string, kind: string, text: string, key: string, reference?: string): string {
    if (!w.actors[to]) throw new Error(`Unknown recipient ${to}`);
    const id = `message-${stable(key, from, to)}`;
    const envelope = { id, nativeID: `msg_${stable(w.id, id)}`, from, to, kind, text, revision: revision(w), generation: w.generation, state: "pending" as const, ...(reference ? { reference } : {}) };
    w.messages[id] ??= { ...envelope, contentHash: envelopeContentHash(envelope) };
    return id;
  }
  plan(id: string, session: string, op: string, milestone: Review["milestone"], artifact: string, text: string, decisions?: DecisionRef[]): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      const refs = decisions ?? decisionRefs(w); requireDecisions(w, refs);
      this.noPendingHuman(w); required(artifact, "Artifact identity"); required(text, "Review question");
      if (milestone !== "plan") this.planOpportunities(w);
      if (milestone === "acceptance" && Object.values(w.assignments).some(a => a.revision === revision(w) && !obligationSatisfied(w, a))) throw new Error("Accept all current outcomes with rings.accept_assignment before requesting acceptance reviews. Reported is not accepted; pending, running, blocked or stale current outcomes are not ready.");
      if (milestone === "change") this.invalidateAcceptance(w, "material-change");
      for (const perspective of perspectives) {
        const rid = `review-${stable(String(revision(w)), milestone, artifact, perspective)}`;
        if (w.reviews[rid]?.state === "stale") throw new Error("This artifact revision key has stale review opportunities after rework. Choose a fresh artifact revision key and create all Three opportunities; do not reuse the invalidated key.");
        if (w.reviews[rid]) continue;
        w.actors[perspective] ??= { id: perspective, role: perspective, parent: "gm" };
        w.reviews[rid] = { decisions: refs, id: rid, milestone, artifact, revision: revision(w), perspective, question: text, state: "pending", due: this.now() + this.reviewWindow };
        const prompt = `Review opportunity ${rid}. Milestone: ${milestone}. Artifact: ${artifact}.\n${text}\nOriginal human goal and current acceptance contract: ${JSON.stringify({ objective: w.objectives.at(-1), goal: goalSummary(w) })}. Review goal fulfillment as well as artifact accuracy. An intermediate report endorsement is not delivery acceptance.\nUse rings.review_result with this review ID. Inspect relevant source evidence. No concern is an allowed answer.`;
        if (w.actors[perspective]!.sessionID) this.send(w, "gm", perspective, "review", prompt, rid, rid);
        else this.dispatch(w, perspective, "gm", prompt, rid, rid);
      }
    });
  }
  message(id: string, session: string, op: string, to: string, text: string): Workflow {
    return this.edit(id, session, op, ["ash-nazg", "game-master", "owner", "worker", "wizard", ...perspectives], (w, a) => {
      this.commitment(w, a); required(text, "Message");
      if (a.role !== "game-master" && to !== "gm" && !(a.role === "owner" && w.actors[to]?.parent === a.id)) throw new Error("Send through the Game Master or to an owned worker");
      this.send(w, a.id, to, "discussion", text, op);
    });
  }
  assign(id: string, session: string, op: string, input: { role: "owner" | "worker" | "wizard"; objective: string; boundaries: string; acceptance: string; dependencies: string[]; writes: string[]; requirements?: string[]; dispute?: string; decisions?: DecisionRef[] }): Workflow {
    return this.edit(id, session, op, ["game-master", "owner"], (w, a) => {
      this.commitment(w, a);
      if (a.role === "owner" && w.assignments[a.assignment!]?.state === "reported") throw new Error("A reported owner cannot create new work until its assignment is reworked; clarification messages remain available");
      if (a.role === "owner" && input.role !== "worker") throw new Error("Owners can assign only workers");
      this.planOpportunities(w);
      const reqs = [...new Set(input.requirements?.length ? input.requirements : ["objective"])];
      if (input.writes.length) assertRepairAdmission(w, reqs);
      if (!requirementReady(w, reqs)) throw new Error("Assignment depends on a waiting or exhausted goal requirement; continue independent work with explicit requirement references");
      for (const id of reqs) if (w.goal) requirement(w, id);
      required(input.objective, "Objective"); required(input.boundaries, "Boundaries"); required(input.acceptance, "Acceptance");
      for (const dep of input.dependencies) if (!w.assignments[dep]) throw new Error(`Unknown dependency ${dep}`);
      if (input.dependencies.some(dep => !obligationSatisfied(w, w.assignments[dep]!) || w.assignments[dep]!.revision !== revision(w))) throw new Error("An assignment dependency is not currently accepted");
      const normalized = this.normalizeWrites(input.writes);
      const refs = dependenciesFor(w, normalized, [...(a.assignment ? w.assignments[a.assignment]?.decisions ?? [] : []), ...input.decisions ?? []]); requireDecisions(w, refs);
      const parent = a.assignment ? w.assignments[a.assignment]! : undefined;
      if (parent && normalized.some(p => !parent.writes.some(q => this.contains(q, p)))) throw new Error("Delegated write scope must remain within the owner's declared boundaries");
      if (input.role !== "wizard" && input.dispute) throw new Error("Only a Wizard assignment may name a dispute");
      if (input.role === "wizard") {
        const idHint = () => `Pass ONE exact concern.id from rings.status as dispute, not claim/question text, descriptive prose, or a list of IDs. Known concern IDs and states: ${Object.values(w.concerns).map(c => `${c.id} (${c.disposition})`).join(", ") || "none; record a concrete concern first"}.`;
        if (!input.dispute?.trim()) throw new Error(`Wizard requires an unresolved concern ID: dispute is missing. ${idHint()}`);
        const c = Object.hasOwn(w.concerns, input.dispute) ? w.concerns[input.dispute] : undefined;
        if (!c) throw new Error(`Unknown Wizard dispute concern ID: the supplied value is not an exact concern key. ${idHint()}`);
        if (c.disposition !== "unresolved") throw new Error(`Wizard concern ${c.id} is ${c.disposition}, not unresolved. Its author or Game Master may explicitly reopen it if warranted, using the exact current proposal version ${c.dispositionVersion}; do not bypass its disposition to create a Wizard.`);
        if (c.revision !== revision(w)) throw new Error("Wizard concern belongs to an obsolete objective revision; register its current claim");
        if (!(c.kind === "investigation" && c.author === "gm") && !c.responses.some(response => response.actor !== c.author)) throw new Error(`Wizard concern ${c.id} is unresolved but has no direct response attempt from another participant. Record a real response with rings.concern_response({concern:"${c.id}", text:theResponse, reopen:false}). An ordinary rings.message or the author's self-response does not satisfy this guard.`);
        if (Object.values(w.assignments).some(t => t.dispute === c.id && (t.disputeVersion ?? 0) === c.dispositionVersion && !t.supersededBy && t.state !== "stale")) throw new Error("This dispute already has an active Wizard");
      }
      const aid = `assignment-${stable(op)}`; const actorID = `${input.role}-${stable(op)}`;
      w.actors[actorID] = { id: actorID, role: input.role, parent: a.id, assignment: aid };
      const assignment: Assignment = { id: aid, actor: actorID, owner: a.id, revision: revision(w), ...input, requirements: reqs, decisions: refs, scopeVersion: 1, disputeVersion: input.dispute ? w.concerns[input.dispute]!.dispositionVersion : undefined, writes: normalized, state: "pending", evidence: [], changedAtSequence: w.sequence + 1 };
      this.availableWrites(w, assignment);
      w.assignments[aid] = assignment;
      this.invalidateAcceptance(w, "new-assignment");
      this.dispatch(w, actorID, a.id, this.assignmentPrompt(w, assignment), op);
    });
  }
  upgradeCoordination(id: string, session: string, op: string): Workflow {
    const current = this.store.get(id);
    if (!current || current.root !== session || current.state !== "stopped") throw new Error("Upgrade belongs to original Ash in a stopped workflow");
    if (!isDeepStrictEqual(this.store.replay(id), current)) throw new Error("History replay does not match projection");
    if (current.coordination && current.goal) return current;
    return this.edit(id, session, op, ["ash-nazg"], w => {
      if (!w.coordination) w.coordination = { version: 1, decisions: {}, upgradedAtSequence: w.sequence + 1 };
      w.goal ??= newGoal(w.objectives.at(-1)!, w.sequence + 1, revision(w));
    }, false);
  }
  decisionOpen(id: string, session: string, op: string, input: DecisionInput): Workflow {
    return this.edit(id, session, op, ["game-master"], w => { this.noPendingHuman(w); openDecision(w, input); });
  }
  decisionReopen(id: string, session: string, op: string, decision: string, version: number, reason: string): Workflow {
    return this.edit(id, session, op, ["game-master"], w => { this.noPendingHuman(w); reopenDecision(w, decision, version, reason); });
  }
  decisionResolve(id: string, session: string, op: string, decision: string, version: number, answer: string, rationale: string): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      this.noPendingHuman(w); const v = decisionVersion(w, decision, version);
      if (v.owner === "human" || v.status !== "open") throw new Error("Human decisions require a verified native receipt; resolved decisions need explicit reopening");
      if (v.owner === "wizard") {
        const concerns = Object.values(w.concerns).filter(c => c.decision?.decision === decision && c.decision.version === version);
        if (!concerns.some(c => c.disposition !== "unresolved" && Object.values(w.assignments).some(t => t.dispute === c.id && t.state === "accepted" && (t.disputeVersion ?? 0) === c.dispositionVersion - 1))) throw new Error("Wizard decision requires an accepted investigation and GM disposition");
      }
      required(answer, "Answer"); required(rationale, "Rationale"); v.answer = answer; v.rationale = rationale; v.status = "resolved"; v.sequence = w.sequence + 1;
      this.send(w, "gm", "ash", "decision", JSON.stringify({ decision, version, answer, rationale }), op);
    });
  }
  questionBegin(id: string, session: string, op: string, decision: string, version: number, origin: QuestionOrigin): Workflow {
    return this.questionClaim(id, session, op, decision, version, origin).state;
  }
  questionClaim(id: string, session: string, op: string, decision: string, version: number, origin: QuestionOrigin) {
    return this.store.changeApplied(id, op, w => {
      if (!w || w.state !== "active") throw new Error("Question admission requires active workflow");
      if (this.actor(w, session).role !== "ash-nazg") throw new Error("Role game-master/child cannot ask; only original Ash");
      this.noPendingHuman(w); beginQuestion(w, decision, version, origin); return w;
    });
  }
  questionSettle(id: string, session: string, op: string, decision: string, version: number, receipt: HumanAnswer): Workflow {
    return this.edit(id, session, op, ["ash-nazg"], w => {
      settleQuestion(w, decision, version, receipt);
      if (w.state === "active") this.send(w, "ash", "gm", "decision", JSON.stringify({ decision, version, resolution: decisionVersion(w, decision, version) }), op);
    }, false);
  }
  investigate(id: string, session: string, op: string, input: { property: string; claim: string; evidence: string[]; resolution: string; reopen: string; kind: "investigation" | "dispute"; decision?: DecisionRef }): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      this.noPendingHuman(w);
      for (const field of ["property", "claim", "resolution", "reopen"] as const) required(input[field], field);
      for (const eid of input.evidence) if (!w.evidence[eid]) throw new Error("Unknown investigation evidence");
      if (input.decision) {
        decisionVersion(w, input.decision.decision, input.decision.version);
        if (Object.values(w.concerns).some(c => c.decision?.decision === input.decision!.decision && c.decision.version === input.decision!.version && c.disposition === "unresolved")) throw new Error("This decision already has an unresolved investigation; reuse its exact concern ID");
      }
      const cid = `concern-${stable(op)}`;
      w.concerns[cid] = { ...input, id: cid, author: "gm", revision: revision(w), artifact: input.decision?.decision ?? "execution", disposition: "unresolved", dispositionVersion: 0, acknowledged: false, responses: [] };
    });
  }
  supersede(id: string, session: string, op: string, assignment: string, replacement: string, rationale: string): Workflow {
    return this.edit(id, session, op, ["game-master", "owner"], (w, a) => {
      this.commitment(w, a); required(rationale, "Supersession rationale");
      const old = w.assignments[assignment], next = w.assignments[replacement];
      if (!old || !next || old.owner !== a.id || next.owner !== a.id || old.revision !== revision(w) || next.revision !== revision(w) || old.state === "accepted" || !["reported", "blocked", "stale"].includes(old.state) || old.supersededBy || next.supersededBy || old.id === next.id) throw new Error("Supersession requires an owned unsuccessful quiescent assignment and current replacement");
      const subtree = new Set([old.actor]);
      for (let size = -1; size !== subtree.size;) { size = subtree.size; for (const actor of Object.values(w.actors)) if (subtree.has(actor.parent)) subtree.add(actor.id); }
      if (Object.values(w.assignments).some(t => t.id !== old.id && subtree.has(t.owner))) throw new Error("Reconcile delegated obligations before supersession");
      if (Object.values(w.background).some(b => [...subtree].some(id => w.actors[id]?.sessionID === b.sessionID)) ||
        Object.values(w.dispatches).some(d => subtree.has(d.actor) && ["pending", "starting", "uncertain"].includes(d.state))) throw new Error("Superseded work remains active or uncertain");
      if ([...subtree].some(id => { const sid = w.actors[id]?.sessionID; return sid && w.cancellations[sid] && w.cancellations[sid] !== "confirmed"; })) throw new Error("Superseded cancellation remains unconfirmed");
      let walk: Assignment | undefined = next; const seen = new Set([old.id]);
      while (walk) { if (seen.has(walk.id)) throw new Error("Supersession cannot form an outcome dependency cycle"); seen.add(walk.id); if (walk.dependencies.includes(old.id)) throw new Error("Replacement cannot depend on the obligation it replaces"); walk = walk.supersededBy ? w.assignments[walk.supersededBy] : undefined; }
      if (Object.values(w.messages).some(m => m.state === "sending" && (subtree.has(m.to) || subtree.has(m.from)))) throw new Error("Superseded message delivery is still uncertain");
      for (const m of Object.values(w.messages)) if (m.state === "pending" && subtree.has(m.to)) { m.state = "cancelled"; m.error = "superseded-assignment"; }
      old.supersededBy = next.id; old.supersessionReason = rationale; old.changedAtSequence = w.sequence + 1;
      this.invalidateAcceptance(w, "supersession");
    });
  }
  goalRequirement(id: string, session: string, op: string, input: Omit<Requirement, "id" | "version" | "source" | "created"> & { key: string }): Workflow {
    return this.edit(id, session, op, ["game-master"], w => { this.noPendingHuman(w); addRequirement(w, input); this.invalidateAcceptance(w, "requirement-added"); });
  }
  goalCandidate(id: string, session: string, op: string, identity: string, rationale: string): Workflow {
    return this.edit(id, session, op, ["game-master"], w => { this.noPendingHuman(w); candidate(w, identity, rationale); this.invalidateAcceptance(w, "candidate-changed"); });
  }
  goalRecovery(id: string, session: string, op: string, input: { action: "begin" | "finish"; episode?: string; requirement?: string; classification?: Recovery["classification"]; hypothesis?: string; change?: string; expected?: string; evidence?: string[]; progress?: boolean; rationale?: string }): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      this.noPendingHuman(w);
      if (input.action === "begin") recoveryBegin(w, `recovery-${stable(op)}`, { requirement: input.requirement!, classification: input.classification!, hypothesis: input.hypothesis!, change: input.change!, expected: input.expected! });
      else recoveryFinish(w, input.episode!, input.evidence ?? [], input.progress ?? false, input.rationale!);
    });
  }
  goalWait(id: string, session: string, op: string, input: { action: "wait" | "wake"; requirement: string; kind?: GoalWait["kind"]; owner?: string; condition?: string; decision?: DecisionRef; reason: string; evidence?: string[] }): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      this.noPendingHuman(w);
      if (input.action === "wait") waitFor(w, input.requirement, { kind: input.kind!, owner: input.owner!, condition: input.condition!, reason: input.reason, decision: input.decision });
      else wake(w, input.requirement, input.evidence ?? [], input.reason);
      this.send(w, "engine", "ash", "goal-dependency", `${input.action} for goal requirement ${input.requirement}: ${input.reason}. Goal remains unfinished unless every required outcome is actually satisfied.`, op);
    });
  }
  recoverClosed(id: string, session: string, op: string, reason: string): Workflow {
    return this.edit(id, session, op, ["ash-nazg"], w => {
      if (w.state !== "closed" || w.root !== session) throw new Error("Recovery belongs to original human in a closed council");
      required(reason, "Human recovery reason");
      if (Object.keys(w.background).length || Object.values(w.cancellations).some(s => s !== "confirmed") || Object.values(w.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state)) || Object.values(w.messages).some(m => m.state === "sending")) throw new Error("Closed council still has unconfirmed native effects; reconcile before recovery");
      const old = w.objectives.at(-1)!;
      const closure = { artifact: w.acceptedArtifact ?? "unknown", sequence: w.sequence, revision: revision(w), reason };
      w.objectives.push({ ...old, revision: old.revision + 1 });
      const next = newGoal(w.objectives.at(-1)!, w.sequence + 1, revision(w));
      if (w.goal) for (const r of Object.values(w.goal.requirements)) if (r.id !== "objective") next.requirements[r.id] = { ...r, version: r.version + 1 };
      next.closures = [...w.goal?.closures ?? [], closure]; next.policy = w.goal?.policy ?? next.policy; next.recoveries = w.goal?.recoveries ?? {};
      w.goal = next; delete w.acceptedArtifact;
      for (const t of Object.values(w.assignments)) { t.state = "stale"; t.changedAtSequence = w.sequence + 1; }
      for (const r of Object.values(w.reviews)) r.state = "stale";
      for (const m of Object.values(w.messages)) if (m.state === "pending") { m.state = "cancelled"; m.error = "human-recovery-continuation"; }
      w.state = "stopped"; w.generation++; w.humanExecution = false;
    }, false);
  }
  goalPolicy(id: string, session: string, op: string, policy: { perRequirement: number; total: number; nonprogress: number }, reason: string): Workflow {
    return this.edit(id, session, op, ["ash-nazg"], w => { if (w.state !== "stopped") throw new Error("Recovery policy changes require original human Stop"); required(reason, "Policy reason"); goal(w).policy = { ...policy }; goal(w).outcome = "open"; }, false);
  }
  goalAmend(id: string, session: string, op: string, requirementID: string, update: { text: string; criterion: string; required: boolean }, source: string): Workflow {
    return this.edit(id, session, op, ["ash-nazg"], w => {
      if (w.state !== "stopped") throw new Error("Goal amendment requires original human Stop");
      requirement(w, requirementID); required(update.text, "Human requirement"); required(update.criterion, "Human criterion"); required(source, "Exact human command");
      if (requirementID === "objective" && !update.required) throw new Error("Original objective cannot be made optional; explicitly correct or abandon the goal instead");
      this.applyCorrection(w, op, source, `Explicit human amendment of requirement ${requirementID}: ${source}. Retain the original goal and every compatible requirement.`, "all");
      const r = requirement(w, requirementID); r.text = update.text; r.criterion = update.criterion; r.required = update.required; r.source = source; delete goal(w).waits[r.id]; this.invalidateAcceptance(w, "human-goal-amendment");
    }, false);
  }
  goalReconcileWait(id: string, session: string, op: string, requirementID: string, reason: string): Workflow {
    return this.edit(id, session, op, ["ash-nazg"], w => {
      if (w.state !== "stopped" || goal(w).waits[requirementID]?.kind !== "unknown") throw new Error("Unknown wait reconciliation requires original human in a stopped council");
      required(reason, "Native reconciliation evidence/reason");
      if (Object.keys(w.background).length || Object.values(w.cancellations).some(x => x !== "confirmed") || Object.values(w.dispatches).some(d => ["starting", "uncertain"].includes(d.state)) || Object.values(w.messages).some(m => m.state === "sending")) throw new Error("Native effects remain unconfirmed");
      delete goal(w).waits[requirementID]; goal(w).outcome = "open";
    }, false);
  }
  ensureGoalProgress(id: string): Workflow | undefined {
    let current = this.store.get(id)!;
    let signal = progressSignal(current);
    if (!signal) return;
    const g = current.goal!;
    if (g.progress?.signature === signal.signature) {
      if (signal.action !== "diagnose" || g.diagnoses?.[signal.requirement] ||
        Object.keys(g.diagnoses ?? {}).length >= g.policy.total ||
        !perspectives.every(p => Object.values(current.reviews).some(r => r.perspective === p && r.milestone === "plan" && r.revision === revision(current) && r.state !== "stale")) ||
        Object.values(current.assignments).some(a => !a.supersededBy && a.requirements?.includes(signal!.requirement) && current.actors[a.actor]?.role === "wizard" && a.state !== "stale")) return;
      const requirementID = signal.requirement;
      const observations = requirementState(current, requirementID).evidence;
      const noProgress = Object.values(g.recoveries).filter(r => r.requirement === requirementID && r.state === "finished" && r.progress === false).length;
      const delegated = Object.values(current.coordination?.decisions ?? {}).find(d => {
        const v = d.versions.at(-1); return v?.owner === "wizard" && v.status === "open";
      });
      // A bare native turn is not a failed recovery episode. Do not invent a
      // diagnostic for intentionally idle/initial work without an observation
      // or an actual delegated ambiguity.
      if (!observations.length && noProgress < g.policy.nonprogress && !delegated) return;
      const gm = current.actors.gm!.sessionID!;
      const key = `automatic-diagnosis:${g.sourceHash}:${requirementID}`;
      const concernID = `concern-${stable(key)}`;
      const assignmentID = `assignment-${stable(key + ":assignment")}`;
      // Existing typed operations retain each intent and deduplication key.
      // This is a factual investigation, never a fabricated disagreement,
      // approval, product observation or native invocation.
      this.investigate(id, gm, key, { kind: "investigation", ...(delegated ? { decision: { decision: delegated.id, version: delegated.current } } : {}), property: `Progress of required outcome ${requirementID}`,
        claim: `The authorized goal remains unmet after an actionable ownership notice, but no outcome, active work or precise wait covers the remaining action. ${signal.next}`,
        evidence: observations, resolution: "Independent source-grounded diagnosis identifies a permitted next step or substantiates one exact missing external/authority condition without weakening the goal.",
        reopen: "New current evidence changes the diagnosis or shows the proposed route does not advance the original outcome." });
      this.assign(id, gm, key + ":assignment", { role: "wizard", objective: `Independently diagnose the blocker to ${requirementID}; do not ask the human to repeat the goal or choose routine scoring.`,
        boundaries: "Read-only investigation within existing native permissions and the original objective. Preserve the full plan, settled decisions, failures, Stop and unknown-effect fences. Do not replay operations or infer missing observations or authority.",
        acceptance: "Report a concrete supported recommendation and its limits, bound to the exact current requirement/version and candidate using assessment-purpose evidence. Distinguish a bad measurement from a product defect. Name any genuinely external missing condition precisely. This is diagnosis, not product delivery or permission.",
        dependencies: [], writes: [], requirements: [requirementID], dispute: concernID, decisions: [] });
      this.store.change(id, key + ":bound", w => {
        if (!w || w.state !== "active") throw new Error("Goal stopped during automatic diagnosis; no native admission is implied");
        w.goal!.diagnoses ??= {};
        w.goal!.diagnoses[requirementID] ??= { concern: concernID, assignment: assignmentID, signature: signal!.signature, sequence: w.sequence + 1 };
        this.send(w, "engine", "gm", "goal-investigation", `A bounded read-only Wizard assignment ${assignmentID} is prepared for unmet ${requirementID}, linked to actual concern ${concernID}. Admit this existing safe dispatch through rings.continue under your native permissions. Accept and disposition the findings before dependent recovery. No human question or new session is needed.`, key + ":notice");
        return w;
      });
      return this.store.get(id);
    }
    if (this.store.hasOperation(id, `goal-progress:${signal.signature}`)) return;
    return this.store.changeWhen(id, `goal-progress:${signal.signature}`, w => {
      if (!w || progressSignal(w)?.signature !== signal!.signature) return;
      w.goal!.progress = { signature: signal!.signature, requirement: signal!.requirement, action: signal!.action, sequence: w.sequence + 1 };
      this.send(w, "engine", "gm", "goal-progress", signal!.next, `goal-progress:${signal!.signature}`);
      return w;
    });
  }
  private assignmentPrompt(w: Workflow, assignment: Assignment): string {
    const dispute = assignment.dispute ? w.concerns[assignment.dispute] : undefined;
    return `Assignment ${assignment.id}.\n${JSON.stringify(assignment)}\n${dispute ? `Disputed question and direct response: ${JSON.stringify(dispute)}\nInvestigate independently. State what evidence would change the recommendation.` : ""}\nReport with rings.result. Do not claim completion from prose alone.`;
  }
  evidence(id: string, session: string, op: string, input: Omit<Evidence, "id" | "revision" | "reporter" | "sequence" | "retainedFrom" | "applicability">): Workflow {
    return this.edit(id, session, op, ["game-master", "owner", "worker", "wizard", ...perspectives], (w, a) => {
      if (w.state === "closed") throw new Error("Closed acceptance evidence is immutable");
      for (const field of ["artifact", "identity", "method", "behavior"] as const) required(input[field], field);
      if (Object.values(w.actors).some(actor => input.identity === actor.id || input.identity === actor.sessionID)) throw new Error("Evidence identity must identify the artifact revision, not its reporter. Use the exact revision key from the acceptance review or a content hash.");
      const unmet = input.result === "pass" ? [] : (input.claims ?? []).filter(c => {
        const r = requirement(w, c.requirement);
        if (!r.required || c.version !== r.version || c.purpose !== r.purpose) return false;
        const prior = Object.values(w.evidence).some(e => e.revision === revision(w) && e.result !== "pass" && e.claims?.some(x => x.requirement === r.id && x.version === r.version && x.purpose === r.purpose));
        return !prior || requirementState(w, r.id, c.candidate).state === "satisfied";
      });
      const eid = `evidence-${stable(op)}`; w.evidence[eid] = { artifact: input.artifact, identity: input.identity, method: input.method, result: input.result, behavior: input.behavior, limits: input.limits, id: eid, revision: a.assignment ? w.assignments[a.assignment]!.revision : revision(w), reporter: a.id, ...(input.claims ? { claims: structuredClone(input.claims) } : {}), decisions: a.assignment ? w.assignments[a.assignment]?.decisions : decisionRefs(w).filter(r => decisionVersion(w, r.decision).status === "resolved"), sequence: w.sequence + 1 };
      validateClaims(w, w.evidence[eid]!);
      if (unmet.length) this.invalidateAcceptance(w, "new-required-observation");
      if (unmet.length) this.send(w, "engine", "gm", "required-outcome-unmet", `New unmet required claim ${eid}: ${JSON.stringify(unmet)}. Preserve the observation and original requirement. Diagnose once with goal_recovery or a precise goal_wait; repeated observations of this already-known failure do not require repeated diagnosis or notices. Product failure cannot satisfy delivery. For an assessment requirement, distinguish the subject's failing behavior (purpose=behavior) from the supported assessment (purpose=assessment). A mistaken assessment claim can be corrected by bounded measurement recovery plus supported assessment evidence resolving that claim; the raw product failure stays unchanged.`, eid);
    }, false);
  }
  result(id: string, session: string, op: string, assignmentID: string, report: string, evidenceIDs: string[]): Workflow {
    return this.edit(id, session, op, ["owner", "worker", "wizard"], (w, a) => {
      const task = w.assignments[assignmentID];
      if (!task || task.actor !== a.id) throw new Error("Only the assigned actor can report this assignment");
      for (const eid of evidenceIDs) if (!w.evidence[eid]) throw new Error(`Unknown evidence ${eid}`);
      required(report, "Report");
      if (w.state !== "active" || !["running", "blocked"].includes(task.state) || task.revision !== revision(w) || !this.eligibleChain(w, a, true)) {
        const rid = `late-report-${stable(op)}`;
        (w.lateReports ??= {})[rid] = { id: rid, assignment: task.id, reporter: a.id, revision: task.revision, generation: w.generation, report, evidence: evidenceIDs, observedAt: this.now() };
        if (w.state === "stopped" && task.state !== "accepted") { task.state = "stale"; task.changedAtSequence = w.sequence + 1; }
        return;
      }
      (task.reports ??= []).push({ report, evidence: [...evidenceIDs], sequence: w.sequence + 1, scopeVersion: task.scopeVersion ?? 1 });
      task.report = report; task.evidence = evidenceIDs; task.state = "reported"; task.changedAtSequence = w.sequence + 1;
      if (w.state === "active") this.send(w, a.id, task.owner, "result", JSON.stringify(task), op, assignmentID);
    }, false);
  }
  acceptAssignment(id: string, session: string, op: string, assignmentID: string): Workflow {
    return this.edit(id, session, op, ["game-master", "owner"], (w, a) => {
      this.commitment(w, a);
      const t = w.assignments[assignmentID];
      if (t) { if (t.supersededBy) throw new Error("Assignment is superseded; accept its replacement"); requireDecisions(w, dependenciesFor(w, t.writes, t.decisions)); }
      if (!t || t.owner !== a.id || t.revision !== revision(w) || t.state !== "reported") throw new Error("Only the owner can accept a reported assignment");
      if (Object.values(w.assignments).some(child => this.ancestor(w, t, child) && child.revision === revision(w) && !obligationSatisfied(w, child))) throw new Error("Delegated outcomes remain unaccepted");
      this.checkEvidence(w, t.evidence, t.id); t.state = "accepted"; t.changedAtSequence = w.sequence + 1;
    });
  }
  rework(id: string, session: string, op: string, assignmentID: string, text: string, changes?: { writes?: string[]; decisions?: DecisionRef[] }): Workflow {
    return this.edit(id, session, op, ["game-master", "owner"], (w, a) => {
      this.commitment(w, a);
      const t = w.assignments[assignmentID];
      if (!t || t.owner !== a.id || t.revision !== revision(w) || !["reported", "blocked"].includes(t.state)) {
        const next = !t ? "Read rings.status for an existing assignment ID."
          : t.owner !== a.id ? `Only owner ${t.owner} (session ${w.actors[t.owner]?.sessionID ?? "not yet bound"}) may request rework.`
          : t.revision !== revision(w) || t.state === "stale" ? "This assignment is superseded. Reconcile the current objective; do not revive old work."
          : t.state === "running" || t.state === "pending" ? "The owner may send a clarification through rings.message; it must not replay creation. Rework is legal only after the actor reports or a native outcome blocks it. A real human scope correction must be classified by original Ash."
          : "Accepted work cannot be silently reopened. Reconcile a new bounded assignment with current requirements and write ownership.";
        throw new Error(`Rework requires an owned current reported or blocked assignment, not pending, running, accepted or stale work. Assignment ${assignmentID}: state=${t?.state ?? "missing"}, owner=${t?.owner ?? "none"}, caller=${a.id}, revision=${t?.revision ?? "none"} (current ${revision(w)}). ${next}`);
      }
      if (!w.actors[t.actor]?.sessionID || Object.values(w.dispatches).some(d => d.actor === t.actor && ["pending", "starting", "uncertain"].includes(d.state))) throw new Error("Rework requires a confirmed actor session and reconciled native dispatch");
      required(text, "Rework request");
      if (t.supersededBy) throw new Error("Superseded assignment cannot be reworked");
      const nextWrites = changes?.writes ? this.normalizeWrites(changes.writes) : t.writes;
      if (nextWrites.length) assertRepairAdmission(w, t.requirements);
      const refs = dependenciesFor(w, nextWrites, changes?.decisions ?? t.decisions); requireDecisions(w, refs);
      const parent = a.assignment ? w.assignments[a.assignment] : undefined;
      if (parent && nextWrites.some(p => !parent.writes.some(q => this.contains(q, p)))) throw new Error("Reworked scope must remain within the owner's declared boundaries");
      this.availableWrites(w, { ...t, writes: nextWrites });
      t.scopeHistory ??= []; t.scopeHistory.push({ version: t.scopeVersion ?? 1, writes: t.writes, decisions: t.decisions ?? [], sequence: w.sequence + 1 });
      t.scopeVersion = (t.scopeVersion ?? 1) + 1; t.writes = nextWrites; t.decisions = refs; t.state = "running"; t.evidence = []; t.changedAtSequence = w.sequence + 1; t.reworkedAtSequence = w.sequence + 1;
      this.invalidateAcceptance(w, "rework");
      this.send(w, a.id, t.actor, "rework", text + "\nAuthoritative updated assignment:\n" + JSON.stringify(t), op, assignmentID);
    });
  }
  reviewResult(id: string, session: string, op: string, reviewID: string, response: string, concern?: Omit<Concern, "id" | "author" | "revision" | "artifact" | "disposition" | "dispositionVersion" | "acknowledged" | "responses" | "notifiedAt" | "missingReason" | "notificationDue" | "responseDue">): Workflow {
    return this.edit(id, session, op, [...perspectives], (w, a) => {
      const r = w.reviews[reviewID];
      if (!r || r.perspective !== a.id || r.revision !== revision(w) || r.state === "stale") throw new Error("Review does not belong to this perspective or revision");
      if (r.state === "answered") throw new Error("Review already answered; respond to its concern instead");
      requireDecisions(w, r.decisions);
      required(response, "Review response"); r.response = response; r.state = "answered"; delete r.missingReason;
      if (concern) {
        required(concern.property, "Protected property"); required(concern.claim, "Disputed claim"); required(concern.resolution, "Practical resolution"); required(concern.reopen, "Reopen condition");
        for (const e of concern.evidence) if (!w.evidence[e]) throw new Error(`Unknown concern evidence ${e}`);
        const cid = `concern-${stable(reviewID)}`;
        w.concerns[cid] = { property: concern.property, claim: concern.claim, evidence: concern.evidence, resolution: concern.resolution, reopen: concern.reopen, id: cid, author: a.id, revision: r.revision, artifact: r.artifact, disposition: "unresolved", dispositionVersion: 0, acknowledged: false, responses: [] }; r.concern = cid;
      }
      this.send(w, a.id, "gm", "review-result", JSON.stringify({ review: r, concern: r.concern ? w.concerns[r.concern] : undefined }), op);
    });
  }
  respond(id: string, session: string, op: string, concernID: string, text: string, reopen: boolean, proposal?: number): Workflow {
    return this.edit(id, session, op, ["ash-nazg", "game-master", "owner", "worker", "wizard", ...perspectives], (w, a) => {
      const c = w.concerns[concernID]; if (!c) throw new Error("Concern not found"); required(text, "Response");
      if (reopen && a.id !== c.author && a.role !== "game-master") throw new Error("Only the author or Game Master can reopen a concern");
      // A reply identifies the proposal it actually saw, never whichever one
      // happens to be current when a delayed native turn eventually arrives.
      const latest = () => new Error(`Concern ${c.id} requires the exact current proposal version ${c.dispositionVersion}. Read rings.status and pass proposal: ${c.dispositionVersion}; an older or missing version cannot acknowledge or reopen this disposition.`);
      if (proposal !== undefined && (!Number.isSafeInteger(proposal) || proposal < 0 || proposal > c.dispositionVersion)) throw latest();
      if ((c.disposition !== "unresolved" && (a.id === c.author || reopen)) || (reopen && proposal !== undefined)) {
        if (proposal !== c.dispositionVersion) throw latest();
      }
      c.responses.push({ actor: a.id, text, ...(proposal !== undefined ? { proposal } : {}) });
      if (reopen) { c.disposition = "unresolved"; c.acknowledged = false; delete c.responseDue; delete c.notificationDue; delete c.notifiedAt; delete c.missingReason; }
      else if (a.id === c.author && c.disposition !== "unresolved") { c.acknowledged = true; delete c.responseDue; delete c.notificationDue; delete c.missingReason; }
      this.send(w, a.id, a.id === "gm" ? c.author : "gm", "concern-response", JSON.stringify(c), op);
    });
  }
  dispose(id: string, session: string, op: string, concernID: string, disposition: Exclude<Concern["disposition"], "unresolved">, rationale: string): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      this.noPendingHuman(w);
      const c = w.concerns[concernID]; if (!c) throw new Error("Concern not found"); required(rationale, "Rationale");
      if (c.dispositionVersion === Number.MAX_SAFE_INTEGER) throw new Error("Concern proposal versions exhausted; preserve history and start a fresh workflow");
      c.dispositionVersion++; c.disposition = disposition; c.rationale = rationale; c.decisionMaker = "gm"; c.acknowledged = false; c.notificationDue = this.now() + this.reviewWindow; delete c.responseDue; delete c.notifiedAt; delete c.missingReason;
      if (c.author === "gm") { c.acknowledged = true; delete c.notificationDue; return; }
      this.send(w, "gm", c.author, "disposition", `Proposed disposition version ${c.dispositionVersion}. Challenge or acknowledge it with rings.concern_response and proposal: ${c.dispositionVersion}.\n${JSON.stringify(c)}`, op, `proposal:${concernID}:${c.dispositionVersion}`);
    });
  }
  correct(id: string, op: string, source: string, text: string, affected: string[] | "all" = "all"): Workflow {
    return this.store.change(id, op, w => {
      if (!w || w.state === "closed") throw new Error("No open workflow");
      this.applyCorrection(w, op, source, text, affected);
      return w;
    });
  }
  private applyCorrection(w: Workflow, op: string, source: string, text: string, affected: string[] | "all"): void {
      required(text, "Human correction");
      const previous = w.objectives.at(-1)!;
      // Earlier acceptance text may directly contradict the exact correction.
      // Preserve that history, not its obsolete criteria as current obligations.
      w.objectives.push({ revision: previous.revision + 1, source, text,
        interpretation: "Apply the exact human correction. Retain prior requirements and constraints only where consistent with this source; do not expand the requested scope.",
        constraints: previous.constraints,
        acceptance: `Satisfy the exact corrected human instruction below. Retain prior requirements and constraints only where consistent with this correction; superseded acceptance criteria are historical, not current obligations.\n${text}` });
      delete w.acceptedArtifact;
      if (w.goal) {
        const previousGoal = w.goal;
        const currentObjective = w.objectives.at(-1)!;
        currentObjective.references = [...currentObjective.references ?? [], { source: previousGoal.source, text: previousGoal.specification, sha256: previousGoal.sourceHash }];
        const next = newGoal(currentObjective, w.sequence + 1, revision(w));
        for (const r of Object.values(previousGoal.requirements)) if (r.id !== "objective") next.requirements[r.id] = { ...r, version: r.version + 1 };
        next.policy = previousGoal.policy; next.recoveries = previousGoal.recoveries; next.diagnoses = previousGoal.diagnoses; next.closures = previousGoal.closures; w.goal = next;
      }
      const current = Object.values(w.assignments).filter(a => a.revision === previous.revision && a.state !== "stale");
      const retained = new Set(current.filter(a => affected !== "all" && !affected.includes(a.id)).map(a => a.id));
      if (affected !== "all") for (const aid of affected) if (!w.assignments[aid]) throw new Error(`Unknown affected assignment ${aid}`);
      // Ownership and explicit dependencies both carry invalidation transitively.
      let changed = true;
      while (changed) {
        changed = false;
        for (const a of current) {
          const parent = w.actors[a.owner]?.assignment;
          if (retained.has(a.id) && ((parent && !retained.has(parent)) || a.dependencies.some(dep => !retained.has(dep)))) { retained.delete(a.id); changed = true; }
        }
      }
      for (const a of current) {
        a.changedAtSequence = w.sequence + 1;
        if (!retained.has(a.id)) { a.state = "stale"; const sid = w.actors[a.actor]?.sessionID; if (sid) w.cancellations[sid] = "pending"; }
        else {
          a.revision = revision(w);
          a.evidence = a.evidence.map(eid => {
            const old = w.evidence[eid];
            if (!old || old.revision !== previous.revision) throw new Error("Retained outcome lacks evidence applicable to the immediately previous revision");
            const retainedID = `evidence-retained-${stable(op, a.id, eid)}`;
            w.evidence[retainedID] = { ...old, id: retainedID, revision: revision(w), retainedFrom: eid, applicability: { source, correction: op, assignment: a.id, rationale: "Human explicitly classified this outcome as unaffected; ownership and dependency closure excluded affected outcomes." } };
            return retainedID;
          });
        }
      }
      for (const r of Object.values(w.reviews)) r.state = "stale";
      for (const d of Object.values(w.dispatches)) if (["pending", "starting", "uncertain"].includes(d.state)) {
        const actor = w.actors[d.actor]!;
        if (actor.assignment && w.assignments[actor.assignment]!.revision === revision(w) && w.assignments[actor.assignment]!.state !== "stale") {
          d.revision = revision(w);
          if (d.state === "pending") d.text = `Retained unaffected assignment after human correction.\n${JSON.stringify(w.assignments[actor.assignment])}`;
        } else if (actor.role === "game-master" && d.state === "pending") {
          d.revision = revision(w); d.text = `Coordinate the corrected objective. First create plan reviews.\n${JSON.stringify(w.objectives.at(-1))}`;
        } else d.state = d.state === "pending" ? "cancelled" : "uncertain";
      }
      for (const m of Object.values(w.messages)) {
        if (m.state === "pending") { m.state = "cancelled"; m.error = "superseded-by-human-correction"; }
        else if (m.state === "sending") m.error = "superseded delivery requires native reconciliation";
      }
      if (w.state === "active") {
        const recipients = Object.values(w.actors).filter(a => a.sessionID && a.id !== "ash" && a.id !== "gm").map(actor => {
          let ancestor: Actor | undefined = actor; const seen = new Set<string>(); let superseded: Assignment | undefined;
          while (ancestor && !seen.has(ancestor.id)) {
            seen.add(ancestor.id);
            const assignment: Assignment | undefined = ancestor.assignment ? w.assignments[ancestor.assignment] : undefined;
            if (assignment && (assignment.state === "stale" || assignment.revision !== revision(w))) { superseded = assignment; break; }
            ancestor = w.actors[ancestor.parent];
          }
          // A cancellation, blocked outcome or uncertain admission alone is not
          // permanent supersession. Keep that current traffic pending for its
          // existing reconciliation path; never guess a native delivery result.
          const reason = superseded ? `correction-notice-not-delivered: permanently superseded assignment ${superseded.id} (state ${superseded.state}, revision ${superseded.revision}; current objective revision ${revision(w)})` : undefined;
          return { actor, reason };
        });
        const notDelivered = recipients.filter(r => r.reason).map(r => ({ actor: r.actor.id, reason: r.reason }));
        const classification = notDelivered.length ? `\nCorrection notices not delivered (not agreement): ${JSON.stringify(notDelivered)}. Native cancellation and admission obligations remain unchanged.` : "";
        this.send(w, "ash", "gm", "human-correction", `Source ${source}: ${text}\nReconcile affected work. Create plan reviews for the new objective revision.${classification}`, op);
        for (const { actor, reason } of recipients) {
          const mid = this.send(w, "ash", actor.id, "human-correction", `Objective revision ${revision(w)} changed. Read rings.status before further work. Source ${source}: ${text}`, op);
          // This exact new notice has never left the transaction. Preserve its
          // immutable payload/provenance but never wake superseded native work.
          if (reason) { w.messages[mid]!.state = "cancelled"; w.messages[mid]!.error = reason; }
        }
      }
  }
  humanInput(id: string, source: string, text: string): Workflow {
    return this.store.change(id, `human-input:${source}`, w => {
      if (!w) throw new Error("Workflow not found");
      w.humanInputs[source] = { text, state: "pending" };
      w.humanExecution = statusEligible(w); return w;
    });
  }
  classifyHuman(id: string, session: string, op: string, source: string, effect: "conversation" | "correction", affected: string[]): Workflow {
    return this.edit(id, session, op, ["ash-nazg"], w => {
      const input = w.humanInputs[source]; if (!input || input.state !== "pending") throw new Error("Source is not pending original human input");
      if (effect === "correction") {
        if (w.state === "closed") throw new Error("This workflow is closed. Start a fresh Ash-nazg session for a new objective.");
        for (const target of affected) if (target !== "*" && !w.assignments[target]) throw new Error(`Unknown affected assignment ${target}`);
        if (!affected.length) throw new Error("A correction needs explicit affected assignments or [*]");
        this.applyCorrection(w, op, source, input.text, affected.includes("*") ? "all" : affected);
      }
      input.state = effect;
    }, false);
  }
  /** Called only after VERIFIED native prompt/synthetic-message admission. */
  markNotified(id: string, op: string, reference: string): Workflow {
    return this.store.change(id, op, w => {
      if (!w) throw new Error("Workflow not found");
      if (w.state === "closed") return w;
      // Admission can arrive after execution has already failed. Preserve the
      // trusted terminal classification atomically, not in a later repair write.
      const r = w.reviews[reference];
      if (r && r.revision === revision(w) && !["answered", "stale"].includes(r.state) && !r.missingReason?.startsWith("native-execution-failed:")) {
        const notifiedAt = this.now(); r.notifiedAt = notifiedAt; r.due = notifiedAt + this.reviewWindow; r.state = "pending"; delete r.missingReason;
      }
      const proposal = /^proposal:(concern-[^:]+):([1-9][0-9]*)$/.exec(reference);
      const c = proposal ? w.concerns[proposal[1]!] : undefined;
      if (c && reference === `proposal:${c.id}:${c.dispositionVersion}` && c.disposition !== "unresolved" && !c.acknowledged && c.notifiedAt === undefined && !c.missingReason?.startsWith("native-execution-failed:")) {
        const notifiedAt = this.now(); c.notifiedAt = notifiedAt; c.responseDue = notifiedAt + this.reviewWindow; delete c.notificationDue; delete c.missingReason;
      }
      return w;
    });
  }
  private invalidateAcceptance(w: Workflow, reason: string): void {
    const stale = new Set(Object.values(w.reviews).filter(r => r.revision === revision(w) && r.milestone === "acceptance").map(r => r.id));
    for (const rid of stale) w.reviews[rid]!.state = "stale";
    // Keep historical advice and concerns, but do not admit an obsolete question.
    for (const m of Object.values(w.messages)) if (m.state === "pending" && m.reference && stale.has(m.reference)) { m.state = "cancelled"; m.error = `acceptance-review-invalidated-by-${reason}`; }
    for (const d of Object.values(w.dispatches)) if (d.state === "pending" && d.reference && stale.has(d.reference)) d.state = "cancelled";
  }
  private planOpportunities(w: Workflow): void {
    for (const p of perspectives) if (!Object.values(w.reviews).some(r => r.perspective === p && r.milestone === "plan" && r.revision === revision(w) && r.state !== "stale")) throw new Error(`Create all Three current plan review opportunities first; missing ${p}`);
  }
  private eligibleChain(w: Workflow, actor: Actor, reporting = false): boolean {
    const seen = new Set<string>();
    let current: Actor | undefined = actor;
    while (current?.assignment) {
      if (seen.has(current.id)) return false;
      seen.add(current.id);
      const t: Assignment | undefined = w.assignments[current.assignment];
      if (t?.supersededBy) return false;
      const states = reporting && current.id === actor.id ? ["running", "blocked"] : ["pending", "running", "reported"];
      if (!t || !requirementReady(w, t.requirements) || t.actor !== current.id || t.revision !== revision(w) || !states.includes(t.state)) return false;
      current = w.actors[t.owner];
    }
    return current?.id === "gm" || current?.id === "ash" || (current !== undefined && perspectives.some(p => p === current!.role));
  }
  private commitment(w: Workflow, actor: Actor): void {
    this.noPendingHuman(w);
    if (actor.assignment) { const t = w.assignments[actor.assignment]; if (t) requireDecisions(w, dependenciesFor(w, t.writes, t.decisions)); }
    if (actor.role !== "game-master" && !this.eligibleChain(w, actor)) throw new Error("Caller and every owner require current eligible assignments, not stale, blocked or accepted work");
  }
  private normalizeWrites(writes: string[]): string[] {
    return writes.map(p => {
      if (!p?.trim() || p.startsWith("/") || p.split("/").includes("..") || /[\\*?\[\]]/.test(p)) throw new Error("Write boundaries must be relative paths without parent traversal");
      const normalized = posix.normalize(p).replace(/\/+$/, "");
      if (!normalized || normalized === ".") throw new Error("Repository-root write boundaries are not allowed; declare explicit relative paths");
      return normalized;
    });
  }
  private scopeKey(path: string): string {
    // APFS/Windows can alias case and Unicode spellings. Be conservative there,
    // without rewriting declared paths or inventing case aliases on Linux.
    return process.platform === "darwin" || process.platform === "win32" ? path.normalize("NFC").toUpperCase().toLowerCase().normalize("NFC") : path;
  }
  private contains(parent: string, child: string): boolean {
    const p = this.scopeKey(parent); const c = this.scopeKey(child);
    return c === p || c.startsWith(p + "/");
  }
  private ancestor(w: Workflow, parent: Assignment, child: Assignment): boolean {
    const visited = new Set<string>();
    let owner = w.actors[child.owner];
    while (owner?.assignment && !visited.has(owner.assignment)) {
      if (owner.assignment === parent.id) return true;
      visited.add(owner.assignment); owner = w.actors[w.assignments[owner.assignment]!.owner];
    }
    return false;
  }
  private availableWrites(w: Workflow, task: Assignment): void {
    const writes = this.normalizeWrites(task.writes);
    for (const other of Object.values(w.assignments)) {
      if (other.id === task.id || other.supersededBy) continue;
      // A failed owner/worker is not proof that its shell or descendants stopped.
      // Reserve the whole declared owner scope until every recorded obligation
      // in its actor subtree is quiescent, even when the outcome is blocked.
      const actors = new Set([other.actor]);
      for (let size = -1; size !== actors.size;) { size = actors.size; for (const actor of Object.values(w.actors)) if (actors.has(actor.parent)) actors.add(actor.id); }
      const dispatches = Object.values(w.dispatches).filter(d => actors.has(d.actor));
      const sessions = new Set([...Object.values(w.actors).filter(a => actors.has(a.id)).flatMap(a => a.sessionID ? [a.sessionID] : []), ...dispatches.flatMap(d => [...(d.observedSessions ?? []), ...(d.sessionID ? [d.sessionID] : [])])]);
      const live = ["pending", "running", "reported"].includes(other.state)
        || Object.values(w.background).some(b => sessions.has(b.sessionID))
        || [...sessions].some(sid => w.cancellations[sid] && w.cancellations[sid] !== "confirmed")
        || dispatches.some(d => ["pending", "starting", "uncertain"].includes(d.state) || w.background[`native-admission:${d.id}`]);
      if (!live) continue;
      const theirs = this.normalizeWrites(other.writes);
      const delegated = other.revision === revision(w) && task.revision === revision(w) && !["stale", "blocked"].includes(other.state) && (this.ancestor(w, other, task) ? writes.every(p => theirs.some(q => this.contains(q, p))) : this.ancestor(w, task, other) && theirs.every(p => writes.some(q => this.contains(q, p))));
      if (!delegated && writes.some(p => theirs.some(q => this.contains(p, q) || this.contains(q, p)))) throw new Error(`Write boundary conflicts with ${other.id}; isolate or serialize the work`);
    }
  }
  private noPendingHuman(w: Workflow): void {
    if (Object.values(w.humanInputs).some(i => i.state === "pending")) throw new Error("A human input awaits Ash-nazg classification. New commitments are suspended.");
  }
  stop(id: string, op: string, boundary?: { epoch: string; nativeID: string }): Workflow {
    return this.store.change(id, op, w => {
      if (!w) throw new Error("Workflow not found");
      if (w.state === "closed") return w;
      w.state = "stopped"; w.generation++; w.humanExecution = false;
      if (boundary) prepareStopBoundary(w, boundary.epoch, boundary.nativeID);
      for (const a of Object.values(w.actors)) if (a.sessionID) w.cancellations[a.sessionID] ??= "pending";
      for (const d of Object.values(w.dispatches)) for (const sid of d.observedSessions ?? []) w.cancellations[sid] ??= "pending";
      for (const m of Object.values(w.messages)) {
        if (m.state === "pending") { m.state = "cancelled"; m.error = "human-stop"; }
        else if (m.state === "sending") m.error = "stopped delivery requires native reconciliation";
      }
      for (const d of Object.values(w.dispatches)) {
        if (d.state === "starting") d.state = "uncertain";
        else if (d.state === "pending") d.state = "cancelled";
      }
      return w;
    });
  }
  resume(id: string, source: string): Workflow {
    const observed = this.store.get(id);
    let proven = new Set<string>();
    if (observed?.state === "stopped" && !Object.keys(observed.background).length
      && Object.values(observed.cancellations).every(status => status === "confirmed")) {
      const events = this.store.iterateEvents(id, { through: observed.sequence });
      const history = function* () { for (const event of events) { const snapshot: unknown = JSON.parse(event.body); assertCurrent(snapshot); invariant(snapshot); if (snapshot.sequence !== event.seq) throw new Error("Event sequence mismatch"); yield snapshot; } };
      proven = this.provenUnstarted(observed, Object.values(observed.actors), history());
    }
    return this.store.change(id, `resume:${source}`, w => {
      if (!w || w.state !== "stopped") throw new Error("Only a human can explicitly resume a stopped workflow");
      if (w.sequence !== observed?.sequence) throw new Error("Workflow changed during resume history inspection; inspect again without replaying an admission");
      this.noPendingHuman(w);
      if (Object.keys(w.background).length) throw new Error("Background work remains active or unconfirmed");
      if (Object.values(w.cancellations).some(s => s !== "confirmed")) throw new Error("Cancellation remains unconfirmed");
      if (Object.values(w.dispatches).some(d => d.state === "uncertain")) throw new Error("Reconcile uncertain dispatch before resume");
      if (!w.actors.gm!.sessionID && !proven.has(w.actors.gm!.id)) throw new Error("Unbound Game Master is not proven unstarted; reconcile its native history before resume. Never replay an uncertain start.");
      const pending = Object.values(w.assignments).filter(t => t.revision === revision(w) && t.state === "pending");
      const recoverable = new Set(pending.filter(t => w.actors[t.actor]?.assignment === t.id && ["worker", "owner", "wizard"].includes(w.actors[t.actor]!.role) && proven.has(t.actor)).map(t => t.id));
      // A child's original parent may itself need creation. Queue behind that
      // exact parent only; an ineligible/missing ancestor cannot be swapped out.
      for (let size = -1; size !== recoverable.size;) {
        size = recoverable.size;
        for (const t of pending) if (recoverable.has(t.id)) {
          let parent = w.actors[t.owner]; const seen = new Set([t.actor]);
          while (parent && !seen.has(parent.id)) {
            seen.add(parent.id);
            if (parent.assignment) {
              const outcome = w.assignments[parent.assignment];
              if (!outcome || outcome.revision !== revision(w) || !["pending", "running"].includes(outcome.state) || (!parent.sessionID && !recoverable.has(outcome.id))) break;
            } else if (!["gm", "ash"].includes(parent.id)) break;
            if (parent.id === "ash") { parent = undefined; break; }
            parent = w.actors[parent.parent];
          }
          if (parent || !seen.has("ash")) recoverable.delete(t.id);
        }
      }
      w.state = "active"; w.cancellations = {};
      const text = "Human authorized resume. Reconcile artifacts and assignments before new work. Use rings.continue for safe pending dispatches belonging to your registered parent identity.";
      if (w.actors.gm!.sessionID) this.send(w, "ash", "gm", "resume", text, source);
      else this.dispatch(w, "gm", "ash", text + " First create current plan reviews.", `resume:${source}`);
      for (const t of pending) {
        if (!recoverable.has(t.id)) {
          t.state = "blocked"; t.changedAtSequence = w.sequence + 1;
          this.send(w, "engine", "gm", "resume-blocked", `Assignment ${t.id} was not recreated: its actor/registered parent is not proven unstarted and eligible. Inspect native history and reconcile explicitly; never replay a possibly admitted start.`, `resume-blocked:${source}:${t.id}`);
          continue;
        }
        const ordinal = Object.values(w.dispatches).filter(d => d.actor === t.actor).length + 1;
        this.dispatch(w, t.actor, t.owner, this.assignmentPrompt(w, t), `resume:${source}:${t.id}:${ordinal}`);
        this.send(w, "engine", t.owner, "parent-continuation", `Human authorized recovery of proven-unstarted assignment ${t.id}, actor ${t.actor}. Invoke rings.continue from this registered parent to admit its fresh pending dispatch through native permissions.`, `resume-parent:${source}:${t.id}:${ordinal}`);
      }
      return w;
    });
  }
  private provenUnstarted(w: Workflow, actors: Actor[], history: Iterable<Workflow>): Set<string> {
    const candidates = new Map(actors.flatMap(actor => {
      const dispatches = Object.values(w.dispatches).filter(d => d.actor === actor.id);
      return actor.sessionID || !dispatches.length || dispatches.some(d => d.state !== "cancelled" || d.parent !== actor.parent)
        || actor.assignment && w.assignments[actor.assignment]?.owner !== actor.parent
        ? [] : [[actor.id, { actor, dispatches, cancelled: new Set<string>() }] as const];
    }));
    let previous: Workflow | undefined;
    for (const snapshot of history) {
      if (snapshot.sequence !== (previous?.sequence ?? 0) + 1) throw new Error("Event sequence gap; resume history proof is incomplete");
      for (const [id, candidate] of candidates) {
        const { actor, cancelled } = candidate; const observed = snapshot.actors[id];
        if (observed && (observed.sessionID || observed.parent !== actor.parent)
          || Object.values(snapshot.evidence).some(e => e.reporter === id)
          || Object.values(snapshot.lateReports ?? {}).some(r => r.reporter === id)) { candidates.delete(id); continue; }
        for (const d of Object.values(snapshot.dispatches).filter(d => d.actor === id)) {
          if (!["pending", "cancelled"].includes(d.state) || d.parent !== actor.parent || d.sessionID || d.observedSessions?.length || snapshot.background[`native-admission:${d.id}`]) { candidates.delete(id); break; }
          // Cancelled alone is not proof: retain the exact pending -> Stop
          // transition and reject any native admission in the entire history.
          if (d.state === "cancelled" && previous?.state === "active" && snapshot.state === "stopped" && snapshot.generation === previous.generation + 1 && previous.dispatches[d.id]?.state === "pending") cancelled.add(d.id);
        }
      }
      previous = snapshot;
    }
    if (previous?.sequence !== w.sequence) throw new Error("Resume history is incomplete");
    return new Set([...candidates].filter(([, c]) => c.dispatches.every(d => c.cancelled.has(d.id))).map(([id]) => id));
  }
  expire(id: string): Workflow {
    return this.store.change(id, `expiry:${this.now()}`, w => {
      if (!w) throw new Error("Workflow not found");
      if (w.state === "closed") return w;
      for (const r of Object.values(w.reviews)) if (r.state === "pending" && r.due <= this.now()) {
        r.state = r.notifiedAt === undefined ? "unavailable" : "missing"; r.missingReason = r.notifiedAt === undefined ? "notification-unconfirmed" : "response-missing";
        if (w.state === "active") this.send(w, "engine", "gm", "missing-review", `Review ${r.id}: ${r.state} (${r.missingReason}). This is not agreement.`, `${r.id}:expiry:${r.due}:${r.state}`);
      }
      for (const c of Object.values(w.concerns)) if (!c.acknowledged && ((c.notificationDue !== undefined && c.notificationDue <= this.now()) || (c.responseDue !== undefined && c.responseDue <= this.now()))) {
        delete c.responseDue; delete c.notificationDue; c.missingReason = c.notifiedAt === undefined ? "notification-unconfirmed" : "response-missing";
        if (w.state === "active") this.send(w, "engine", "gm", "concern-window-ended", `Concern ${c.id}, proposal ${c.dispositionVersion}: its response window ended without acknowledgement (${c.missingReason}). This is not agreement. Report the unacknowledged disposition if accepting.`, c.id + ":proposal:" + c.dispositionVersion + ":response-expiry:" + w.sequence);
      }
      return w;
    });
  }
  private checkEvidence(w: Workflow, ids: string[], assignment?: string): void {
    if (!ids.length) throw new Error("Acceptance requires passing evidence for the current revision. Select at least one current passing evidence ID.");
    for (const id of ids) if (w.evidence[id]) requireDecisions(w, w.evidence[id]!.decisions);
    const invalid = ids.filter(id => !w.evidence[id] || w.evidence[id]!.revision !== revision(w) || w.evidence[id]!.result !== "pass" || (assignment !== undefined && ((!!w.evidence[id]!.retainedFrom && w.evidence[id]!.applicability?.assignment !== assignment) || w.evidence[id]!.sequence <= (w.assignments[assignment]?.reworkedAtSequence ?? 0))));
    if (invalid.length) throw new Error(`Acceptance requires passing evidence for the current revision. Invalid selected evidence: ${invalid.map(id => `${id} (${w.evidence[id]?.result ?? "missing"}, revision ${w.evidence[id]?.revision ?? "missing"})`).join(", ")}. Preserve baseline failures in the store and report text, but select only current passing evidence IDs for acceptance. No artifact path or identity format change can repair a failed selection.`);
  }
  accept(id: string, session: string, op: string, artifact: string, evidenceIDs: string[], summary: string): Workflow {
    return this.edit(id, session, op, ["game-master"], w => {
      this.noPendingHuman(w); requireDecisions(w, decisionRefs(w)); this.checkEvidence(w, evidenceIDs); required(summary, "Acceptance summary");
      if (!evidenceIDs.some(id => w.evidence[id]!.identity === artifact)) throw new Error(`No integrated evidence has identity ${JSON.stringify(artifact)}. Record rings.evidence with identity exactly equal to this artifact revision key, then call rings.accept with the same artifact key. Other supporting evidence IDs can refer to component artifacts. Do not guess a different format.`);
      if (Object.keys(w.background).length) throw new Error("Background work remains active or unconfirmed");
      if (Object.values(w.cancellations).some(s => s !== "confirmed")) throw new Error("Cancellation remains unconfirmed");
      if (Object.values(w.dispatches).some(d => ["pending", "starting", "uncertain"].includes(d.state))) throw new Error("Native dispatch remains pending or uncertain");
      if (Object.values(w.assignments).some(a => a.revision === revision(w) && !obligationSatisfied(w, a))) throw new Error("Outcomes remain unaccepted");
      if (Object.values(w.concerns).some(c => c.disposition === "unresolved")) throw new Error("A concern lacks an explicit disposition");
      this.planOpportunities(w);
      if (Object.values(w.reviews).some(r => r.revision === revision(w) && (r.state === "pending" || (["missing", "unavailable"].includes(r.state) && !r.missingReason)))) throw new Error("A current review opportunity remains unclassified; record a response or bounded missing participation");
      for (const p of perspectives) {
        const r = Object.values(w.reviews).find(r => r.perspective === p && r.milestone === "acceptance" && r.artifact === artifact && r.revision === revision(w));
        if (!r || !["answered", "missing", "unavailable"].includes(r.state)) throw new Error(`Acceptance review opportunity remains open for ${p}`);
      }
      if (Object.values(w.concerns).some(c => !c.acknowledged && c.notifiedAt === undefined && !c.missingReason)) throw new Error("A concern author still has an open response opportunity: disposition notification is unconfirmed");
      if (Object.values(w.concerns).some(c => !c.acknowledged && c.responseDue !== undefined)) throw new Error("A concern author still has an open response opportunity. Await the response or its bounded window. Approval is not required.");
      const lastMutation = Math.max(0, ...Object.values(w.assignments).filter(a => a.revision === revision(w)).map(a => a.changedAtSequence ?? 0), ...decisionRefs(w).map(r => decisionVersion(w, r.decision).sequence));
      if (!evidenceIDs.some(id => { const e = w.evidence[id]!; return e.identity === artifact && !e.retainedFrom && e.sequence > lastMutation && decisionRefs(w).every(r => e.decisions?.some(d => d.decision === r.decision && d.version === r.version)); })) throw new Error("Final integrated evidence must be a fresh original current observation after the last assignment mutation/acceptance, never carried evidence");
      if (Object.values(w.messages).some(m => m.state === "sending")) throw new Error("Outbound delivery remains sending; reconcile before acceptance");
      if (Object.values(w.messages).some(m => m.state === "pending" && w.actors[m.to]?.sessionID && w.cancellations[w.actors[m.to]!.sessionID!] !== undefined)) throw new Error("Pending outbound delivery targets a cancellation obligation; reconcile before acceptance");
      const cancelledAtClose = Object.values(w.messages).filter(m => m.state === "pending" && m.kind !== "acceptance");
      for (const m of cancelledAtClose) { m.state = "cancelled"; m.error = "cancelled-at-close"; }
      assertGoalAcceptance(w, artifact, evidenceIDs);
      w.goal!.outcome = "succeeded";
      w.goal!.candidate ??= artifact;
      w.acceptedArtifact = artifact;
      this.send(w, "gm", "ash", "acceptance", JSON.stringify({ summary, artifact, evidence: evidenceIDs, cancelledAtClose: cancelledAtClose.map(m => ({ id: m.id, from: m.from, to: m.to, kind: m.kind, reason: m.error })), missingReviews: Object.values(w.reviews).filter(r => r.revision === revision(w) && r.state === "missing"), unavailableReviews: Object.values(w.reviews).filter(r => r.revision === revision(w) && r.state === "unavailable"), tradeoffs: Object.values(w.concerns).filter(c => c.disposition === "tradeoff"), unacknowledged: Object.values(w.concerns).filter(c => !c.acknowledged) }), op);
      w.state = "closed";
    });
  }
  bind(id: string, dispatchID: string, sessionID: string): Workflow {
    return this.store.change(id, `bind:${dispatchID}:${sessionID}`, w => {
      if (!w) throw new Error("Workflow not found"); const d = w.dispatches[dispatchID]; if (!d) throw new Error("Dispatch not found");
      if (w.state !== "active" || d.generation !== w.generation || d.revision !== revision(w) || !["pending", "starting", "started"].includes(d.state)) throw new Error("Dispatch was cancelled, uncertain, failed or superseded; reconcile native observations explicitly");
      const actor = w.actors[d.actor]!;
      if ((actor.sessionID && actor.sessionID !== sessionID) || (d.sessionID && d.sessionID !== sessionID)) throw new Error("Actor already has a different session");
      actor.sessionID = sessionID; d.sessionID = sessionID; d.observedSessions = [...new Set([...(d.observedSessions ?? []), sessionID])];
      if (actor.assignment) {
        const task = w.assignments[actor.assignment]!;
        if (!["pending", "running"].includes(task.state)) throw new Error("Only a pending/running assignment may bind a native session");
        task.state = "running"; task.changedAtSequence = w.sequence + 1;
      }
      return w;
    });
  }
  transitionDispatch(id: string, dispatchID: string, state: Dispatch["state"], error?: string): Workflow {
    return this.store.change(id, `dispatch:${dispatchID}:${state}`, w => {
      if (!w) throw new Error("Workflow not found"); const d = w.dispatches[dispatchID]!;
      if (!d) throw new Error("Dispatch not found");
      if (state === "starting") {
        this.commitment(w, w.actors[d.actor]!);
        if (w.actors[d.actor]?.sessionID || Object.values(w.dispatches).some(other => other.id !== d.id && other.actor === d.actor && ["starting", "uncertain"].includes(other.state))) throw new Error("Actor already has a bound or outstanding native creation");
        if (d.state !== "pending") throw new Error("Only a pending native dispatch may start");
      }
      if (w.state !== "active" || d.generation !== w.generation || d.revision !== revision(w)) {
        // A superseded callback cannot establish that a possibly-started task
        // never existed. Known admission failures may be explicitly failed.
        d.state = state === "failed" ? "failed" : (d.state === "uncertain" || d.state === "starting" || state === "uncertain" || state === "started") ? "uncertain" : "cancelled";
        d.error = error; return w;
      }
      if (state === "pending" && d.state !== "pending") throw new Error("A native creation cannot return to pending; reconcile its outcome explicitly");
      if (state === "cancelled" && ["starting", "started"].includes(d.state)) { state = "uncertain"; error = error ?? "Cancellation requested after possible native admission; confirm termination explicitly"; }
      if (["cancelled", "failed"].includes(d.state) && state === "started") { state = "uncertain"; error = error ?? "Late native completion contradicts a terminal dispatch record"; }
      if (d.state === "uncertain" && !["uncertain", "failed"].includes(state)) throw new Error("Uncertain dispatch requires explicit native reconciliation");
      if (state === "started" && !d.sessionID) { state = "uncertain"; error = error ?? "Native completion did not establish a child session identity"; }
      d.state = state; d.error = error;
      if (state === "failed" || state === "uncertain") {
        const actor = w.actors[d.actor]!;
        if (actor.assignment && !["accepted", "stale"].includes(w.assignments[actor.assignment]!.state)) { w.assignments[actor.assignment]!.state = "blocked"; w.assignments[actor.assignment]!.changedAtSequence = w.sequence + 1; }
        if (state === "failed") for (const r of Object.values(w.reviews)) if (r.perspective === actor.id && r.revision === revision(w) && r.state === "pending" && r.notifiedAt === undefined) { r.state = "unavailable"; r.missingReason = `notification-failed: ${error ?? "native admission failed"}`; }
        this.send(w, "engine", d.parent, "dispatch-failure", `${d.id}: ${state}. ${error ?? "Inspect native state before retrying"}`, `${d.id}:${state}`);
      }
      return w;
    });
  }
}
