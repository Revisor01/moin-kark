import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CdEvent } from "../src/churchdesk.js";

// Laufzeit-Korrekturen laufen echt, aber gegen ein Temp-Verzeichnis — nie ins Projekt.
const DATA_DIR = mkdtempSync(join(tmpdir(), "moinkark-geojson-"));
process.env.DATA_DIR = DATA_DIR;
const { loadOverrides, setOverrides } = await import("../src/locations.js");
const { hasHighlightTag, toFeature } = await import("../src/geojson.js");
afterAll(() => rmSync(DATA_DIR, { recursive: true, force: true }));

const KEINE_OVERRIDES = { locations: {}, titles: [], categories: [], highlights: [] };

/** Minimal-Event, in dem einzelne Felder gezielt überschrieben werden. */
function cdEvent(over: Partial<CdEvent> = {}): CdEvent {
  return {
    id: 1,
    title: "Gottesdienst",
    startDate: "2026-06-15T08:00:00Z",
    endDate: "2026-06-15T09:00:00Z",
    ...over,
  };
}

const BUESUM = { lat: 54.129605, lng: 8.861245 };

describe("toFeature — Koordinaten", () => {
  it("nimmt die ChurchDesk-Koordinate, wenn sie echt ist", () => {
    const f = toFeature(
      cdEvent({ locationObj: { latitude: 54.2, longitude: 9.1 } }),
      2725
    );
    // GeoJSON-Reihenfolge ist [lng, lat] — die App liest genau das.
    expect(f.geometry.coordinates).toEqual([9.1, 54.2]);
    expect(f.properties.coordSource).toBe("event");
  });

  it("lehnt 0/0 ab und nutzt den Gemeinde-Fallback", () => {
    // 0/0 liefert ChurchDesk für nicht geokodierte Orte.
    const f = toFeature(
      cdEvent({
        locationObj: { latitude: 0, longitude: 0 },
        parishes: [{ id: 1, title: "Büsum" }],
      }),
      2729
    );
    expect(f.geometry.coordinates).toEqual([BUESUM.lng, BUESUM.lat]);
    expect(f.properties.coordSource).toBe("fallback");
  });

  it("nimmt eine echte Koordinate auch dann, wenn nur ein Wert 0 ist", () => {
    // Ein einzelner 0-Wert ist eine gültige Position.
    const f = toFeature(cdEvent({ locationObj: { latitude: 54.2, longitude: 0 } }), 2725);
    expect(f.geometry.coordinates).toEqual([0, 54.2]);
    expect(f.properties.coordSource).toBe("event");
  });

  it("fällt ohne jede Ortsangabe auf die Gemeinde zurück", () => {
    const f = toFeature(cdEvent({ parishes: [{ id: 1, title: "Meldorf" }] }), 2619);
    expect(f.geometry.coordinates).toEqual([9.074945, 54.090562]);
    expect(f.properties.coordSource).toBe("fallback");
  });

  it("korrigiert bekannt falsch geokodierte Orte vor der ChurchDesk-Angabe", () => {
    // Kirche und Pastorat Wesselburen teilen sich in ChurchDesk eine Adresse.
    const f = toFeature(
      cdEvent({
        locationName: "Wesselburen | St. Bartholomäus",
        locationObj: { latitude: 54.2126, longitude: 8.9231 },
      }),
      2729
    );
    expect(f.geometry.coordinates).toEqual([8.9225438, 54.2120945]);
    expect(f.properties.coordSource).toBe("fix");
  });

  it("ordnet über den Titel zu, wenn Ort und Koordinate fehlen", () => {
    const f = toFeature(cdEvent({ title: "Pilgern in Büsum – Treffpunkt Kirche" }), 2729);
    expect(f.geometry.coordinates).toEqual([8.861221, 54.1296131]);
    expect(f.properties.coordSource).toBe("fix");
  });

  it("lässt eine gepflegte Ortsangabe der Titel-Zuordnung vorgehen", () => {
    // „Pilgern in Büsum" hat eine Titel-Zuordnung, aber der gepflegte Ort gewinnt.
    const f = toFeature(
      cdEvent({
        title: "Pilgern in Büsum",
        locationObj: { latitude: 54.15, longitude: 8.9 },
      }),
      2729
    );
    expect(f.geometry.coordinates).toEqual([8.9, 54.15]);
    expect(f.properties.coordSource).toBe("event");
  });

  it("lässt bestimmte Titel auch eine gepflegte Koordinate überstimmen", () => {
    // Familienlagune: eine Adresse, verschiedene Orte.
    const f = toFeature(
      cdEvent({
        title: "Willkommen in der Kirchenkiste!",
        locationName: "Familienlagune Perlebucht",
        locationObj: { latitude: 54.14, longitude: 8.85 },
      }),
      2729
    );
    expect(f.geometry.coordinates).toEqual([8.8382318, 54.1334736]);
    expect(f.properties.coordSource).toBe("fix");
  });
});

describe("toFeature — „Überstimmt ChurchDesk\" aus der Orts-Verwaltung", () => {
  const kirchenkiste = () =>
    cdEvent({
      title: "Willkommen in der Kirchenkiste!",
      locationName: "Familienlagune Perlebucht",
      locationObj: { latitude: 54.14, longitude: 8.85 },
    });

  afterEach(() => {
    loadOverrides();
    setOverrides(KEINE_OVERRIDES);
  });

  it("lässt sich für einen Code-Eintrag abwählen", () => {
    // Ohne Häkchen darf auch die Code-Tabelle nicht überstimmen.
    loadOverrides();
    setOverrides({
      ...KEINE_OVERRIDES,
      titles: [
        {
          prefix: "willkommen in der kirchenkiste",
          coords: { lat: 54.1334736, lng: 8.8382318 },
          force: false,
        },
      ],
    });
    const f = toFeature(kirchenkiste(), 2729);
    expect(f.geometry.coordinates).toEqual([8.85, 54.14]);
    expect(f.properties.coordSource).toBe("event");
  });

  it("greift ohne Ortsangabe trotzdem als Titel-Zuordnung", () => {
    // Abgewählt überstimmt nichts, die Zuordnung ohne Ort gilt weiter.
    loadOverrides();
    setOverrides({
      ...KEINE_OVERRIDES,
      titles: [{ prefix: "willkommen in der kirchenkiste", coords: { lat: 54.2, lng: 8.9 }, force: false }],
    });
    const f = toFeature(cdEvent({ title: "Willkommen in der Kirchenkiste!" }), 2729);
    expect(f.geometry.coordinates).toEqual([8.9, 54.2]);
    expect(f.properties.coordSource).toBe("fix");
  });

  it("überstimmt mit gesetztem Häkchen auch dort, wo der Code es nicht tut", () => {
    loadOverrides();
    setOverrides({
      ...KEINE_OVERRIDES,
      titles: [{ prefix: "pilgern in büsum", coords: { lat: 54.2, lng: 8.9 }, force: true }],
    });
    const f = toFeature(
      cdEvent({ title: "Pilgern in Büsum", locationObj: { latitude: 54.15, longitude: 8.9 } }),
      2729
    );
    expect(f.geometry.coordinates).toEqual([8.9, 54.2]);
    expect(f.properties.coordSource).toBe("fix");
  });
});

describe("toFeature — Eigenschaften", () => {
  it("übernimmt die Felder, die die App liest", () => {
    const f = toFeature(
      cdEvent({
        id: 4711,
        title: "Konzert",
        summary: "Kurz",
        description: "<p>Lang</p>",
        allDay: true,
        price: "5 €",
        contributor: "Kantorei",
        categories: [{ id: 7, title: "Konzert", color: 3 }],
        parishes: [{ id: 1, title: "Büsum" }],
        locationName: "St. Clemens",
        locationObj: {
          latitude: 54.13,
          longitude: 8.86,
          address: "Kirchenstr. 1",
          city: "Büsum",
          zipcode: "25761",
        },
      }),
      2729
    );
    const p = f.properties;
    expect(f.type).toBe("Feature");
    expect(f.geometry.type).toBe("Point");
    expect(p.id).toBe(4711);
    expect(p.title).toBe("Konzert");
    expect(p.startUtc).toBe("2026-06-15T08:00:00.000Z");
    expect(p.endUtc).toBe("2026-06-15T09:00:00.000Z");
    expect(p.allDay).toBe(true);
    expect(p.summary).toBe("Kurz");
    expect(p.descriptionHtml).toBe("<p>Lang</p>");
    expect(p.price).toBe("5 €");
    expect(p.contributor).toBe("Kantorei");
    expect(p.categories).toEqual([{ id: 7, title: "Konzerte", color: 3 }]);
    expect(p.parish).toBe("Büsum");
    expect(p.kirchspiel).toBe("West");
    expect(p.orgId).toBe(2729);
    expect(p.orgName).toBe("Kirchspiel West");
    expect(p.locationName).toBe("St. Clemens");
    expect(p.address).toBe("Kirchenstr. 1");
    expect(p.city).toBe("Büsum");
    expect(p.zipcode).toBe("25761");
  });

  it("liefert Beginn und Ende immer in UTC, egal wie ChurchDesk sie schreibt", () => {
    // Die App vergleicht gemerkte Zeiten per String.
    const mitOffset = toFeature(
      cdEvent({ startDate: "2026-06-15T10:00:00+02:00", endDate: "2026-06-15T12:00:00+02:00" }),
      2725
    ).properties;
    expect(mitOffset.startUtc).toBe("2026-06-15T08:00:00.000Z");
    expect(mitOffset.endUtc).toBe("2026-06-15T10:00:00.000Z");

    const heutige = toFeature(
      cdEvent({ startDate: "2026-11-27T23:00:00.000Z", endDate: "2026-11-28T22:59:59.000Z" }),
      2725
    ).properties;
    expect(heutige.startUtc).toBe("2026-11-27T23:00:00.000Z");
    expect(heutige.endUtc).toBe("2026-11-28T22:59:59.000Z");
  });

  it("reicht eine unlesbare Zeitangabe unverändert durch, statt den Termin zu verlieren", () => {
    const p = toFeature(cdEvent({ startDate: "demnächst", endDate: "" }), 2725).properties;
    expect(p.startUtc).toBe("demnächst");
    expect(p.endUtc).toBe("");
  });

  it("zeigt die Endzeit an, solange ChurchDesk sie nicht ausdrücklich abwählt", () => {
    expect(toFeature(cdEvent({}), 2725).properties.showEndtime).toBe(true);
    expect(toFeature(cdEvent({ showEndtime: true }), 2725).properties.showEndtime).toBe(true);
    expect(toFeature(cdEvent({ showEndtime: false }), 2725).properties.showEndtime).toBe(false);
  });

  it("setzt parishes nur bei Mehrfachzuordnung", () => {
    // Der Gemeindefilter muss den Termin über jede Gemeinde finden.
    const mehrere = toFeature(
      cdEvent({
        parishes: [
          { id: 1, title: "Hennstedt" },
          { id: 2, title: "Lunden" },
        ],
      }),
      2725
    );
    expect(mehrere.properties.parish).toBe("Hennstedt");
    expect(mehrere.properties.parishes).toEqual(["Hennstedt", "Lunden"]);

    const eine = toFeature(cdEvent({ parishes: [{ id: 1, title: "Hennstedt" }] }), 2725);
    expect(eine.properties.parish).toBe("Hennstedt");
    expect(eine.properties.parishes).toBeUndefined();
  });

  it("wählt aus dem Bild-Objekt die 16:9-Variante", () => {
    const f = toFeature(
      cdEvent({
        image: {
          span1: "https://example.org/klein.jpg",
          "span4_16-9": "https://example.org/gross.jpg",
          title: "Chor",
          copyright: "Gemeinde",
        },
      }),
      2725
    );
    expect(f.properties.image).toEqual({
      url: "https://example.org/gross.jpg",
      title: "Chor",
      copyright: "Gemeinde",
    });
  });

  it("lässt den Abruf-Zeitstempel aus der Bildadresse, sonst wechselt sie bei jedem Abruf", () => {
    const bild = (t: string) =>
      toFeature(
        cdEvent({
          image: {
            "span4_16-9": `https://example.org/event-1/span4_16-9/public/o/2725/chor.jpg?t=${t}&org=2725`,
            copyright: "Chor",
          },
        }),
        2725
      ).properties.image?.url;
    expect(bild("1797123895975")).toBe(
      "https://example.org/event-1/span4_16-9/public/o/2725/chor.jpg?org=2725"
    );
    expect(bild("1797124195975")).toBe(bild("1797123895975"));
  });

  it("lässt eine Bildadresse ohne weitere Parameter ohne Fragezeichen enden", () => {
    const f = toFeature(
      cdEvent({ image: { "span4_16-9": "https://example.org/chor.jpg?t=1797123895975", copyright: "Chor" } }),
      2725
    );
    expect(f.properties.image?.url).toBe("https://example.org/chor.jpg");
  });

  it("behält andere Parameter der Bildadresse, auch solche, die auf t enden", () => {
    const f = toFeature(
      cdEvent({ image: { "span4_16-9": "https://example.org/chor.jpg?format=webp&org=2725", copyright: "Chor" } }),
      2725
    );
    expect(f.properties.image?.url).toBe("https://example.org/chor.jpg?format=webp&org=2725");
  });

  describe("Nachweispflicht für Bilder", () => {
    afterEach(() => vi.useRealTimers());
    const bild = (now: string, copyright?: string) => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
      return toFeature(cdEvent({ image: { span4: "https://example.org/a.jpg", copyright } }), 2725).properties.image?.url;
    };

    it("lässt Bilder ohne Nachweis ab dem 11. Januar 2027 weg", () => {
      expect(bild("2027-01-10T23:59:59+01:00")).toBe("https://example.org/a.jpg");
      expect(bild("2027-01-11T00:00:00+01:00")).toBeUndefined();
      expect(bild("2027-01-11T00:00:00+01:00", " . ")).toBeUndefined();
    });

    it("behält Bilder mit Nachweis", () => {
      expect(bild("2027-01-11T00:00:00+01:00", "Sven Brandt")).toBe("https://example.org/a.jpg");
    });
  });

  it("liefert ohne Bild und ohne brauchbare URL kein Bild", () => {
    expect(toFeature(cdEvent({}), 2725).properties.image).toBeUndefined();
    expect(toFeature(cdEvent({ image: null }), 2725).properties.image).toBeUndefined();
    expect(
      toFeature(cdEvent({ image: { span1: "/relativ/ohne/host.jpg" } }), 2725).properties.image
    ).toBeUndefined();
  });

  it("lässt leere Texte weg, statt leere Strings zu liefern", () => {
    const p = toFeature(
      cdEvent({ summary: "", description: "", price: "", contributor: "" }),
      2725
    ).properties;
    expect(p.summary).toBeUndefined();
    expect(p.descriptionHtml).toBeUndefined();
    expect(p.price).toBeUndefined();
    expect(p.contributor).toBeUndefined();
  });
});

describe("hasHighlightTag", () => {
  it("erkennt das Tag in der Zusammenfassung", () => {
    expect(hasHighlightTag("KAT: Highlight", undefined)).toBe(true);
  });

  it("erkennt das Tag in einer Komma-Liste", () => {
    expect(hasHighlightTag(undefined, "KAT: Blog, Highlight, Newsletter")).toBe(true);
  });

  it("erkennt das Tag auch in HTML", () => {
    expect(hasHighlightTag(undefined, "<p>Text</p><p>KAT: Highlight</p>")).toBe(true);
    expect(hasHighlightTag(undefined, "<p>KAT:&nbsp;Highlight</p>")).toBe(true);
  });

  it("ist unabhängig von Groß- und Kleinschreibung", () => {
    expect(hasHighlightTag("kat: highlight", undefined)).toBe(true);
    expect(hasHighlightTag("KAT: HIGHLIGHT", undefined)).toBe(true);
  });

  it("erkennt kein Highlight, wenn nur andere Tags gesetzt sind", () => {
    expect(hasHighlightTag("KAT: Blog, Newsletter", undefined)).toBe(false);
  });

  it("erkennt kein Highlight in normalem Fließtext", () => {
    expect(hasHighlightTag(undefined, "Das Highlight des Jahres!")).toBe(false);
    expect(hasHighlightTag(undefined, "Siehe KAT: Blog — das Highlight kommt später")).toBe(false);
  });

  it("erkennt kein Highlight ohne Text", () => {
    expect(hasHighlightTag(undefined, undefined)).toBe(false);
    expect(hasHighlightTag("", "")).toBe(false);
  });
});

describe("Kategorien im Event", () => {
  it("traegt den kanonischen Namen, nicht die Schreibweise der Gemeinde", () => {
    // Die App vergleicht Filter-Chip und Kategorie über den Titel-String.
    const f = toFeature(
      {
        id: 1,
        title: "Jugendtreff",
        startDate: "2026-06-15T10:00:00+02:00",
        endDate: "2026-06-15T12:00:00+02:00",
        categories: [{ id: 9, title: "Kinder / Jugendliche", color: 3 }],
      } as never,
      2729
    );
    expect(f?.properties.categories[0].title).toBe("Kinder & Jugend");
  });

  it("laesst unbekannte Kategorien unveraendert", () => {
    const f = toFeature(
      {
        id: 2,
        title: "Yoga",
        startDate: "2026-06-15T10:00:00+02:00",
        endDate: "2026-06-15T12:00:00+02:00",
        categories: [{ id: 4, title: "Sela-Yoga", color: 1 }],
      } as never,
      2729
    );
    expect(f?.properties.categories[0].title).toBe("Sela-Yoga");
  });
});

describe("toFeature — Anzeige-Namen (neue Felder, alte bleiben)", () => {
  it("setzt titleShort und parishLabel, title und parish bleiben roh", () => {
    const f = toFeature(
      cdEvent({
        title: "Musikunterricht für Kinder (Blockflöte oder Klavier)",
        parishes: [{ id: 1, title: "KG  Nordhastedt" }],
      }),
      6572
    );
    expect(f.properties.title).toBe("Musikunterricht für Kinder (Blockflöte oder Klavier)");
    expect(f.properties.titleShort).toBe("Musikunterricht für Kinder");
    expect(f.properties.parish).toBe("KG  Nordhastedt");
    expect(f.properties.parishLabel).toBe("Nordhastedt");
    expect(f.properties.kirchspiel).toBe("Heide und Umgebung");
  });

  it("trägt Geistliche aus dem Titel unter Mitwirkung ein", () => {
    const f = toFeature(cdEvent({ title: "Christvesper, Pastor Dr. Hose", contributor: "" }), 2753);
    expect(f.properties.title).toBe("Christvesper, Pastor Dr. Hose");
    expect(f.properties.titleShort).toBe("Christvesper");
    expect(f.properties.contributor).toBe("Pastor Dr. Hose");
  });

  it("stellt sie vor vorhandene Mitwirkende und doppelt sie nicht", () => {
    const vorn = toFeature(cdEvent({ title: "Marktandacht, Pastor Jochen Hose", contributor: "Orgel: Praktikant Federico Pesaro" }), 2753);
    expect(vorn.properties.contributor).toBe("Pastor Jochen Hose, Orgel: Praktikant Federico Pesaro");
    const schonDa = toFeature(cdEvent({ title: "Marktandacht, Pastorin Katja Hose", contributor: "Pastorin Katja Hose, Orgel: Giulia Corvaglia" }), 2753);
    expect(schonDa.properties.contributor).toBe("Pastorin Katja Hose, Orgel: Giulia Corvaglia");
  });

  it("lässt die Felder weg, wenn nichts abweicht", () => {
    const f = toFeature(cdEvent({ parishes: [{ id: 1, title: "Hennstedt" }] }), 2725);
    expect(f.properties.titleShort).toBeUndefined();
    expect(f.properties.parishLabel).toBeUndefined();
    expect(f.properties.parishLabels).toBeUndefined();
  });

  it("liefert parishLabels nur bei mehreren Gemeinden mit Abweichung", () => {
    const f = toFeature(
      cdEvent({ parishes: [{ id: 1, title: "KG Heide" }, { id: 2, title: "Kirche Wesseln" }] }),
      6572
    );
    expect(f.properties.parishes).toEqual(["KG Heide", "Kirche Wesseln"]);
    expect(f.properties.parishLabels).toEqual(["Heide", "Wesseln"]);
    expect(f.properties.parishLabel).toBe("Heide");
  });
});
