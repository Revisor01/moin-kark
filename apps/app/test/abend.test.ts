import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const appState = vi.hoisted(() => ({ melden: (_: string) => {}, entfernt: 0 }));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_: string, h: (s: string) => void) => {
      appState.melden = h;
      return { remove: () => void appState.entfernt++ };
    },
  },
}));

import { abendJetzt, abonnieren } from "../lib/abend";

describe("Umschalten in der laufenden App", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    appState.entfernt = 0;
  });
  afterEach(() => vi.useRealTimers());

  it("schaltet beim Dunkelwerden einmal um und räumt den Takt wieder ab", () => {
    vi.setSystemTime(new Date("2026-12-24T15:50+01:00"));
    const h = vi.fn();
    const weg = abonnieren(h);
    h.mockClear();
    expect(abendJetzt()).toBe(false);
    vi.advanceTimersByTime(70 * 60_000);
    expect(abendJetzt()).toBe(true);
    expect(h).toHaveBeenCalledTimes(1);
    weg();
    expect(vi.getTimerCount()).toBe(0);
    expect(appState.entfernt).toBe(1);
  });

  it("prüft beim Zurückkehren in die App sofort", () => {
    vi.setSystemTime(new Date("2026-12-24T12:00+01:00"));
    const weg = abonnieren(() => {});
    expect(abendJetzt()).toBe(false);
    vi.setSystemTime(new Date("2026-12-24T18:00+01:00"));
    appState.melden("active");
    expect(abendJetzt()).toBe(true);
    weg();
  });
});
