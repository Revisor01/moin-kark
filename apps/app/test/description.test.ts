import { describe, expect, it } from "vitest";
import { descriptionText, htmlToText, stripMarkers } from "../lib/description";

describe("htmlToText", () => {
  it("macht aus Absätzen und Umbrüchen Zeilen", () => {
    expect(htmlToText("<p>Erste Zeile<br>zweite</p><p>Neuer Absatz</p>")).toBe("Erste Zeile\nzweite\n\nNeuer Absatz");
  });

  it("wandelt Zeichencodes und benannte Zeichen um", () => {
    expect(htmlToText("10&#8211;12 Uhr &amp; danach &#x2764; &euro;5 &bdquo;Stille Nacht&ldquo;")).toBe(
      "10–12 Uhr & danach ❤ €5 „Stille Nacht“"
    );
  });

  it("lässt einen ungültigen Zeichencode weg, statt abzustürzen", () => {
    expect(htmlToText("Vor&#99999999;her")).toBe("Vorher");
    expect(htmlToText("Vor&#x110000;her")).toBe("Vorher");
    expect(htmlToText("Vor&#55296;her")).toBe("Vorher");
    expect(htmlToText("Vor&#0;her")).toBe("Vorher");
  });

  it("entschärft &amp; zuletzt, damit kein Zeichencode daraus entsteht", () => {
    expect(htmlToText("&amp;#8211;")).toBe("&#8211;");
  });
});

describe("stripMarkers", () => {
  it("entfernt Redaktions-Marker, aber keine gewöhnliche Zeile", () => {
    expect(stripMarkers("KAT: Highlight\nINFO am Eingang\nurl: https://example.org\nBis bald")).toBe(
      "INFO am Eingang\nBis bald"
    );
  });
});

describe("descriptionText", () => {
  it("nimmt die Kurzfassung vor der Beschreibung", () => {
    expect(descriptionText("  Kurz gesagt ", "<p>Lang</p>")).toBe("Kurz gesagt");
  });

  it("fällt auf die Beschreibung zurück, wenn die Kurzfassung nur Marker enthält", () => {
    expect(descriptionText("KAT: Highlight", "<p>Lang</p>")).toBe("Lang");
    expect(descriptionText(undefined, undefined)).toBe("");
  });
});
