import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { imageCredit, imageCreditGroups } from "../lib/imageCredit";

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

describe("imageCreditGroups", () => {
  const f = (title: string, copyright?: string, url: string | undefined = "https://example.org/a.jpg") =>
    ({ properties: { title, image: url ? { url, copyright } : undefined } }) as unknown as EventFeature;

  it("fasst Termine je Name zusammen, sortiert und ohne Wiederholung", () => {
    expect(
      imageCreditGroups([f("Krippenspiel", "Sven Brandt "), f("Café", "© Antje Fölster"), f("Krippenspiel", "Sven Brandt"), f("Konzert", "Sven Brandt")])
    ).toEqual([
      { name: "Antje Fölster", titles: ["Café"] },
      { name: "Sven Brandt", titles: ["Krippenspiel", "Konzert"] },
    ]);
  });

  it("übergeht Termine ohne Bild oder ohne brauchbaren Namen", () => {
    expect(imageCreditGroups([f("Andacht", "."), f("Andacht"), f("Andacht", "Sven Brandt", "")])).toEqual([]);
  });
});

describe("Bildnachweis in der App", () => {
  const read = (n: string) => readFileSync(new URL(`../components/${n}.tsx`, import.meta.url), "utf8");

  it("steht auf der Seite der Bildnachweise, nicht im Termin", () => {
    expect(read("EventSheet")).not.toContain("imageCredit");
    expect(read("LicensesSheet")).toContain("{eventCredits.map((c) => (");
  });
});
