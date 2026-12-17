import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { DEFAULT_FILTERS, applyFilters, areaFocus, boundsOf, isInDithmarschen, type Filters } from "../lib/filters";
import { feature } from "./helpers";

const NOW = new Date("2026-12-16T10:00:00.000Z");
const KARTE = { west: 7.7, south: 53.8, east: 9.6, north: 54.5 };

function termin(id: number, startUtc: string, kirchspiel: string, parish: string, lng: number, lat: number): EventFeature {
  const f = feature({ id, startUtc });
  return {
    ...f,
    geometry: { type: "Point", coordinates: [lng, lat] },
    properties: { ...f.properties, kirchspiel, parish },
  };
}

const buesum = termin(1, "2026-12-17T10:00:00.000Z", "West", "Büsum", 8.86, 54.13);
const wesselburen = termin(2, "2026-12-18T10:00:00.000Z", "West", "Wesselburen", 8.92, 54.21);
const neuenkirchen = termin(3, "2027-01-20T10:00:00.000Z", "West", "Neuenkirchen", 8.99, 54.24);
const marne = termin(4, "2026-12-17T10:00:00.000Z", "Süd", "Marne", 9.01, 53.95);
const alle = [buesum, wesselburen, neuenkirchen, marne];
const mit = (over: Partial<Filters>): Filters => ({ ...DEFAULT_FILTERS, ...over });
const ids = (fs: EventFeature[]) => fs.map((f) => f.properties.id);

describe("Kartenausschnitt und Gebiet", () => {
  const nurMarne = { west: 8.95, south: 53.9, east: 9.1, north: 54.0 };

  it("folgt ohne Gebiet dem Ausschnitt", () => {
    expect(ids(applyFilters(alle, DEFAULT_FILTERS, { now: NOW, bounds: nurMarne }))).toEqual([4]);
  });

  it("zeigt ein gewähltes Kirchspiel oder eine Gemeinde unabhängig vom Ausschnitt", () => {
    expect(ids(applyFilters(alle, mit({ kirchspiel: "West" }), { now: NOW, bounds: nurMarne }))).toEqual([1, 2]);
    expect(ids(applyFilters(alle, mit({ parish: "Büsum" }), { now: NOW, bounds: nurMarne }))).toEqual([1]);
  });

  it("zeigt alle Tipps unabhängig vom Ausschnitt", () => {
    const tipp = { ...buesum, properties: { ...buesum.properties, highlight: true } };
    expect(ids(applyFilters([tipp, marne], mit({ highlightsOnly: true }), { now: NOW, bounds: nurMarne }))).toEqual([1]);
  });
});

describe("areaFocus", () => {
  it("zoomt mit Luft auf das ganze Kirchspiel, auch wenn diese Woche nicht überall etwas ist", () => {
    const b = areaFocus(alle, DEFAULT_FILTERS, mit({ kirchspiel: "West" }), KARTE, NOW);
    expect(b).toEqual({
      west: expect.closeTo(8.8275, 4),
      east: expect.closeTo(9.0225, 4),
      south: expect.closeTo(54.1025, 4),
      north: expect.closeTo(54.2675, 4),
    });
  });

  it("zoomt bei einer Gemeinde auf deren Ort", () => {
    const b = areaFocus(alle, mit({ kirchspiel: "West" }), mit({ kirchspiel: "West", parish: "Neuenkirchen" }), KARTE, NOW);
    expect(b).toEqual({
      west: expect.closeTo(8.93, 4),
      east: expect.closeTo(9.05, 4),
      south: expect.closeTo(54.18, 4),
      north: expect.closeTo(54.3, 4),
    });
  });

  it("geht bei „Alle“ und bei einem Gebiet ohne Termine auf die Übersicht", () => {
    expect(areaFocus(alle, mit({ kirchspiel: "West" }), DEFAULT_FILTERS, KARTE, NOW)).toBe("overview");
    expect(areaFocus(alle, DEFAULT_FILTERS, mit({ kirchspiel: "Eider" }), KARTE, NOW)).toBe("overview");
  });

  it("zeigt beim Einschalten der Tipps ganz Dithmarschen und bleibt sonst stehen", () => {
    const tipps = mit({ highlightsOnly: true });
    expect(areaFocus(alle, DEFAULT_FILTERS, tipps, KARTE, NOW)).toBe("overview");
    expect(areaFocus(alle, tipps, DEFAULT_FILTERS, KARTE, NOW)).toBeUndefined();
    expect(areaFocus(alle, mit({ kirchspiel: "West" }), mit({ kirchspiel: "West", highlightsOnly: true }), KARTE, NOW)).toBeUndefined();
  });

  it("lässt die Karte bei anderen Filtern stehen", () => {
    expect(areaFocus(alle, DEFAULT_FILTERS, mit({ date: "today" }), KARTE, NOW)).toBeUndefined();
    expect(areaFocus(alle, mit({ kirchspiel: "West" }), mit({ kirchspiel: "West", date: "all" }), KARTE, NOW)).toBeUndefined();
  });

  it("zoomt aufs Festland und nur bei reinen Insel-Treffern auf Helgoland", () => {
    const helgoland = termin(6, "2026-12-17T10:00:00.000Z", "West", "Helgoland", 7.885, 54.183);
    expect(boundsOf([buesum, helgoland], KARTE)).toEqual(boundsOf([buesum], KARTE));
    expect(boundsOf([helgoland], KARTE)).toMatchObject({ west: expect.closeTo(7.845), east: expect.closeTo(7.925) });
  });

  it("lässt Orte außerhalb der Karte beim Zoomen weg", () => {
    const kiel = termin(5, "2026-12-17T10:00:00.000Z", "West", "Büsum", 10.13, 54.32);
    expect(boundsOf([kiel], KARTE)).toBeNull();
    expect(boundsOf([buesum, kiel], KARTE)).toEqual(boundsOf([buesum], KARTE));
  });
});

describe("isInDithmarschen", () => {
  it("zählt Helgoland und Büsum dazu, Sylt und Hamburg nicht", () => {
    expect(isInDithmarschen({ lat: 54.18, lng: 7.89 })).toBe(true);
    expect(isInDithmarschen({ lat: 54.13, lng: 8.86 })).toBe(true);
    expect(isInDithmarschen({ lat: 54.91, lng: 8.31 })).toBe(false);
    expect(isInDithmarschen({ lat: 53.55, lng: 9.99 })).toBe(false);
  });
});
