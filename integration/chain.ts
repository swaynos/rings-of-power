import assert from "node:assert/strict";
import { Deferred, Effect } from "effect";
import { fixtureTurnResponse, type ToolCall } from "./responses.js";

export interface ToolOutputEntry {
  call_id: string;
  output: string;
}

export interface ParsedTurn {
  model: string;
  system: string;
  input: readonly Record<string, unknown>[];
  tools: readonly string[];
  userMessages: readonly string[];
  firstUserText: string;
  lastUserText: string;
  toolOutputs: readonly ToolOutputEntry[];
  lastToolOutputs: readonly ToolOutputEntry[];
  raw: unknown;
  request: Request;
}

export interface Step {
  expect?: (turn: ParsedTurn) => void;
  calls?: readonly ToolCall[] | ((turn: ParsedTurn) => readonly ToolCall[]);
  text?: string;
  onStart?: (turn: ParsedTurn) => void;
  holdUntil?: Deferred.Deferred<void> | Promise<void>;
  abortOnSignal?: boolean;
}

export interface MatchedActorScript {
  role: string;
  match: string | RegExp | ((turn: ParsedTurn) => boolean);
  steps: readonly Step[];
}

export type ActorScript = readonly Step[] | MatchedActorScript;

function extractMessageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return part.text;
      return "";
    })
    .filter(Boolean)
    .join("\n");
}

function formatToolOutput(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        if (item && typeof item === "object" && "text" in item && typeof item.text === "string") return item.text;
        return JSON.stringify(item);
      })
      .join("\n");
  }
  return JSON.stringify(raw ?? "");
}

function toToolOutputEntry(item: Record<string, unknown>): ToolOutputEntry {
  return {
    call_id: typeof item.call_id === "string" ? item.call_id : "",
    output: formatToolOutput(item.output),
  };
}

function isToolOutputItem(item: Record<string, unknown>): boolean {
  return item.type === "function_call_output" || item.type === "custom_tool_call_output";
}

export function parseTurn(body: unknown, request: Request): ParsedTurn {
  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const model = typeof record.model === "string" ? record.model : "";
  const input = Array.isArray(record.input)
    ? (record.input.filter((item): item is Record<string, unknown> => !!item && typeof item === "object"))
    : [];
  const tools = Array.isArray(record.tools)
    ? record.tools
        .map((tool) => (tool && typeof tool === "object" && "name" in tool && typeof tool.name === "string" ? tool.name : ""))
        .filter(Boolean)
    : [];

  const systemParts: string[] = [];
  if (typeof record.instructions === "string" && record.instructions.length > 0) {
    systemParts.push(record.instructions);
  }
  const userMessages: string[] = [];
  const toolOutputs: ToolOutputEntry[] = [];

  for (const item of input) {
    if (item.type === "message" && (item.role === "system" || item.role === "developer")) {
      const text = extractMessageText(item.content);
      if (text) systemParts.push(text);
    } else if (item.type === "message" && item.role === "user") {
      userMessages.push(extractMessageText(item.content));
    } else if (isToolOutputItem(item)) {
      toolOutputs.push(toToolOutputEntry(item));
    }
  }

  const lastToolOutputs: ToolOutputEntry[] = [];
  for (let i = input.length - 1; i >= 0; i--) {
    const item = input[i]!;
    if (!isToolOutputItem(item)) break;
    lastToolOutputs.unshift(toToolOutputEntry(item));
  }

  return {
    model,
    system: systemParts.join("\n"),
    input,
    tools,
    userMessages,
    firstUserText: userMessages[0] ?? "",
    lastUserText: userMessages.at(-1) ?? "",
    toolOutputs,
    lastToolOutputs,
    raw: body,
    request,
  };
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

function matchesActor(match: MatchedActorScript["match"], turn: ParsedTurn): boolean {
  if (typeof match === "string") return turn.firstUserText.includes(match);
  if (match instanceof RegExp) return match.test(turn.firstUserText);
  return match(turn);
}

function waitForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) {
      reject(new Error("Stopped"));
      return;
    }
    signal.addEventListener("abort", () => reject(new Error("Stopped")), { once: true });
  });
}

async function waitWithAbort(gate: Deferred.Deferred<void> | Promise<void>, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new Error("Stopped");
  const gatePromise = "then" in gate ? gate : Effect.runPromise(Deferred.await(gate));
  let onAbort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => reject(new Error("Stopped"));
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    await Promise.race([gatePromise, abortPromise]);
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

interface ActorState {
  name: string;
  role: string;
  match?: MatchedActorScript["match"];
  steps: readonly Step[];
  cursor: number;
}

export function chain(scripts: Record<string, ActorScript>) {
  const actors: ActorState[] = Object.entries(scripts).map(([name, value]) =>
    Array.isArray(value)
      ? { name, role: name, steps: value, cursor: 0 }
      : { name, role: (value as MatchedActorScript).role, match: (value as MatchedActorScript).match, steps: (value as MatchedActorScript).steps, cursor: 0 },
  );

  let responseIndex = 0;
  const errors: Error[] = [];
  const history: Array<{ actor: string; stepIndex: number; turn: ParsedTurn }> = [];

  const recordError = (err: unknown): Error => {
    const error = toError(err);
    errors.push(error);
    return error;
  };

  const resolveActor = (turn: ParsedTurn): ActorState => {
    const matched = actors.filter(
      (actor) => actor.match !== undefined && actor.role === turn.model && matchesActor(actor.match, turn),
    );
    if (matched.length === 1) return matched[0]!;
    if (matched.length > 1) {
      throw recordError(`Ambiguous actor match for model "${turn.model}": ${matched.map((a) => a.name).join(", ")}`);
    }
    const fallback = actors.find((actor) => actor.match === undefined && actor.role === turn.model);
    if (fallback) return fallback;
    throw recordError(
      `Unexpected LLM request for model "${turn.model}" (firstUser=${JSON.stringify(turn.firstUserText.slice(0, 120))})`,
    );
  };

  const fetch = async (body: unknown, request: Request): Promise<Response> => {
    const turn = parseTurn(body, request);
    const actor = resolveActor(turn);
    const stepIndex = actor.cursor++;
    const step = actor.steps[stepIndex];
    if (!step) {
      throw recordError(
        `Unexpected extra turn #${stepIndex + 1} for actor "${actor.name}" (lastUser=${JSON.stringify(
          turn.lastUserText.slice(0, 120),
        )}, lastToolOutputs=${JSON.stringify(turn.lastToolOutputs.map((o) => o.output.slice(0, 80)))})`,
      );
    }

    history.push({ actor: actor.name, stepIndex, turn });

    if (step.onStart) {
      try {
        step.onStart(turn);
      } catch (err) {
        throw recordError(err);
      }
    }

    if (step.expect) {
      try {
        step.expect(turn);
      } catch (err) {
        const base = toError(err);
        const annotated = new Error(`[${actor.name} turn #${stepIndex + 1}] ${base.message}`, { cause: base });
        throw recordError(annotated);
      }
    }

    if (step.abortOnSignal) {
      return await waitForAbort(request.signal);
    }
    if (step.holdUntil) {
      await waitWithAbort(step.holdUntil, request.signal);
    }

    let resolvedCalls: readonly ToolCall[] | undefined;
    if (typeof step.calls === "function") {
      try {
        resolvedCalls = step.calls(turn);
      } catch (err) {
        const base = toError(err);
        const annotated = new Error(`[${actor.name} turn #${stepIndex + 1}] ${base.message}`, { cause: base });
        throw recordError(annotated);
      }
    } else {
      resolvedCalls = step.calls;
    }

    return fixtureTurnResponse(++responseIndex, {
      calls: resolvedCalls,
      text: step.text,
      model: turn.model,
    });
  };

  const remaining = () =>
    actors
      .filter((actor) => actor.cursor < actor.steps.length)
      .map((actor) => ({ actor: actor.name, remaining: actor.steps.length - actor.cursor }));

  const assertComplete = () => {
    if (errors.length > 0) throw errors[0]!;
    const rem = remaining();
    if (rem.length > 0) {
      assert.fail(`Unconsumed scripted turns: ${rem.map((r) => `${r.actor} (${r.remaining} left)`).join(", ")}`);
    }
  };

  return { fetch, history, errors, remaining, assertComplete };
}
