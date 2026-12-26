import { expect, test } from "@playwright/test";

test("dictates English, Hindi and Hinglish into an editable draft without a header selector", async ({ page }) => {
  const phrases = ["Two dosas, no peanuts.", "मुझे दो डोसे चाहिए।", "Do dosa chahiye, peanuts mat dalna."];
  const responses = [...phrases];
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => ({ getTracks: () => [] }) } });
    class Recorder {
      static isTypeSupported(type: string) { return type.startsWith("audio/webm"); }
      mimeType = "audio/webm;codecs=opus";
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["test recording"]) });
        this.onstop?.();
      }
    }
    Object.defineProperty(window, "MediaRecorder", { value: Recorder });
  });
  await page.route("**/api/integration", route => route.fulfill({ json: { model_configured: true, multilingual_dictation: true } }));
  await page.route("**/api/dictation", route => {
    expect(route.request().headers()["content-type"]).toBe("audio/webm");
    expect(route.request().postDataBuffer()?.toString()).toBe("test recording");
    return route.fulfill({ json: { transcript: responses.shift() } });
  });
  expect((await page.request.post("/api/auth/register", { data: {
    name: "Dictation test", email: "voice-" + crypto.randomUUID() + "@example.test", password: "isolated browser password"
  } })).status()).toBe(201);
  expect((await page.request.patch("/api/profile", { data: {
    city: "Bengaluru", address: "Isolated test address", diet: "veg", budget: 500
  } })).status()).toBe(200);
  await page.goto("/genie");
  const microphone = page.getByRole("button", { name: "Dictate request" });
  const message = page.getByRole("textbox", { name: "Message Genie" });
  await expect(page.getByRole("combobox", { name: "Voice language" })).toHaveCount(0);
  await expect(microphone).toHaveAttribute("title", /English, Hindi, or Hinglish/);
  for (const phrase of phrases) {
    await microphone.click();
    await page.getByRole("button", { name: "Stop recording" }).click();
    await expect(message).toHaveValue(phrase);
    await message.fill(phrase + " ");
    await message.fill("");
  }
  expect((await (await page.request.get("/api/chats")).json()).chats).toEqual([]);
});
