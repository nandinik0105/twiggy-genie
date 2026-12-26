import { z } from "zod";
import { config } from "./config.js";
import { AppError } from "./errors.js";
import { geminiTranscript, geminiTurn, type GeminiPart } from "./gemini.js";

const providers = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions"
};
export function modelStatus() {
  if (!config.LLM_API_KEY || !config.LLM_MODEL) return "missing";
  if (config.LLM_PROVIDER === "gemini" && !/^[A-Za-z0-9._-]{30,200}$/.test(config.LLM_API_KEY)) return "invalid_key";
  return "ready";
}
export const modelConfigured = () => modelStatus() === "ready";
export const multilingualDictationConfigured = () => modelConfigured() && config.LLM_PROVIDER === "gemini" &&
  /^gemini-3\.(?:1|5)-flash-lite$/.test(config.LLM_MODEL ?? "");
export async function transcribeDictation(audio: Buffer, mimeType: string, signal: AbortSignal) {
  if (!multilingualDictationConfigured()) throw new AppError("DICTATION_UNAVAILABLE", "Multilingual dictation is unavailable.", 503);
  return geminiTranscript(config.LLM_API_KEY!, config.LLM_MODEL!, mimeType, audio, signal);
}
const googleToolMetadata = z.object({ google: z.object({ thought_signature: z.string().max(100000) }) });
export type FunctionCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  extra_content?: z.output<typeof googleToolMetadata>;
};
export type ModelTool = { type: "function"; function: { name: string; description?: string; parameters: object } };
export type ModelMessage = {
  role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: FunctionCall[]; tool_call_id?: string
  geminiParts?: GeminiPart[];
};
const deltaSchema = z.object({
  choices: z.array(z.object({ delta: z.object({ content: z.string().nullish(), tool_calls: z.array(z.object({
    index: z.number().int().min(0).max(24), id: z.string().optional(),
    extra_content: z.unknown().optional(),
    function: z.object({ name: z.string().optional(), arguments: z.string().optional() }).optional()
  })).optional() }).optional() })).optional(),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).nullish(),
  error: z.unknown().optional()
});
export async function modelTurn(messages: ModelMessage[], tools: ModelTool[], signal: AbortSignal, text: (value: string) => void, onRequest?: () => void) {
  if (modelStatus() === "invalid_key") throw new AppError("MODEL_KEY_FORMAT", "The Gemini key has an invalid format. Save the raw API key again.", 503);
  if (!modelConfigured()) throw new AppError("MODEL_UNCONFIGURED", "Genie requires a configured model provider. You can still browse and order from the catalogue.", 503);
  if (config.LLM_PROVIDER === "gemini" &&
      /^(?:gemini-helium|gemini-3\.(?:1|5)-flash-lite)$/.test(config.LLM_MODEL ?? "")) {
    return geminiTurn(config.LLM_API_KEY!, config.LLM_MODEL!, messages, tools, signal, text, onRequest);
  }
  onRequest?.();
  const response = await fetch(providers[config.LLM_PROVIDER], {
    method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.LLM_API_KEY}` },
    body: JSON.stringify({ model: config.LLM_MODEL, messages, tools: tools.length ? tools : undefined,
      stream: true, stream_options: { include_usage: true } })
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    if (response.status === 401 || response.status === 403) {
      throw new AppError("MODEL_AUTH_FAILED", "The model provider rejected the configured credentials or permissions.", 503);
    }
    if (response.status === 404) throw new AppError("MODEL_NOT_FOUND", "The configured model is unavailable for this project.", 503);
    if (response.status === 429) throw new AppError("MODEL_RATE_LIMIT", "The model provider rate limit or quota was reached.", 503);
    if (response.status === 400) throw new AppError("MODEL_REQUEST_REJECTED", "The model provider rejected the request.", 502);
    throw new AppError("MODEL_UNAVAILABLE", "The configured model could not respond.", 503);
  }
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
          const metadata = googleToolMetadata.safeParse(part.extra_content);
          if (metadata.success) call.extra_content = metadata.data;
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
  })), usage, geminiParts: undefined };
}
