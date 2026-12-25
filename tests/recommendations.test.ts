import { afterEach, describe, expect, it, vi } from "vitest";
import { currentWeather, weatherKind } from "../server/src/recommendations.js";
import { mealPeriod } from "../server/src/commerce.js";

afterEach(() => vi.restoreAllMocks());

describe("local meal periods and current weather", () => {
  it.each([
    ["01:30", "breakfast"], ["06:30", "lunch"], ["11:30", "snack"], ["14:30", "dinner"], ["17:30", "late_night"]
  ])("uses Asia/Kolkata at %s UTC", (time, period) => {
    expect(mealPeriod(new Date("2026-12-25T" + time + ":00Z"))).toBe(period);
  });
  it.each([[31, 61, 0, "rain"], [33, 0, 0, "hot"], [18, 3, 0, "cool"], [25, 0, 0, "temperate"]] as const)(
    "classifies the measured condition at %s°C and code %s", (temperature, code, precipitation, kind) => {
      expect(weatherKind(temperature, code, precipitation)).toBe(kind);
    });
  it("shares a cached validated reading and never requests an unsupported city", async () => {
    const time = Math.floor(Date.now() / 1000);
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      current: { time, temperature_2m: 32, precipitation: 0, weather_code: 0 }
    }));
    expect(await currentWeather("Unsupported city")).toBeNull();
    const results = await Promise.all([currentWeather("Bengaluru"), currentWeather("Bengaluru")]);
    expect(results[0]).toMatchObject({ temperature_c: 32, kind: "hot" });
    expect(results[0]).toEqual(results[1]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("falls back on timeout, stale data and invalid payloads", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"))
      .mockResolvedValueOnce(Response.json({ current: { time: 1, temperature_2m: 20, precipitation: 0, weather_code: 2 } }))
      .mockResolvedValueOnce(Response.json({ current: { time: "unknown" } }));
    expect(await currentWeather("Pune")).toBeNull();
    expect(await currentWeather("Chennai")).toBeNull();
    expect(await currentWeather("Mumbai")).toBeNull();
  });
});
