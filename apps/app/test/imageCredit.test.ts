import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { imageCredit, imageCreditLine } from "../lib/imageCredit";

describe("imageCredit", () => {
  it("übernimmt den Namen und räumt Leerzeichen auf", () => {
    expect(imageCredit("Sven Brandt ")).toBe("Sven Brandt");
    expect(imageCredit("Marc-Olivier  Jodoin / Unsplash")).toBe("Marc-Olivier Jodoin / Unsplash");
  });

  it("nimmt Vorsätze weg, die die Zeile schon selbst trägt", () => {
    expect(imageCredit("© Paul Potts")).toBe("Paul Potts");
    expect(imageCredit("Foto: Antje Fölster")).toBe("Antje Fölster");
    expect(imageCredit("(c) Heider SV")).toBe("Heider SV");
  });

  it("lässt Namen stehen, die nur mit einem Vorsatz-Wort beginnen", () => {
    expect(imageCredit("Fotostudio Nord")).toBe("Fotostudio Nord");
    expect(imageCredit("Bildwerk Heide")).toBe("Bildwerk Heide");
  });

  it.each(["", "   ", ".", "-", "null", "unbekannt", "©"])("zeigt bei „%s“ nichts", (leer) => {
    expect(imageCredit(leer)).toBeNull();
  });

  it("zeigt ohne Angabe nichts", () => {
    expect(imageCredit(undefined)).toBeNull();
    expect(imageCredit(null)).toBeNull();
  });
});

describe("imageCreditLine", () => {
  it("setzt „Bild:“ davor", () => {
    expect(imageCreditLine("Kirchengemeinde Heide")).toBe("Bild: Kirchengemeinde Heide");
    expect(imageCreditLine("KI-generiert")).toBe("Bild: KI-generiert");
    expect(imageCreditLine(".")).toBeNull();
  });
});

describe("Bildnachweis im Termin-Blatt", () => {
  const sheet = readFileSync(new URL("../components/EventSheet.tsx", import.meta.url), "utf8");

  it("steht direkt unter dem Bild und rechnet in die Kopfhöhe ein", () => {
    expect(sheet).toContain("const credit = p.image?.url ? imageCreditLine(p.image.copyright) : null;");
    expect(sheet).toMatch(/<View style=\{styles\.grabber\} pointerEvents="none" \/>\s*\{credit \? <Text style=\{styles\.credit\} numberOfLines=\{1\}>\{credit\}<\/Text> : null\}/);
    expect(sheet).toContain("(credit ? CREDIT_ROW : 0)");
  });
});
