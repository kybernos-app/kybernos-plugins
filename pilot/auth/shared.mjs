// TEST-ONLY synthetic model helpers for the disposable Business auth fixture.
// Nothing here is real inference: the fixture configures the scripted harness
// engine with these fixed OpenAI-style SSE answers and labels its loopback
// route with the X-Pilot-Engine: fixture header. Never use outside tests.

export const SYNTHETIC_MODEL = "business-cloud-test"
export const REPORT_TOOL = "business_projects_report"
export const REPORT_TOOL_CALL_ID = "call_synthetic"
export const REPORT_TOOL_RESULT = "Private project report prepared."
export const FINAL_TEXT = "Rapport prêt."
export const PILOT_ENGINE_HEADER = "X-Pilot-Engine"
export const PILOT_ENGINE_VALUE = "fixture"

/** The fixture's loopback route accepts only this bounded synthetic request shape. */
export function isSyntheticChatRequest(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return false
  if (body.model !== SYNTHETIC_MODEL) return false
  if (body.stream !== true && body.stream !== false) return false
  if (!Array.isArray(body.messages) || body.messages.length === 0) return false
  if (!Array.isArray(body.tools) || body.tools.length !== 1) return false
  const tool = body.tools[0]
  if (typeof tool !== "object" || tool === null || Array.isArray(tool)) return false
  if (tool.type !== "function") return false
  const fn = tool.function
  if (typeof fn !== "object" || fn === null || Array.isArray(fn)) return false
  if (fn.name !== REPORT_TOOL) return false
  // No forced tool selection: omitted, or automatic choice only.
  if (body.tool_choice !== undefined && body.tool_choice !== "auto") return false
  // Legacy forced-selection fields are never accepted either.
  if (body.function_call !== undefined || body.functions !== undefined) return false
  return true
}

const encoder = new TextEncoder()

function sseResponse(chunks) {
  const body = new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`))
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"))
      controller.close()
    },
  })
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream; charset=utf-8" },
  })
}

function toolCallChunks() {
  return [
    {
      id: "chatcmpl-synthetic-tool",
      object: "chat.completion.chunk",
      created: 1,
      model: SYNTHETIC_MODEL,
      choices: [
        {
          index: 0,
          delta: {
            role: "assistant",
            tool_calls: [
              {
                index: 0,
                id: REPORT_TOOL_CALL_ID,
                type: "function",
                function: { name: REPORT_TOOL, arguments: "{}" },
              },
            ],
          },
          finish_reason: null,
        },
      ],
    },
    {
      id: "chatcmpl-synthetic-tool",
      object: "chat.completion.chunk",
      created: 1,
      model: SYNTHETIC_MODEL,
      choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
    },
    {
      id: "chatcmpl-synthetic-tool",
      object: "chat.completion.chunk",
      created: 1,
      model: SYNTHETIC_MODEL,
      choices: [],
      usage: { prompt_tokens: 64, completion_tokens: 12, total_tokens: 76 },
    },
  ]
}

function finalTextChunks() {
  return [
    {
      id: "chatcmpl-synthetic-text",
      object: "chat.completion.chunk",
      created: 1,
      model: SYNTHETIC_MODEL,
      choices: [
        {
          index: 0,
          delta: { role: "assistant", content: FINAL_TEXT },
          finish_reason: null,
        },
      ],
    },
    {
      id: "chatcmpl-synthetic-text",
      object: "chat.completion.chunk",
      created: 1,
      model: SYNTHETIC_MODEL,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
    {
      id: "chatcmpl-synthetic-text",
      object: "chat.completion.chunk",
      created: 1,
      model: SYNTHETIC_MODEL,
      choices: [],
      usage: { prompt_tokens: 96, completion_tokens: 4, total_tokens: 100 },
    },
  ]
}

function hasSyntheticToolCall(messages) {
  return messages.some(
    (message) =>
      message?.role === "assistant" &&
      Array.isArray(message?.tool_calls) &&
      message.tool_calls.some(
        (call) =>
          call?.id === REPORT_TOOL_CALL_ID &&
          call?.type === "function" &&
          call?.function?.name === REPORT_TOOL,
      ),
  )
}

function hasMatchingToolResult(messages) {
  return messages.some(
    (message) =>
      message?.role === "tool" &&
      message?.tool_call_id === REPORT_TOOL_CALL_ID &&
      typeof message?.content === "string" &&
      message.content === REPORT_TOOL_RESULT,
  )
}

/**
 * The only simulated piece: the harness engine's answer. The first turn emits
 * a native no-argument function tool call; the reply emits the plain final
 * text only after the exact matching synthetic tool result is in the history.
 */
export function syntheticEngineResponse(call) {
  const messages = Array.isArray(call?.params?.messages) ? call.params.messages : []
  if (!hasSyntheticToolCall(messages)) return sseResponse(toolCallChunks())
  if (hasMatchingToolResult(messages)) return sseResponse(finalTextChunks())
  return Response.json(
    {
      error: {
        message: "Synthetic fixture: the matching tool result is missing or does not match.",
        type: "invalid_request_error",
        param: null,
        code: "synthetic_unmatched_tool_result",
      },
    },
    { status: 400 },
  )
}
