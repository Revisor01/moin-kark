import { describe, expect, it } from "vitest";
import { istAbend, sonnenhoehe } from "../src/abend";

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
