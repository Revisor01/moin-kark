import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { keepNextHighlights } from "../src/tipps.js";

const NOW = new Date("2026-12-17T10:00:00Z");

function termin(id: number, start: string, over: Partial<EventFeature["properties"]> = {}): EventFeature {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [9, 54] },
    properties: {
      id,
      title: `Termin ${id}`,
      startUtc: `${start}:00.000Z`,
      endUtc: `${start}:30.000Z`,
      parish: "Meldorf",
      orgName: "Org",
      highlight: true,
      ...over,
    },
  } as EventFeature;
}
const tipps = (fs: EventFeature[]) => keepNextHighlights(fs, NOW).filter((f) => f.properties.highlight).map((f) => f.properties.id);

describe("keepNextHighlights", () => {
  it("lässt je Gemeinde nur den nächsten Tipp stehen, unabhängig von der Reihenfolge", () => {
    expect(tipps([termin(2, "2026-12-20T16:00"), termin(1, "2026-12-20T14:30"), termin(3, "2027-01-02T17:00", { parish: "Büsum" })])).toEqual([1, 3]);
  });
  it("behält den Termin selbst und lässt das Feld weg", () => {
    const out = keepNextHighlights([termin(1, "2026-12-20T14:30"), termin(2, "2026-12-20T16:00")], NOW);
    expect(out).toHaveLength(2);
    expect(JSON.parse(JSON.stringify(out[1].properties))).not.toHaveProperty("highlight");
  });
  it("rückt nach, sobald der Tipp vorbei ist", () => {
    expect(tipps([termin(1, "2026-12-17T08:00"), termin(2, "2026-12-20T16:00")])).toEqual([2]);
  });
  it("hält einen laufenden Tipp", () => {
    expect(tipps([termin(1, "2026-12-17T09:00", { endUtc: "2026-12-17T11:00:00.000Z" }), termin(2, "2026-12-20T16:00")])).toEqual([1]);
  });
  it("zählt einen gemeinsamen Termin für alle beteiligten Gemeinden", () => {
    const beide = { parishes: ["Meldorf", "Büsum"] };
    expect(tipps([termin(1, "2026-12-18T10:00", beide), termin(2, "2026-12-19T10:00"), termin(3, "2026-12-20T10:00", { parish: "Büsum" })])).toEqual([1]);
    expect(tipps([termin(1, "2026-12-18T10:00"), termin(2, "2026-12-19T10:00", beide)])).toEqual([1, 2]);
  });
  it("nimmt ohne Gemeinde die Organisation", () => {
    expect(tipps([termin(1, "2026-12-18T10:00", { parish: undefined }), termin(2, "2026-12-19T10:00", { parish: undefined })])).toEqual([1]);
  });
});
