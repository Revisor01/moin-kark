import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CdEvent } from "../src/churchdesk.js";
import type { OrgConfig } from "../src/orgs.js";
import { META_FIELDS } from "./meta-fields.js";

// Ohne Tokens und ohne Netz.
const fetchOrgEvents = vi.fn<(org: OrgConfig, from: Date, to: Date) => Promise<CdEvent[]>>();
const loadOrgs = vi.fn<() => OrgConfig[]>();
const missingOrgIds = vi.fn<() => number[]>();

vi.mock("../src/churchdesk.js", async (orig) => ({
  ...(await orig<typeof import("../src/churchdesk.js")>()),
  fetchOrgEvents: (...a: Parameters<typeof fetchOrgEvents>) => fetchOrgEvents(...a),
}));
vi.mock("../src/orgs.js", () => ({
  loadOrgs: () => loadOrgs(),
  missingOrgIds: () => missingOrgIds(),
}));

// Laufzeit-Ausschlüsse laufen echt, aber gegen ein Temp-Verzeichnis — nie ins Projekt.
const DATA_DIR = mkdtempSync(join(tmpdir(), "moinkark-aggregate-"));
process.env.DATA_DIR = DATA_DIR;
const { loadOverrides, setOverrides } = await import("../src/locations.js");
const { buildFeatureCollection, extractCategories, EXCLUDED_CATEGORIES } = await import(
  "../src/aggregate.js"
);
const { fmtDate } = await import("../src/churchdesk.js");
afterAll(() => rmSync(DATA_DIR, { recursive: true, force: true }));

function cdEvent(over: Partial<CdEvent> = {}): CdEvent {
  return {
    id: 1,
    title: "Gottesdienst",
    startDate: "2026-06-15T08:00:00Z",
    endDate: "2026-06-15T09:00:00Z",
    ...over,
  };
}

const FROM = new Date("2026-06-15T00:00:00Z");
const TO = new Date("2026-08-14T00:00:00Z");

/** Bildet die Orgs mit ihren Events ab; ungenannte fallen aus, `missing` haben kein Token. */
function withOrgs(map: Record<number, CdEvent[] | Error>, missing: number[] = []) {
  loadOrgs.mockReturnValue(
    Object.keys(map).map((id) => ({ id: Number(id), token: "test" }))
  );
  missingOrgIds.mockReturnValue(missing);
  fetchOrgEvents.mockImplementation(async (org) => {
    const v = map[org.id];
    if (v instanceof Error) throw v;
    return v;
  });
}

beforeEach(() => {
  fetchOrgEvents.mockReset();
  loadOrgs.mockReset();
  missingOrgIds.mockReset();
});
afterEach(() => vi.restoreAllMocks());

describe("buildFeatureCollection", () => {
  it("baut eine FeatureCollection mit Meta-Angaben", async () => {
    withOrgs({
      2729: [cdEvent({ id: 1, locationObj: { latitude: 54.13, longitude: 8.86 } })],
      2725: [cdEvent({ id: 2, parishes: [{ id: 1, title: "Hennstedt" }] })],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.type).toBe("FeatureCollection");
    expect(fc.features).toHaveLength(2);
    expect(fc.meta).toMatchObject({
      total: 2,
      withEventCoords: 1,
      withFallbackCoords: 1,
      orgsOk: 2,
      orgsFailed: 0,
      orgsFailedIds: [],
      orgsConfigured: 2,
      orgsMissing: 0,
      from: FROM.toISOString(),
      to: TO.toISOString(),
    });
  });

  it("lässt Krippenspielproben, Besprechungen und doppelt geführte Termine weg", async () => {
    const parishes = [{ id: 1, title: "St. Michaelisdonn" }];
    withOrgs({
      2720: [cdEvent({ id: 1, title: "Christvesper", parishes }), cdEvent({ id: 2, title: "Krippenspielprobe" })],
      2936: [cdEvent({ id: 3, title: "Christvesper", parishes })],
      2753: [cdEvent({ id: 4, title: "Runde", categories: [{ id: 1, title: "Mitarbeiterbesprechung", color: 1 }] })],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id)).toEqual([3]);
    expect(fc.meta?.total).toBe(1);
  });

  it("liefert genau die Meta-Felder, die die Doku beschreibt", async () => {
    withOrgs({ 2729: [cdEvent({ id: 1 })] });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(Object.keys(fc.meta!).sort()).toEqual(META_FIELDS);
  });

  it("nennt das Abfragefenster als Berliner Kalendertage", async () => {
    // ChurchDesk bekommt Kalendertage, und die entscheiden über Termine von heute früh.
    withOrgs({ 2729: [cdEvent({ id: 1 })] });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.meta?.windowFrom).toBe(fmtDate(FROM));
    expect(fc.meta?.windowTo).toBe(fmtDate(TO));
    expect(fc.meta?.windowFrom).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("dedupliziert dasselbe Event über mehrere Organisationen", async () => {
    // Ein Termin, den Kirchspiel und Einzelgemeinde beide führen.
    withOrgs({ 2725: [cdEvent({ id: 42 })], 2619: [cdEvent({ id: 42 })] });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features).toHaveLength(1);
    expect(fc.meta?.total).toBe(1);
  });

  it("lässt bei Doppelungen die spezifischere Organisation gewinnen", async () => {
    // Einzelgemeinde (Meldorf) ist spezifischer als Kirchspiel und Dach.
    withOrgs({
      2596: [cdEvent({ id: 42 })],
      2725: [cdEvent({ id: 42 })],
      2619: [cdEvent({ id: 42 })],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0].properties.orgId).toBe(2619);
    expect(fc.features[0].properties.orgName).toBe("Meldorf");
  });

  it("liefert die Events der erreichbaren Organisationen weiter, wenn eine ausfällt", async () => {
    // Ein abgelaufener Einzeltoken darf nicht den ganzen Feed kippen.
    withOrgs({
      2729: [cdEvent({ id: 1 })],
      2940: new Error("ChurchDesk 2940 HTTP 401"),
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features).toHaveLength(1);
    expect(fc.meta?.orgsOk).toBe(1);
    expect(fc.meta?.orgsFailed).toBe(1);
  });

  it("behält die letzten Termine einer Organisation, bis sie wieder antwortet", async () => {
    const alt = [
      cdEvent({ id: 11, title: "Vorbei" }),
      cdEvent({ id: 12, startDate: "2026-06-20T08:00:00Z", endDate: "2026-06-20T09:00:00Z" }),
    ];
    const ids = (fc: Awaited<ReturnType<typeof buildFeatureCollection>>) =>
      fc.features.map((f) => f.properties.id).sort();

    withOrgs({ 2729: [cdEvent({ id: 1 })], 2753: alt });
    expect(ids(await buildFeatureCollection(FROM, TO))).toEqual([1, 11, 12]);

    withOrgs({ 2729: [cdEvent({ id: 1 })], 2753: new Error("ChurchDesk weg") });
    const gestoert = await buildFeatureCollection(FROM, TO);
    expect(ids(gestoert)).toEqual([1, 11, 12]);
    // Der Ausfall bleibt sichtbar, damit App und Überwachung ihn kennen.
    expect(gestoert.meta).toMatchObject({ orgsOk: 1, orgsFailed: 1, orgsFailedIds: [2753] });

    // Tags darauf fällt der vergangene Termin heraus, der kommende bleibt.
    const naechsterTag = await buildFeatureCollection(new Date("2026-06-16T00:00:00Z"), TO);
    expect(ids(naechsterTag)).toEqual([1, 12]);

    // Eine echte leere Antwort gilt wieder.
    withOrgs({ 2729: [cdEvent({ id: 1 })], 2753: [] });
    expect(ids(await buildFeatureCollection(FROM, TO))).toEqual([1]);
  });

  it("nennt die IDs der ausgefallenen Organisationen", async () => {
    // Ohne die IDs hielte die App alle Termine einer fehlenden Gemeinde für abgesagt.
    withOrgs({
      2729: [cdEvent({ id: 1 })],
      2725: new Error("ChurchDesk 2725 HTTP 401"),
      2619: new Error("ChurchDesk 2619 HTTP 500"),
    });
    const fc = await buildFeatureCollection(FROM, TO);
    // In der Reihenfolge der konfigurierten Orgs (hier: aufsteigend).
    expect(fc.meta?.orgsFailedIds).toEqual([2619, 2725]);
    expect(fc.meta?.orgsFailed).toBe(2);
  });

  it("zählt Organisationen ohne Token als fehlend, nicht als erreicht", async () => {
    // Eine verlorene Token-Zeile muss in den Zahlen auftauchen.
    withOrgs({ 2729: [cdEvent({ id: 1 })], 2725: [cdEvent({ id: 2 })] }, [2596]);
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.meta).toMatchObject({
      orgsOk: 2,
      orgsFailed: 0,
      orgsConfigured: 2,
      orgsMissing: 1,
    });
  });

  it("überspringt ein kaputtes Event, statt den ganzen Refresh zu kippen", async () => {
    // Ein kaputtes Event darf den Refresh der anderen 13 nicht kippen.
    const kaputt = cdEvent({
      id: 2,
      categories: [{ id: 5, title: null as unknown as string, color: 1 }],
    });
    withOrgs({
      2729: [cdEvent({ id: 1 }), kaputt, cdEvent({ id: 3 })],
      2725: [cdEvent({ id: 4 })],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id).sort()).toEqual([1, 3, 4]);
    expect(fc.meta?.orgsOk).toBe(2);
    expect(fc.meta?.orgsFailed).toBe(0);
  });

  it("wirft beim Totalausfall, statt eine leere Sammlung zu liefern", async () => {
    // Leer würde den Bestand auf allen Geräten ersetzen.
    withOrgs({
      2729: new Error("ChurchDesk weg"),
      2725: new Error("ChurchDesk weg"),
    });
    await expect(buildFeatureCollection(FROM, TO)).rejects.toThrow(
      /Alle 2 Org-Fetches fehlgeschlagen/
    );
  });

  it("nimmt nicht-öffentliche Kategorien aus dem Feed", async () => {
    withOrgs({
      2729: [
        cdEvent({ id: 1, categories: [{ id: 1, title: "Gottesdienst", color: 1 }] }),
        cdEvent({ id: 2, categories: [{ id: 2, title: "Externe Buchung", color: 2 }] }),
        cdEvent({ id: 3, categories: [{ id: 3, title: "Kirchengemeinderatssitzung", color: 3 }] }),
        cdEvent({ id: 4, categories: [{ id: 4, title: "Konfirmanden", color: 4 }] }),
      ],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id)).toEqual([1]);
  });

  it("nimmt Konfirmanden-Termine in jeder Schreibweise der Kategorie heraus", async () => {
    const schreibweisen = [
      "Konfirmand:innen",
      "Konfirmand*innen",
      "Konfirmand_innen",
      "Konfirmand/innen",
      "KonfirmandInnen",
      "Konfirmandinnen und Konfirmanden",
      "Konfirmandenunterricht",
      "Konfirmandenarbeit",
      "Konfis",
    ];
    withOrgs({
      2729: [
        ...schreibweisen.map((title, i) =>
          cdEvent({ id: i + 1, title: "Konfisamstag", categories: [{ id: i + 1, title, color: 4 }] })
        ),
        cdEvent({ id: 100, categories: [{ id: 100, title: "Gottesdienst", color: 1 }] }),
      ],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id)).toEqual([100]);
  });

  it("lässt Konfi-Termine unter einer öffentlichen Kategorie im Feed", async () => {
    withOrgs({
      2729: [
        cdEvent({
          id: 1,
          title: "Vorstellungsgottesdienst der Konfirmanden",
          categories: [{ id: 1, title: "Kinder & Jugend", color: 2 }],
        }),
      ],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id)).toEqual([1]);
  });

  it("schließt Kategorien unabhängig von Schreibweise und Leerzeichen aus", async () => {
    withOrgs({
      2729: [cdEvent({ id: 1, categories: [{ id: 1, title: "  EXTERNE Buchung  ", color: 1 }] })],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features).toHaveLength(0);
  });

  it("schließt auch bei doppelten Leerzeichen im Kategorienamen aus", async () => {
    // ChurchDesk liefert solche Namen wirklich („St. Remigius-Kirche  Albersdorf").
    withOrgs({
      2729: [cdEvent({ id: 1, categories: [{ id: 1, title: "Externe  Buchung", color: 1 }] })],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features).toHaveLength(0);
  });

  it("wendet einen über /admin gepflegten Ausschluss auch auf Namen mit doppelten Leerzeichen an", async () => {
    // Gespeichert normalisiert, verglichen mit derselben Normalisierung.
    loadOverrides();
    setOverrides({ locations: {}, titles: [], categories: ["Probe  Kategorie"], highlights: [] });
    withOrgs({
      2729: [
        cdEvent({ id: 1, categories: [{ id: 1, title: "Probe  Kategorie", color: 1 }] }),
        cdEvent({ id: 2, categories: [{ id: 2, title: "Probe Kategorie", color: 2 }] }),
        cdEvent({ id: 3, categories: [{ id: 3, title: "Gottesdienst", color: 3 }] }),
      ],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id)).toEqual([3]);
  });

  it("nimmt ein Event schon dann heraus, wenn eine seiner Kategorien ausgeschlossen ist", async () => {
    withOrgs({
      2729: [
        cdEvent({
          id: 1,
          categories: [
            { id: 1, title: "Gottesdienst", color: 1 },
            { id: 2, title: "Interne Veranstaltungen", color: 2 },
          ],
        }),
      ],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features).toHaveLength(0);
  });

  it("hält die feste Ausschlussliste fest", async () => {
    expect([...EXCLUDED_CATEGORIES].sort()).toEqual([
      "amtshandlungen -intern-",
      "externe buchung",
      "interne veranstaltungen",
      "kirchengemeinderatssitzung",
      "konfirmand*innen",
      "konfirmand/innen",
      "konfirmand:innen",
      "konfirmand_innen",
      "konfirmanden",
      "konfirmandenarbeit",
      "konfirmandenunterricht",
      "konfirmandinnen",
      "konfirmandinnen und konfirmanden",
      "konfis",
      "mitarbeiterbesprechung",
    ]);
  });
});

describe("extractCategories", () => {
  const fc = (titel: string[][]) => ({
    type: "FeatureCollection" as const,
    features: titel.map((ts, i) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [9, 54] as [number, number] },
      properties: {
        id: i,
        title: "T",
        startUtc: "2026-06-15T08:00:00Z",
        endUtc: "2026-06-15T09:00:00Z",
        allDay: false,
        showEndtime: true,
        categories: ts.map((t, j) => ({ id: j, title: t, color: j })),
        kirchspiel: "West",
        orgId: 2729,
        orgName: "Kirchspiel West",
        coordSource: "event" as const,
      },
    })),
  });

  it("fasst dieselbe Kategorie über verschiedene Schreibweisen zusammen", async () => {
    // Jede Organisation vergibt eigene IDs und Schreibweisen für denselben Namen.
    const cats = extractCategories(fc([["Gottesdienst"], [" gottesdienst "], ["GOTTESDIENST"]]));
    expect(cats).toHaveLength(1);
    expect(cats[0].title).toBe("Gottesdienst");
    expect(cats[0].count).toBe(3);
  });

  it("fasst Schreibweisen mit doppelten Leerzeichen mit der einfachen zusammen", async () => {
    const cats = extractCategories(fc([["Kinder & Familie"], ["Kinder  &  Familie"]]));
    expect(cats).toHaveLength(1);
    // Die App vergleicht Filter-Chip und Kategorie über diesen String.
    expect(cats[0].title).toBe("Kinder & Familie");
    expect(cats[0].count).toBe(2);
  });

  it("sortiert nach Häufigkeit, bei Gleichstand alphabetisch", async () => {
    const cats = extractCategories(
      fc([["Konzert"], ["Gottesdienst"], ["Gottesdienst"], ["Andacht"]])
    );
    expect(cats.map((c) => [c.title, c.count])).toEqual([
      ["Gottesdienst", 2],
      ["Andacht", 1],
      ["Konzert", 1],
    ]);
  });

  it("liefert für einen leeren Feed eine leere Liste", async () => {
    expect(extractCategories(fc([]))).toEqual([]);
  });
});

describe("Tipps", () => {
  it("kennzeichnet im Feed je Gemeinde nur den nächsten", async () => {
    const tipp = (id: number, day: string) =>
      cdEvent({ id, summary: "KAT: Highlight", startDate: `${day}T08:00:00Z`, endDate: `${day}T09:00:00Z`, parishes: [{ id: 1, title: "Meldorf" }] });
    withOrgs({ 2729: [tipp(2, "2026-06-20"), tipp(1, "2026-06-18")] });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => [f.properties.id, f.properties.highlight])).toEqual([[2, undefined], [1, true]]);
  });
});

describe("öffentliche Termine in internen Kategorien", () => {
  it("zeigt den Adventskalender trotz „Externe Buchung“, andere Buchungen nicht", async () => {
    const extern = [{ id: 5, title: "Externe Buchung", color: 1 }];
    withOrgs({
      2729: [
        cdEvent({ id: 1, title: "Lebendiger Adventskalender im Tunnel", categories: extern }),
        cdEvent({ id: 2, title: "SSV Süderholm", categories: extern }),
      ],
    });
    const fc = await buildFeatureCollection(FROM, TO);
    expect(fc.features.map((f) => f.properties.id)).toEqual([1]);
    expect(fc.features[0]!.properties.categories.map((c) => c.title)).toEqual(["Treffpunkt"]);
  });
});
