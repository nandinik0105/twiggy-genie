import { z } from "zod";
import { config } from "./config.js";
import { AppError } from "./errors.js";

const providers = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions"
};
export const modelConfigured = () => Boolean(config.LLM_API_KEY && config.LLM_MODEL);
export type FunctionCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ModelTool = { type: "function"; function: { name: string; description?: string; parameters: object } };
export type ModelMessage = {
  role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: FunctionCall[]; tool_call_id?: string
};
const deltaSchema = z.object({
  choices: z.array(z.object({ delta: z.object({ content: z.string().nullish(), tool_calls: z.array(z.object({
    index: z.number().int().min(0).max(24), id: z.string().optional(),
    function: z.object({ name: z.string().optional(), arguments: z.string().optional() }).optional()
  })).optional() }).optional() })).optional(),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
  error: z.unknown().optional()
});
export async function modelTurn(messages: ModelMessage[], tools: ModelTool[], signal: AbortSignal, text: (value: string) => void) {
  if (!modelConfigured()) throw new AppError("MODEL_UNCONFIGURED", "Genie requires a configured model provider. You can still browse and order from the catalogue.", 503);
  const response = await fetch(providers[config.LLM_PROVIDER], {
    method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.LLM_API_KEY}` },
    body: JSON.stringify({ model: config.LLM_MODEL, messages, tools: tools.length ? tools : undefined,
      stream: true, stream_options: config.LLM_PROVIDER === "gemini" ? undefined : { include_usage: true } })
  });
  if (!response.ok || !response.body) throw new AppError(response.status === 429 ? "MODEL_RATE_LIMIT" : "MODEL_UNAVAILABLE",
    response.status === 429 ? "The model is busy. Try again shortly." : "The configured model could not respond.", 503);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const calls = new Map<number, FunctionCall>();
  let pending = "";
  let content = "";
  let usage: { prompt_tokens: number; completion_tokens: number } | undefined;
  let complete = false;
  try {
    while (!complete) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      if (pending.length > 500000) throw new AppError("MODEL_RESPONSE_LIMIT", "The model response exceeded its limit.", 502);
      const lines = pending.split(/\r?\n/);
      pending = done ? "" : lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") { complete = true; break; }
        if (!data) continue;
        const event = deltaSchema.parse(JSON.parse(data));
        if (event.error) throw new AppError("MODEL_STREAM_FAILED", "The model stopped before completing its response.", 502);
        if (event.usage) usage = event.usage;
        const delta = event.choices?.[0]?.delta;
        if (delta?.content) {
          content += delta.content;
          if (content.length > 18000) throw new AppError("MODEL_RESPONSE_LIMIT", "The model response exceeded its limit.", 502);
          text(delta.content);
        }
        for (const part of delta?.tool_calls ?? []) {
          const call = calls.get(part.index) ?? { id: "", type: "function" as const, function: { name: "", arguments: "" } };
          if (part.id) call.id = part.id;
          call.function.name += part.function?.name ?? "";
          call.function.arguments += part.function?.arguments ?? "";
          if (call.function.arguments.length > 12000) throw new AppError("MODEL_RESPONSE_LIMIT", "Tool arguments exceeded their limit.", 502);
          calls.set(part.index, call);
        }
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return { content, calls: [...calls.entries()].sort(([a], [b]) => a - b).map(([index, call]) => ({
    ...call, id: call.id || `twiggy_call_${index}`
  })), usage };
}
