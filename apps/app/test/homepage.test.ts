import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
const links = (url: string) => [...html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]).filter((a) => a.includes(`href="${url}`));

describe("Besuchszählung der Homepage", () => {
  it("bindet das Zählskript genau einmal für die Homepage ein, nicht für die App", () => {
    const skripte = [...html.matchAll(/<script\b[^>]*data-website-id="([^"]+)"[^>]*>/g)];
    expect(skripte.map((m) => m[1])).toEqual(["e1a8050d-75ab-4e3a-b060-747b151d5ca6"]);
    expect(skripte[0][0]).toContain('data-domains="moin-kark.de"');
    // Klick-Kennungen wie fbclid sollen nicht gespeichert werden.
    expect(skripte[0][0]).toContain('data-exclude-search="true"');
  });

  it.each([
    ["https://apps.apple.com/", 1, "app-store"],
    ["https://play.google.com/", 1, "google-play"],
    ['https://karte.moin-kark.de"', 2, "karte-geoeffnet"],
  ])("zählt Klicks auf %s", (url, anzahl, ereignis) => {
    const treffer = links(url);
    expect(treffer).toHaveLength(anzahl);
    for (const a of treffer) expect(a).toContain(`data-umami-event="${ereignis}"`);
  });

  it("weist auf die Zählung hin", () => {
    expect(html).toContain("Besuche zählen wir anonym");
  });
});
