import { describe, expect, it } from "vitest";
import { resolveBackPress } from "../lib/backNavigation";
import { cardPlacement, handleRect, onSheet, tourSteps } from "../lib/tour";

describe("Einführung: Schritte", () => {
  it("zeigt auf dem Telefon Liste, Herz und Erinnerung", () => {
    expect(tourSteps({ wide: false, web: false, hasEvents: true })).toEqual(["liste", "herz", "erinnerung"]);
  });
  it("lässt neben der breiten Karte den Griff weg", () => {
    expect(tourSteps({ wide: true, web: false, hasEvents: true })).toEqual(["herz", "erinnerung"]);
  });
  it("verspricht im Browser keine Erinnerung", () => {
    expect(tourSteps({ wide: false, web: true, hasEvents: true })).toEqual(["liste", "herz", "merkliste"]);
  });
  it("zeigt ohne Termine kein Herz", () => {
    expect(tourSteps({ wide: false, web: false, hasEvents: false })).toEqual(["liste", "erinnerung"]);
  });
});

describe("Einführung: Lage", () => {
  const root = { width: 400, height: 800 };
  it("rechnet den Griff aus dem sichtbaren Teil des Blatts", () => {
    // 600 px Karte, Blatt 552 px hoch, davon 352 verdeckt: 200 sichtbar.
    expect(handleRect(root, 600, 352)).toEqual({ x: 0, y: 600, width: 400, height: 32 });
  });
  it("gleicht eine Messung mitten in der Animation aus", () => {
    const grip = { x: 0, y: 500, width: 400, height: 32 };
    const heart = { x: 340, y: 562, width: 44, height: 44 };
    expect(onSheet(heart, grip, { ...grip, y: 350 })).toEqual({ x: 340, y: 412, width: 44, height: 44 });
  });
  it("legt die Karte auf die Seite mit mehr Platz", () => {
    expect(cardPlacement({ x: 0, y: 600, width: 400, height: 32 }, root, 368, 48)).toEqual({ left: 16, bottom: 248 });
    expect(cardPlacement({ x: 340, y: 60, width: 44, height: 44 }, root, 368, 12)).toEqual({ left: 16, top: 116 });
  });
});

describe("Einführung: Zurücktaste", () => {
  it("schließt zuerst die Einführung", () => {
    expect(
      resolveBackPress({ tourOpen: true, eventOpen: true, filtersOpen: true, profileOpen: true, licensesOpen: true })
    ).toBe("tour");
  });
});
