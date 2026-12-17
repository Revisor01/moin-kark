import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { needsFullView, withoutTitleLine, descriptionSegments, descriptionText, htmlToText, stripMarkers } from "../lib/description";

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

describe("Bilder in der Beschreibung", () => {
  const figure = '<p></p><figure style="margin:0"><img src="https://example.org/a.jpg"><figcaption class="cd-caption">© Peggy Müller</figcaption></figure>';

  it("lässt die Bildunterschrift weg und behält den Text", () => {
    expect(htmlToText(`${figure}<p>Adventsoase</p><p>Mit Punsch.</p>`)).toBe("Adventsoase\n\nMit Punsch.");
  });

  it("ergibt ohne weiteren Text keine Beschreibung", () => {
    expect(descriptionText(undefined, `${figure}<p></p>`)).toBe("");
  });

  it("lässt ein © im Fließtext stehen", () => {
    expect(htmlToText("<p>Musik © 2026 Crossline</p>")).toBe("Musik © 2026 Crossline");
  });
});

describe("withoutTitleLine", () => {
  it("lässt den wiederholten Titel am Anfang weg", () => {
    expect(withoutTitleLine([{ text: "Adventsoase \n\nVom 30. November an." }], ["Adventsoase"])).toEqual([{ text: "Vom 30. November an." }]);
    expect(withoutTitleLine([{ text: "„LICHTERZEIT“ – Musik\nMit Punsch." }], ["Lichterzeit - Musik"])).toEqual([{ text: "Mit Punsch." }]);
  });

  it("lässt auch den bloßen Anfang des Titels weg, aber nur in ganzen Wörtern", () => {
    expect(withoutTitleLine([{ text: "Adventsoase\nMit Punsch." }], ["Adventsoase vor dem Alten Pastorat"])).toEqual([{ text: "Mit Punsch." }]);
    const teil = [{ text: "Advent\nMit Punsch." }];
    expect(withoutTitleLine(teil, ["Adventsoase"])).toEqual(teil);
  });

  it("ergibt nichts, wenn die Beschreibung nur der Titel ist", () => {
    expect(withoutTitleLine([{ text: "Adventsoase" }], ["Adventsoase"])).toEqual([]);
  });

  it("behält Verweise hinter der Titelzeile", () => {
    const link = { text: "kirche.de", url: "https://kirche.de" };
    expect(withoutTitleLine([{ text: "Adventsoase\nMehr: " }, link], ["Adventsoase"])).toEqual([{ text: "Mehr: " }, link]);
  });

  it("rührt Sätze nicht an, die nur mit dem Titel beginnen", () => {
    const satz = [{ text: "Adventsoase heißt: Zeit für Kuchen.\nKommt vorbei." }];
    expect(withoutTitleLine(satz, ["Adventsoase"])).toEqual(satz);
    const mitLink = [{ text: "Adventsoase " }, { text: "hier", url: "https://kirche.de" }];
    expect(withoutTitleLine(mitLink, ["Adventsoase"])).toEqual(mitLink);
  });
});

describe("needsFullView", () => {
  it("lässt kurze Texte ganz im Termin stehen", () => {
    expect(needsFullView("Mit Punsch und Keksen.")).toBe(false);
    expect(needsFullView("Eins\nZwei\nDrei")).toBe(false);
  });

  it("öffnet lange Texte und Texte mit vielen Zeilen im Fenster", () => {
    expect(needsFullView("a".repeat(103))).toBe(true);
    expect(needsFullView("Eins\nZwei\nDrei\nVier")).toBe(true);
  });
});

describe("Beschreibung im Termin-Blatt", () => {
  const read = (f: string) => readFileSync(new URL(`../components/${f}`, import.meta.url), "utf8");
  const sheet = read("EventSheet.tsx");
  const modal = read("DescriptionModal.tsx");

  it("zeigt lange Texte nur über den Knopf in der Fußleiste, nie über den Angaben", () => {
    const footer = sheet.slice(sheet.indexOf("<View ref={tourRefs.bottom}"));
    expect(footer).toContain("Beschreibung lesen");
    expect(footer).toContain("onPress={() => setDescFor(p.id)}");
    expect(sheet).toContain("{desc && !long ? (");
    expect(sheet).toContain("{descFor === p.id ? (");
  });

  it("lässt bei wenig Platz das Bild schrumpfen, nicht die Angaben", () => {
    const style = (name: string) => sheet.match(new RegExp(`\\n  ${name}: \\{([^}]*)\\}`))?.[1] ?? "";
    expect(style("hero")).toContain("flexShrink: 1000");
    expect(style("hero")).toContain("minHeight: HERO_MIN_HEIGHT");
    expect(style("scroll")).toContain("flexShrink: 1 ");
  });

  it("scrollt im Fenster mit der ScrollView von React Native, ohne Wischgeste und ohne Pressable darum", () => {
    expect(modal).not.toContain("react-native-gesture-handler");
    expect(modal).toMatch(/<Pressable [^>]*\/>/);
    expect(modal).toContain("onRequestClose={onClose}");
  });

  it("lässt auf Android den Termin ohne Wischgeste scrollen, das Bild schließt weiter", () => {
    expect(sheet).toContain("gesture={bodyGesture.enabled(!IS_ANDROID)}");
    expect(sheet).toMatch(/<GestureDetector gesture=\{headGesture\}>\s*<View collapsable=\{false\} style=\{styles\.hero\}>/);
  });

  it("macht Adressen im Text antippbar", () => {
    const text = read("Description.tsx");
    expect(text).toContain('accessibilityRole="link"');
    expect(text).toContain("onPress={() => openLink(part.url as string)}");
  });
});

describe("Titel im Termin-Blatt", () => {
  it("wird nicht gekürzt, weil der Ort manchmal nur dort steht", () => {
    const sheet = readFileSync(new URL("../components/EventSheet.tsx", import.meta.url), "utf8");
    expect(sheet).toContain("<Text style={[styles.title, title.length > LONG_TITLE && styles.titleLong]}>");
  });
});
