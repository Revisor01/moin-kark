import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { closesOnRelease } from "../lib/swipeRule";

describe("Blätter nach unten wischen", () => {
  it("schließt nach 120 px oder einem kräftigen Wurf nach unten", () => {
    expect(closesOnRelease(121, 0)).toBe(true);
    expect(closesOnRelease(30, 900)).toBe(true);
  });
  it("bleibt bei kurzem Zug und bei Bewegung nach oben offen", () => {
    expect(closesOnRelease(120, 800)).toBe(false);
    expect(closesOnRelease(-20, 900)).toBe(false);
  });
  it.each(["ProfileSheet", "FilterSheet", "LicensesSheet"])("%s hat die Geste am Kopf und am Inhalt", (name) => {
    const source = readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), "utf8");
    expect(source.match(/gesture=\{swipe\.headGesture\}/g)).toHaveLength(1);
    expect(source.match(/gesture=\{swipe\.bodyGesture\}/g)).toHaveLength(1);
    expect(source.match(/ref=\{swipe\.scrollRef\}/g)).toHaveLength(1);
  });
  it.each(["ProfileSheet", "FilterSheet", "LicensesSheet", "EventSheet"])("%s: kein Pressable liegt um den scrollbaren Inhalt", (name) => {
    const source = readFileSync(new URL(`../components/${name}.tsx`, import.meta.url), "utf8");
    expect(source).not.toContain("stopPropagation");
    expect(source.match(/<Pressable style=\{StyleSheet\.absoluteFill\} onPress=\{onClose\}[^>]*\/>/g)).toHaveLength(1);
  });
});
