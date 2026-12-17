import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DITHMARSCHEN_OUTLINE } from "../lib/dithmarschen-boundary";
import { DITHMARSCHEN, fitPadding, overviewPadding } from "../lib/mapStyle";

describe("Übersicht", () => {
  it("passt auf die ganze Kreisgrenze des Festlands", () => {
    const punkte: [number, number][] = [];
    const sammeln = (x: unknown): void => {
      if (!Array.isArray(x)) return;
      if (typeof x[0] === "number") punkte.push(x as [number, number]);
      else x.forEach(sammeln);
    };
    const walk = (o: any): void => (o.features ? o.features.forEach(walk) : sammeln((o.geometry ?? o).coordinates));
    walk(DITHMARSCHEN_OUTLINE);
    // Westlich von 8,75 liegen nur Helgoland und Trischen.
    const land = punkte.filter(([lng]) => lng > 8.75);
    const lng = land.map((p) => p[0]);
    const lat = land.map((p) => p[1]);
    const grenzen = [Math.min(...lng), Math.min(...lat), Math.max(...lng), Math.max(...lat)];
    grenzen.forEach((g, i) => expect(DITHMARSCHEN.mainland[i]).toBeCloseTo(g, 2));
  });
  it("lässt unten Platz für die Liste", () => {
    expect(fitPadding(200)).toEqual({ top: 72, right: 32, bottom: 232, left: 32 });
    expect(overviewPadding(200)).toEqual({ top: 16, right: 12, bottom: 212, left: 12 });
  });
  it.each(["WebMap.tsx", "EventMap.native.tsx"])("%s passt die Übersicht ein, statt fest zu zoomen", (datei) => {
    const src = readFileSync(new URL(`../components/${datei}`, import.meta.url), "utf8");
    expect(src).toContain("fitBounds(DITHMARSCHEN.mainland, { padding: overviewPadding(coveredBottom)");
  });
});
