import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { distanceLabel, nearbyServiceLine, nextServiceNearby } from "../lib/nearbyService";

const NOW = new Date("2026-12-24T10:00:00Z");
// Marktplatz Heide.
const HEIDE = { lat: 54.1958, lng: 9.0986 };

function ev(id: number, startUtc: string, lat: number, lng: number, kategorie = "Gottesdienst", ort = "St. Jürgen") {
  return {
    geometry: { type: "Point", coordinates: [lng, lat] },
    properties: { id, startUtc, locationName: ort, categories: [{ id: 1, title: kategorie, color: 1 }] },
  } as unknown as EventFeature;
}

const inHeide = (id: number, startUtc: string, kategorie?: string) => ev(id, startUtc, 54.196, 9.1, kategorie);
// Meldorf liegt gut 11 km südlich von Heide, Brunsbüttel gut 33 km.
const inMeldorf = (id: number, startUtc: string) => ev(id, startUtc, 54.0905, 9.0708, "Gottesdienst", "Meldorfer Dom");
const inBrunsbuettel = (id: number, startUtc: string) => ev(id, startUtc, 53.8966, 9.1386);

describe("nextServiceNearby", () => {
  it("bleibt ohne Standort weg", () => {
    expect(nextServiceNearby([inHeide(1, "2026-12-24T15:00:00Z")], null, NOW)).toBeNull();
    expect(nextServiceNearby([inHeide(1, "2026-12-24T15:00:00Z")], undefined, NOW)).toBeNull();
  });

  it("nimmt den zeitlich nächsten Gottesdienst im Umkreis, nicht den räumlich nächsten", () => {
    const treffer = nextServiceNearby(
      [inHeide(1, "2026-12-24T22:00:00Z"), inMeldorf(2, "2026-12-24T14:00:00Z")],
      HEIDE,
      NOW
    );
    expect(treffer?.feature.properties.id).toBe(2);
    expect(treffer?.km).toBeGreaterThan(11);
    expect(treffer?.km).toBeLessThan(12);
  });

  it("nimmt bei gleichem Beginn den näheren", () => {
    const features = [inMeldorf(2, "2026-12-24T14:00:00Z"), inHeide(1, "2026-12-24T14:00:00Z")];
    expect(nextServiceNearby(features, HEIDE, NOW)?.feature.properties.id).toBe(1);
  });

  it("lässt Gottesdienste außerhalb des Umkreises weg", () => {
    expect(nextServiceNearby([inBrunsbuettel(3, "2026-12-24T14:00:00Z")], HEIDE, NOW)).toBeNull();
    expect(nextServiceNearby([inBrunsbuettel(3, "2026-12-24T14:00:00Z")], HEIDE, NOW, 40)?.feature.properties.id).toBe(3);
  });

  it("lässt begonnene Gottesdienste und andere Arten weg", () => {
    const features = [
      inHeide(1, "2026-12-24T09:30:00Z"),
      inHeide(2, "2026-12-24T10:00:00Z"),
      inHeide(3, "2026-12-24T11:00:00Z", "Konzerte"),
      inHeide(4, "2026-12-24T16:00:00Z", "Gottesdienste "),
    ];
    expect(nextServiceNearby(features, HEIDE, NOW)?.feature.properties.id).toBe(4);
  });

  it("bleibt weg, wenn es nichts Passendes gibt", () => {
    expect(nextServiceNearby([], HEIDE, NOW)).toBeNull();
    expect(nextServiceNearby([inHeide(3, "2026-12-24T11:00:00Z", "Andacht")], HEIDE, NOW)).toBeNull();
  });
});

describe("distanceLabel", () => {
  it.each([
    [0.02, "100 m"],
    [0.34, "300 m"],
    [0.94, "900 m"],
    [0.96, "1,0 km"],
    [1.44, "1,4 km"],
    [9.94, "9,9 km"],
    [9.96, "10 km"],
    [14.6, "15 km"],
  ])("schreibt %f km als „%s“", (km, label) => {
    expect(distanceLabel(km)).toBe(label);
  });
});

describe("nearbyServiceLine", () => {
  it("nennt Zeit, Ort und Entfernung", () => {
    const treffer = nextServiceNearby([inMeldorf(2, "2026-12-24T14:00:00Z")], HEIDE, NOW);
    expect(treffer).not.toBeNull();
    expect(nearbyServiceLine({ feature: treffer!.feature, km: 11.9 })).toBe("Do., 24. Dez. · 15:00 Uhr · Meldorfer Dom · 12 km");
  });

  it("kommt ohne Ortsnamen aus", () => {
    const f = ev(5, "2026-12-25T09:00:00Z", 54.196, 9.1, "Gottesdienst", "  ");
    expect(nearbyServiceLine({ feature: f, km: 0.4 })).toBe("Fr., 25. Dez. · 10:00 Uhr · 400 m");
  });
});

describe("Kachel im Startbildschirm", () => {
  const home = readFileSync(new URL("../app/index.tsx", import.meta.url), "utf8");

  it("rechnet mit allen Terminen, nicht mit den gefilterten, und nur mit Standort", () => {
    expect(home).toContain("() => nextServiceNearby(allFeatures, location, new Date(nowTick)),");
    expect(home).toContain("{nearby ? (");
  });

  it("öffnet den Termin und zählt die Quelle", () => {
    expect(home).toContain('onPress={() => openEvent(nearby.feature.properties.id, "kachel")}');
    expect(home).toContain("Nächster Gottesdienst in der Nähe");
  });
});
