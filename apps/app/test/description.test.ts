import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { descriptionSegments, descriptionText, htmlToText, stripMarkers } from "../lib/description";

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

describe("Tags in der Beschreibung", () => {
  it("bleiben auch verschachtelt nicht stehen", () => {
    expect(htmlToText("<p>Hallo <scr<b>ipt>Welt</p>")).toBe("Hallo ipt>Welt");
    expect(htmlToText("<div><span><em>Chor</em></span></div>")).toBe("Chor");
    expect(htmlToText("a<<b>i>b")).toBe("ai>b");
  });

  it("lassen ein einzelnes Kleiner-Zeichen im Text stehen", () => {
    expect(htmlToText("<p>Kinder &lt; 6 Jahre frei, 3 < 5</p>")).toBe("Kinder < 6 Jahre frei, 3 < 5");
  });
});

describe("descriptionSegments", () => {
  const seg = (summary?: string, html?: string) => descriptionSegments(summary, html);

  it("lässt Text ohne Verweise als ein Stück", () => {
    expect(seg("Wir singen Adventslieder.")).toEqual([{ text: "Wir singen Adventslieder." }]);
    expect(seg(undefined, undefined)).toEqual([]);
  });

  it("macht eine Adresse antippbar und lässt das Satzzeichen dahinter draußen", () => {
    expect(seg("Mehr unter https://example.org/advent?x=1&y=2. Bis bald")).toEqual([
      { text: "Mehr unter " },
      { text: "https://example.org/advent?x=1&y=2", url: "https://example.org/advent?x=1&y=2" },
      { text: ". Bis bald" },
    ]);
  });

  it("ergänzt bei www das Protokoll", () => {
    expect(seg("Siehe www.example.org/chor")).toEqual([
      { text: "Siehe " },
      { text: "www.example.org/chor", url: "https://www.example.org/chor" },
    ]);
  });

  it("macht eine Mailadresse antippbar", () => {
    expect(seg("Anmeldung: buero@example.org, danke")).toEqual([
      { text: "Anmeldung: " },
      { text: "buero@example.org", url: "mailto:buero@example.org" },
      { text: ", danke" },
    ]);
  });

  it.each([
    ["04836 / 99 69 0", "tel:048369969 0".replace(" ", "")],
    ["0170 1234567", "tel:01701234567"],
    ["+49 481 123456", "tel:+49481123456"],
    ["(04832) 55 66 77", "tel:04832556677"],
  ])("macht die Telefonnummer %s antippbar", (nummer, url) => {
    expect(seg(`Tel. ${nummer} oder vorbeikommen`)).toEqual([
      { text: "Tel. " },
      { text: nummer, url },
      { text: " oder vorbeikommen" },
    ]);
  });

  it.each([
    "Am 06.12.2026 um 18.00 Uhr",
    "Eintritt 05,00 Euro",
    "25746 Heide",
    "IBAN DE12 0500 0000 1234 5678 90",
    "Raum 0123",
  ])("hält „%s“ nicht für eine Telefonnummer", (text) => {
    expect(seg(text)).toEqual([{ text }]);
  });

  it("übernimmt Verweise aus der Beschreibung mit ihrem Text", () => {
    expect(seg(undefined, '<p>Bitte <a href="https://example.org/anmelden?a=1&amp;b=2" target="_blank">hier anmelden</a>.</p>')).toEqual([
      { text: "Bitte " },
      { text: "hier anmelden", url: "https://example.org/anmelden?a=1&b=2" },
      { text: "." },
    ]);
  });

  it("übernimmt Mail- und Telefonverweise", () => {
    expect(seg(undefined, '<a href="mailto:buero@example.org">Büro</a> oder <a href="tel:+49481123456">anrufen</a>')).toEqual([
      { text: "Büro", url: "mailto:buero@example.org" },
      { text: " oder " },
      { text: "anrufen", url: "tel:+49481123456" },
    ]);
  });

  it("lässt Verweise mit anderem Protokoll als Text stehen", () => {
    expect(seg(undefined, '<a href="javascript:alert(1)">Klick</a> und <a href="/intern">intern</a>')).toEqual([
      { text: "Klick und intern" },
    ]);
  });

  it("verdoppelt nichts, wenn der Verweistext selbst die Adresse ist", () => {
    expect(seg(undefined, '<a href="https://example.org">https://example.org</a>')).toEqual([
      { text: "https://example.org", url: "https://example.org" },
    ]);
  });

  it("ergibt zusammengesetzt denselben Text wie descriptionText", () => {
    const html = '<p>Infos: <a href="https://example.org">Seite</a><br>Tel. 0481 123456</p><p>KAT: Highlight</p>';
    expect(seg(undefined, html).map((s) => s.text).join("")).toBe(descriptionText(undefined, html));
    expect(descriptionText(undefined, html)).toBe("Infos: Seite\nTel. 0481 123456");
  });
});

describe("Beschreibung im Termin-Blatt", () => {
  const sheet = readFileSync(new URL("../components/EventSheet.tsx", import.meta.url), "utf8");

  it("zeigt die Beschreibung in beiden Scroll-Fassungen mit antippbaren Stücken", () => {
    expect(sheet.match(/<Description parts=\{descParts\} \/>/g)).toHaveLength(2);
    expect(sheet).toContain('accessibilityRole="link"');
    expect(sheet).toContain("onPress={() => openLink(part.url as string)}");
  });
});
