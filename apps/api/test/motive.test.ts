import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ORTSMOTIVE, STANDARDMOTIV, STANDARDMOTIV_ABEND, vorschauMotiv } from "../src/motive.js";

const repo = new URL("../../../", import.meta.url);

/** Breite und Höhe aus dem SOF-Segment eines JPEG. */
function jpegMasse(datei: URL): { width: number; height: number } {
  const b = readFileSync(datei);
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2))
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2)
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
  throw new Error("kein SOF-Segment");
}

describe("Motive für Link-Vorschauen", () => {
  it("ordnet jeder Gemeinde dasselbe Motiv zu wie die App", () => {
    const quelle = readFileSync(new URL("apps/app/lib/placeholders.ts", repo), "utf8");
    const app = Object.fromEntries(
      [...quelle.matchAll(/^ {2}"?([^":\n]+)"?: require\("\.\.\/assets\/ph-(\w+)\.jpg"\)/gm)].map((m) => [m[1], m[2]])
    );
    expect(ORTSMOTIVE).toEqual(app);
  });

  it("nennt nur Bilder, die es auf der Landingpage gibt, mit ihren echten Maßen", () => {
    const orte = Object.keys(ORTSMOTIVE);
    for (const m of [STANDARDMOTIV, STANDARDMOTIV_ABEND, ...orte.map((o) => vorschauMotiv(o)), ...orte.map((o) => vorschauMotiv(o, undefined, true))]) {
      const datei = new URL(`apps/web${new URL(m.url).pathname}`, repo);
      expect(existsSync(datei), m.url).toBe(true);
      expect(jpegMasse(datei), m.url).toEqual({ width: m.width, height: m.height });
    }
  });

  it("nimmt im Dunkeln die Nachtfassung", () => {
    expect(vorschauMotiv("Wesselburen", undefined, true).url).toBe("https://moin-kark.de/wesselburen-abend.jpg");
    expect(vorschauMotiv("Helgoland", "Helgoland", true)).toBe(STANDARDMOTIV_ABEND);
  });

  it("nimmt den Ort, wenn die Gemeinde kein Motiv hat", () => {
    expect(vorschauMotiv("Kirchspiel Süd", "Marne").url).toBe("https://moin-kark.de/marne.jpg");
  });

  it("fällt sonst auf das Standardmotiv zurück", () => {
    expect(vorschauMotiv("Helgoland", "Helgoland")).toBe(STANDARDMOTIV);
    expect(vorschauMotiv("constructor", undefined)).toBe(STANDARDMOTIV);
  });
});
