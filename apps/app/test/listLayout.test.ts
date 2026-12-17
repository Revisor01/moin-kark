import { describe, expect, it } from "vitest";
import {
  CARD_GAP,
  CARD_MAX_FONT_SCALE,
  CARD_OUTER_HEIGHT,
  HANDLE_HEIGHT,
  LIST_PADDING_TOP,
  adjacentStage,
  cardOuterHeight,
  clampFontScale,
  dayHeaderHeight,
  rowHeight,
  sheetSnapPx,
  sheetStageLabel,
} from "../lib/listLayout";

describe("cardOuterHeight", () => {
  it("entspricht bei 100 % Systemschrift der bisherigen Karte inklusive Rahmen", () => {
    // 104 px Inhalt + 2 × 1 px Rahmen.
    expect(CARD_OUTER_HEIGHT).toBe(106);
    expect(cardOuterHeight(1)).toBe(106);
    expect(cardOuterHeight()).toBe(106);
  });

  it("wächst bei iOS „Größerer Text“ 150 % über die im Audit gemessenen 127 px hinaus", () => {
    // Zeit (18) + zwei Titelzeilen (63) + Meta (22) + Innenabstand (24) ≈ 127.
    expect(cardOuterHeight(1.5)).toBe(146);
    expect(cardOuterHeight(1.5)).toBeGreaterThanOrEqual(127);
  });

  it("deckelt bei CARD_MAX_FONT_SCALE — darüber bleibt die Karte stehen", () => {
    expect(CARD_MAX_FONT_SCALE).toBe(1.5);
    expect(cardOuterHeight(2)).toBe(cardOuterHeight(1.5));
    expect(cardOuterHeight(3.5)).toBe(146);
  });

  it("schrumpft nie unter die 100-%-Höhe, auch bei verkleinerter Systemschrift", () => {
    expect(cardOuterHeight(0.85)).toBe(106);
    expect(clampFontScale(0.85)).toBe(1);
    expect(clampFontScale(Number.NaN)).toBe(1);
    expect(clampFontScale(1.2)).toBe(1.2);
  });
});

describe("rowHeight", () => {
  it("rechnet Karte, Rahmen und Abstand zusammen", () => {
    expect(LIST_PADDING_TOP).toBe(0);
    expect(CARD_GAP).toBe(12);
    expect(rowHeight(1)).toBe(118);
    expect(rowHeight(1.5)).toBe(158);
  });
});

describe("dayHeaderHeight", () => {
  it("folgt der Systemschrift bis zur Obergrenze der Karten", () => {
    expect(dayHeaderHeight(1)).toBe(30);
    expect(dayHeaderHeight(1.5)).toBe(39);
    expect(dayHeaderHeight(3)).toBe(39);
    expect(dayHeaderHeight(0.85)).toBe(30);
  });
});

describe("sheetSnapPx", () => {
  it("liefert bei 100 % die bekannten Stufen für einen und drei Einträge", () => {
    expect(HANDLE_HEIGHT).toBe(32);
    // 32 + 30 (Tages-Überschrift) + 20 + 106 = 188.
    expect(sheetSnapPx(1)).toEqual({ mid: 188, large: 424 });
    // Mit Filterzeile bleibt derselbe Eintrag zu sehen.
    expect(sheetSnapPx(1, 42)).toEqual({ mid: 230, large: 466 });
  });

  it("macht bei großer Schrift Platz für drei volle Karten", () => {
    const { mid, large } = sheetSnapPx(1.5);
    expect(mid).toBe(237);
    expect(large).toBe(32 + 39 + 20 + 146 * 3 + 12 * 2);
  });
});

describe("Screenreader-Stufen des Listen-Sheets", () => {
  it("schaltet eine Stufe hoch oder runter und bleibt an den Enden stehen", () => {
    expect(adjacentStage("mid", "increment")).toBe("large");
    expect(adjacentStage("mid", "decrement")).toBe("small");
    expect(adjacentStage("full", "increment")).toBe("full");
    expect(adjacentStage("small", "decrement")).toBe("small");
  });

  it("nennt die Stufe sprechend", () => {
    expect(sheetStageLabel("mid")).toBe("Veranstaltungsliste, Stufe 2 von 4");
    expect(sheetStageLabel("full")).toBe("Veranstaltungsliste, Stufe 4 von 4");
  });
});
