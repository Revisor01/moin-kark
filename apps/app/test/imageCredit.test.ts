import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Bildnachweis im Termin-Blatt", () => {
  const sheet = readFileSync(new URL("../components/EventSheet.tsx", import.meta.url), "utf8");

  it("steht direkt unter dem Bild", () => {
    expect(sheet).toContain("const credit = p.image?.url ? imageCreditLine(p.image.copyright) : null;");
    expect(sheet).toMatch(/<View style=\{styles\.grabber\} pointerEvents="none" \/>\s*<\/View>\s*<\/GestureDetector>\s*\{credit \? <Text style=\{styles\.credit\} numberOfLines=\{1\}>\{credit\}<\/Text> : null\}/);
  });
});
