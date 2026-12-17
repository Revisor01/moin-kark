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

import { abendJetzt, abonnieren, istAbend, sonnenhoehe } from "../lib/abend";

describe("Sonnenstand über Dithmarschen", () => {
  it("trifft Sonnenauf- und -untergang in Heide auf unter 1° genau", () => {
    // Beim Auf- und Untergang steht die Sonnenmitte wegen der Lichtbrechung bei -0,83°.
    for (const t of ["2026-12-21T08:38+01:00", "2026-12-21T15:58+01:00", "2026-06-21T04:50+02:00", "2026-06-21T22:03+02:00"])
      expect(Math.abs(sonnenhoehe(new Date(t)) + 0.83), t).toBeLessThan(1);
  });

  it("steht zur Sommersonnenwende mittags bei 90° - Breite + 23,4°", () => {
    expect(sonnenhoehe(new Date("2026-06-21T11:25Z"))).toBeCloseTo(59.2, 0);
  });

  it.each([
    ["2026-12-24T15:30+01:00", false],
    ["2026-12-24T17:00+01:00", true],
    ["2026-12-24T07:30+01:00", true],
    ["2026-12-24T09:00+01:00", false],
    ["2026-06-21T22:00+02:00", false],
    ["2026-06-21T23:15+02:00", true],
    ["2026-06-21T05:30+02:00", false],
  ])("%s: Abend %s", (t, erwartet) => {
    expect(istAbend(new Date(t))).toBe(erwartet);
  });
});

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
