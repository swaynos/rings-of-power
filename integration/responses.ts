export interface ToolCall {
  name: string;
  arguments: unknown;
}

export interface TurnOutput {
  calls?: readonly ToolCall[];
  text?: string;
  model?: string;
}

export function normalizeToolCall(call: ToolCall): ToolCall {
  if (!call.name.startsWith("rings_") || ["rings_control", "rings_decision_ask", "rings_handoff"].includes(call.name)) return call;
  return {
    name: "execute",
    arguments: {
      code: `return await tools.rings.${call.name.slice(6)}(${JSON.stringify(call.arguments)});`,
    },
  };
}

function buildStreamEvents(
  index: number,
  items: ReadonlyArray<Record<string, unknown>>,
  model = "fixture",
): Response {
  const response = {
    id: `resp_${index}`,
    object: "response",
    created_at: 1,
    model,
    status: "completed",
    output: items,
    error: null,
    incomplete_details: null,
    usage: {
      input_tokens: 100,
      output_tokens: 20,
      total_tokens: 120,
      input_tokens_details: { cached_tokens: 10 },
      output_tokens_details: { reasoning_tokens: 5 },
    },
  };

  const events: Array<Record<string, unknown>> = [
    { type: "response.created", response: { ...response, status: "in_progress", output: [] } },
  ];

  for (const [output_index, item] of items.entries()) {
    if (item.type === "function_call") {
      events.push(
        { type: "response.output_item.added", output_index, item: { ...item, arguments: "" } },
        { type: "response.function_call_arguments.delta", item_id: item.id, output_index, delta: item.arguments },
        { type: "response.function_call_arguments.done", item_id: item.id, output_index, arguments: item.arguments },
        { type: "response.output_item.done", output_index, item },
      );
    } else {
      const content = Array.isArray(item.content) ? (item.content as Array<{ text?: string }>) : [];
      const text = content[0]?.text ?? "";
      events.push(
        { type: "response.output_item.added", output_index, item: { ...item, content: [] } },
        {
          type: "response.content_part.added",
          item_id: item.id,
          output_index,
          content_index: 0,
          part: { type: "output_text", text: "", annotations: [] },
        },
        { type: "response.output_text.delta", item_id: item.id, output_index, content_index: 0, delta: text },
        { type: "response.output_text.done", item_id: item.id, output_index, content_index: 0, text },
        { type: "response.output_item.done", output_index, item },
      );
    }
  }

  events.push({ type: "response.completed", response });

  return new Response(
    events
      .map((event, sequence_number) => `event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`)
      .join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}

export function fixtureTurnResponse(index: number, output: TurnOutput = {}): Response {
  const items: Array<Record<string, unknown>> = [];
  const calls = output.calls ?? [];
  if (output.text !== undefined || calls.length === 0) {
    const text = output.text ?? "Complete.";
    items.push({
      id: `msg_${index}_${items.length}`,
      type: "message",
      role: "assistant",
      status: "completed",
      content: [{ type: "output_text", text, annotations: [] }],
    });
  }
  for (const rawCall of calls) {
    const call = normalizeToolCall(rawCall);
    const slot = items.length;
    items.push({
      id: `fc_${index}_${slot}`,
      type: "function_call",
      call_id: `call_${index}_${slot}`,
      name: call.name,
      arguments: JSON.stringify(call.arguments),
      status: "completed",
    });
  }
  return buildStreamEvents(index, items, output.model);
}

export function fixtureResponse(index: number, item: Record<string, unknown>, _tool: boolean): Response {
  return buildStreamEvents(index, [item]);
}
