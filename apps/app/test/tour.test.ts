import { describe, expect, it } from "vitest";
import { resolveBackPress } from "../lib/backNavigation";
import { cardPlacement, handleRect, onSheet, scrollToReveal, tourSteps, type TourStep } from "../lib/tour";

const steps = (o: Partial<Parameters<typeof tourSteps>[0]> = {}): TourStep[] =>
  tourSteps({ wide: false, web: false, hasEvents: true, canShare: true, hasAbo: true, ...o });

describe("Einführung: Schritte", () => {
  it("zeigt auf dem Telefon alles, die Erinnerung zuletzt", () => {
    expect(steps()).toEqual(["liste", "herz", "teilen", "kalender", "abo", "erinnerung"]);
  });
  it("lässt neben der breiten Karte den Griff weg", () => {
    expect(steps({ wide: true })).toEqual(["herz", "teilen", "kalender", "abo", "erinnerung"]);
  });
  it("verspricht im Browser keine Erinnerung", () => {
    expect(steps({ web: true })).toEqual(["liste", "herz", "teilen", "kalender", "abo", "merkliste"]);
  });
  it("zeigt ohne Termine nichts, was einen Termin braucht", () => {
    expect(steps({ hasEvents: false })).toEqual(["liste", "erinnerung"]);
  });
  it("lässt Teilen und Abo weg, wo es sie nicht gibt", () => {
    expect(steps({ canShare: false, hasAbo: false })).toEqual(["liste", "herz", "kalender", "erinnerung"]);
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
  it("scrollt den Termin nur so weit, dass der Abo-Link über der Fußleiste steht", () => {
    expect(scrollToReveal({ x: 20, y: 470, width: 300, height: 44 }, 480)).toBe(34);
    expect(scrollToReveal({ x: 20, y: 400, width: 300, height: 44 }, 480)).toBe(0);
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
