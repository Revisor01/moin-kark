import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refreshIntervalMs, startRefreshLoop } from "../src/schedule.js";

const MIN = 60_000;
const winter = (time: string) => new Date(`2026-12-16T${time}+01:00`);
const sommer = (time: string) => new Date(`2026-07-15T${time}+02:00`);

describe("refreshIntervalMs", () => {
  it.each([
    ["07:00:00", 20],
    ["12:00:00", 20],
    ["20:59:00", 20],
    ["21:00:00", 60],
    ["23:30:00", 60],
    ["00:00:00", 60],
    ["05:59:00", 60],
    ["06:00:00", 60],
    ["06:10:00", 50],
    ["06:59:00", 1],
  ])("rechnet um %s Uhr Berliner Zeit mit %i Minuten", (zeit, minuten) => {
    expect(refreshIntervalMs(winter(zeit)) / MIN).toBe(minuten);
    expect(refreshIntervalMs(sommer(zeit)) / MIN).toBe(minuten);
  });
});

describe("startRefreshLoop", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("ruft an einem ganzen Tag 52-mal ab", async () => {
    vi.setSystemTime(winter("07:00:00"));
    const run = vi.fn(async () => true);
    const stop = startRefreshLoop(run);
    await vi.advanceTimersByTimeAsync(24 * 60 * MIN - 1);
    stop();
    expect(run).toHaveBeenCalledTimes(14 * 3 + 10);
  });

  it("versucht es nach einem Ausfall einmal nach 5 Minuten, danach im Takt", async () => {
    vi.setSystemTime(winter("22:00:00"));
    const run = vi.fn(async () => false);
    const stop = startRefreshLoop(run);
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(59 * MIN);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(MIN);
    expect(run).toHaveBeenCalledTimes(3);
    stop();
  });

  it("hört nach dem Stoppen auf", async () => {
    vi.setSystemTime(winter("12:00:00"));
    const run = vi.fn(async () => true);
    const stop = startRefreshLoop(run);
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(120 * MIN);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
