import { expect, it, vi } from "vitest";
import { config } from "../server/src/config.js";
import { modelStatus, modelTurn } from "../server/src/llm.js";
import { geminiTurn } from "../server/src/gemini.js";

it("reports a malformed Gemini credential before trying to send an Authorization header", async () => {
  const previous = { provider: config.LLM_PROVIDER, key: config.LLM_API_KEY, model: config.LLM_MODEL };
  const fetch = vi.spyOn(globalThis, "fetch");
  config.LLM_PROVIDER = "gemini";
  config.LLM_API_KEY = "\u0016";
  config.LLM_MODEL = "gemini-3.8-flash";
  try {
    expect(modelStatus()).toBe("invalid_key");
    await expect(modelTurn([], [], new AbortController().signal, () => {})).rejects.toMatchObject({ code: "MODEL_KEY_FORMAT" });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
    config.LLM_PROVIDER = previous.provider;
    config.LLM_API_KEY = previous.key;
    config.LLM_MODEL = previous.model;
  }
});

it("replays the native Gemini tool call with its original ID and signature", async () => {
  const originalPart = {
    functionCall: { id: "google-call-id", name: "view_cart", args: {} },
    thoughtSignature: "mock-signature-from-provider"
  };
  const event = (payload: object) => new Response(`data: ${JSON.stringify(payload)}\n\n`);
  const provider = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(event({ candidates: [{ content: { parts: [originalPart] }, finishReason: "STOP" }] }))
    .mockResolvedValueOnce(event({
      candidates: [{ content: { parts: [{ text: "Your cart is empty." }] }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 28, totalTokenCount: 40 }
    }));
  const signal = new AbortController().signal;
  const messages = [{ role: "user" as const, content: "Check my cart" }];
  const tools = [{ type: "function" as const, function: { name: "view_cart", parameters: { type: "object" } } }];
  try {
    const first = await geminiTurn("mock-key", "gemini-helium", messages, tools, signal, () => {});
    let streamed = "";
    const second = await geminiTurn("mock-key", "gemini-helium", [
      ...messages,
      { role: "assistant", content: null, tool_calls: first.calls, geminiParts: first.geminiParts },
      { role: "tool", tool_call_id: first.calls[0].id, content: '{"items":[]}' }
    ], tools, signal, value => { streamed += value; });
    const body = JSON.parse(String(provider.mock.calls[1][1]?.body));
    expect(body.contents[1].parts).toEqual([originalPart]);
    expect(body.contents[2].parts).toEqual([{ functionResponse: {
      name: "view_cart", id: "google-call-id", response: { items: [] }
    } }]);
    expect(second.usage).toEqual({ prompt_tokens: 28, completion_tokens: 12 });
    expect(streamed).toBe("Your cart is empty.");
  } finally {
    provider.mockRestore();
  }
});
