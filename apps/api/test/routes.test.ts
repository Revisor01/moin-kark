import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EventFeature, EventFeatureCollection } from "@moinkark/shared";

// Ohne Netz und Tokens; nur die Aggregation ist ersetzt.
const buildFeatureCollection = vi.fn<(from: Date, to: Date) => Promise<EventFeatureCollection>>();

vi.mock("../src/aggregate.js", async (orig) => ({
  ...(await orig<typeof import("../src/aggregate.js")>()),
  buildFeatureCollection: (from: Date, to: Date) => buildFeatureCollection(from, to),
}));

// Lang genug für die Mindestlänge — ein kurzes Token schaltet /admin ab (s. unten).
const ADMIN_TOKEN = "geheim-fuer-den-test-und-lang-genug";
process.env.ADMIN_TOKEN = ADMIN_TOKEN;
const ADMIN = { Authorization: `Bearer ${ADMIN_TOKEN}` };

// Die Overrides-Datei liegt in einem Temp-Verzeichnis, nie im Projekt.
const DATA_DIR = mkdtempSync(join(tmpdir(), "moinkark-routes-"));
const OVERRIDES_FILE = join(DATA_DIR, "location-overrides.json");
process.env.DATA_DIR = DATA_DIR;
afterAll(() => {
  chmodSync(DATA_DIR, 0o755);
  rmSync(DATA_DIR, { recursive: true, force: true });
});
// chmod hält root nicht auf — dort ist der Schreibfehler nicht nachstellbar.
const isRoot = process.getuid?.() === 0;

const { fmtDate } = await import("../src/churchdesk.js");

// Frische Instanz je Test, sonst erbt jeder über den Mitternachts-Rückfall die Daten des vorigen.
let app: Awaited<typeof import("../src/index.js")>["app"];

async function frischeApp(): Promise<void> {
  vi.resetModules();
  ({ app } = await import("../src/index.js"));
}

function feature(over: Partial<EventFeature["properties"]> = {}): EventFeature {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [8.861245, 54.129605] },
    properties: {
      id: 1,
      title: "Gottesdienst",
      startUtc: "2026-06-15T08:00:00Z",
      endUtc: "2026-06-15T09:00:00Z",
      allDay: false,
      showEndtime: true,
      categories: [{ id: 1, title: "Gottesdienst", color: 1 }],
      parish: "Büsum",
      kirchspiel: "West",
      orgId: 2729,
      orgName: "Kirchspiel West",
      locationName: "St. Clemens",
      coordSource: "event",
      ...over,
    },
  };
}

function collection(features: EventFeature[], meta: Partial<NonNullable<EventFeatureCollection["meta"]>> = {}): EventFeatureCollection {
  const withEventCoords = features.filter((f) => f.properties.coordSource === "event").length;
  return {
    type: "FeatureCollection",
    features,
    meta: {
      generatedAt: "2026-06-15T06:00:00.000Z",
      from: "2026-06-15T00:00:00.000Z",
      to: "2026-08-14T00:00:00.000Z",
      total: features.length,
      withEventCoords,
      withFallbackCoords: features.length - withEventCoords,
      orgsOk: 14,
      orgsFailed: 0,
      orgsFailedIds: [],
      orgsConfigured: 14,
      orgsMissing: 0,
      windowFrom: "2026-06-15",
      windowTo: "2026-08-14",
      ...meta,
    },
  };
}

const TESTZEIT = "2026-06-15T06:00:00Z";

/** Rückt die Testuhr vor — der Cache-Schlüssel entsteht aus dem Berliner Kalendertag. */
function tageVor(tage: number): void {
  vi.setSystemTime(new Date(Date.now() + tage * 86400_000));
}

/** Kennung eines Datenstands aus frischer Instanz, ohne Cache-Rückfall. */
async function kennung(fc: EventFeatureCollection): Promise<string> {
  await frischeApp();
  buildFeatureCollection.mockResolvedValue(fc);
  const res = await app.request("/version.json");
  expect(res.status).toBe(200);
  return ((await res.json()) as { version: string }).version;
}

beforeEach(async () => {
  buildFeatureCollection.mockReset();
  vi.setSystemTime(new Date(TESTZEIT));
  chmodSync(DATA_DIR, 0o755);
  for (const f of [OVERRIDES_FILE, `${OVERRIDES_FILE}.bak`, `${OVERRIDES_FILE}.tmp`])
    if (existsSync(f)) rmSync(f);
  await frischeApp();
});
afterEach(() => vi.useRealTimers());

describe("GET /events.geojson", () => {
  it("liefert gültiges GeoJSON mit den Feldern, die die App liest", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const res = await app.request("/events.geojson");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);

    const body = (await res.json()) as EventFeatureCollection;
    // Antwortform ist ein Vertrag gegenüber den Apps auf den Geräten.
    expect(body.type).toBe("FeatureCollection");
    expect(Array.isArray(body.features)).toBe(true);
    expect(body.features).toHaveLength(1);

    const f = body.features[0];
    expect(f.type).toBe("Feature");
    expect(f.geometry.type).toBe("Point");
    expect(f.geometry.coordinates).toEqual([8.861245, 54.129605]);
    expect(f.properties.id).toBe(1);
    expect(f.properties.title).toBe("Gottesdienst");
    expect(f.properties.startUtc).toBe("2026-06-15T08:00:00Z");
    expect(f.properties.kirchspiel).toBe("West");
    expect(f.properties.orgName).toBe("Kirchspiel West");
    expect(f.properties.coordSource).toBe("event");
  });

  it("liefert für jedes Feature Koordinaten in gültigen Grenzen", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([
        feature({ id: 1 }),
        { ...feature({ id: 2, coordSource: "fallback" }), geometry: { type: "Point", coordinates: [9.074945, 54.090562] } },
      ])
    );
    const body = (await (await app.request("/events.geojson")).json()) as EventFeatureCollection;
    for (const f of body.features) {
      const [lng, lat] = f.geometry.coordinates;
      expect(lng).toBeGreaterThanOrEqual(-180);
      expect(lng).toBeLessThanOrEqual(180);
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
      // 0/0 darf nie im Feed landen — das ist der Nullpunkt im Golf von Guinea.
      expect(lng === 0 && lat === 0).toBe(false);
    }
  });

  it("antwortet mit 500 und festem Text, wenn gar keine Daten geladen werden können", async () => {
    // Interna gehören ins Log.
    buildFeatureCollection.mockRejectedValue(
      new Error("[orgs] Keine ChurchDesk-Tokens konfiguriert. Setze CD_TOKEN_<orgId> in der Umgebung (.env).")
    );
    const res = await app.request("/events.geojson");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Datenstand nicht verfügbar." });
  });

  it("liefert eine leere Feature-Liste als Array, nicht als Objekt", async () => {
    // Die Apps auf den Geräten rufen .filter()/.map() auf features.
    buildFeatureCollection.mockResolvedValue(collection([]));
    const body = (await (await app.request("/events.geojson")).json()) as EventFeatureCollection;
    expect(body.features).toEqual([]);
  });

  it("liefert nach Mitternacht den Vortagesstand, wenn ChurchDesk gerade ausfällt", async () => {
    // Ein 500 leerte auf allen Geräten die Karte.
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 7, title: "Abendsegen" })]));
    expect((await app.request("/events.geojson")).status).toBe(200);

    tageVor(1);
    buildFeatureCollection.mockRejectedValue(new Error("ChurchDesk weg"));
    const res = await app.request("/events.geojson");
    expect(res.status).toBe(200);
    const body = (await res.json()) as EventFeatureCollection;
    expect(body.features.map((f) => f.properties.id)).toEqual([7]);
    // Der neue Tag wurde trotzdem im Hintergrund angefragt.
    await vi.waitFor(() => expect(buildFeatureCollection).toHaveBeenCalledTimes(2));
  });

  it("fragt ChurchDesk immer genau 60 Kalendertage ab — auch über die Zeitumstellung", async () => {
    // 2.10.2026 00:30 Berlin: 60 × 24 h landeten bei 59 Tagen.
    vi.setSystemTime(new Date("2026-10-01T22:30:00Z"));
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    await app.request("/events.geojson");

    expect(buildFeatureCollection).toHaveBeenCalledTimes(1);
    const [from, to] = buildFeatureCollection.mock.calls[0];
    expect(fmtDate(from)).toBe("2026-10-02");
    expect(fmtDate(to)).toBe("2026-12-01");
  });
});

describe("Bedingte Anfragen und Zwischenspeichern", () => {
  it.each(["/events.geojson", "/categories.json", "/version.json"])(
    "%s trägt ETag und Cache-Control",
    async (pfad) => {
      buildFeatureCollection.mockResolvedValue(collection([feature()]));
      const res = await app.request(pfad);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("public, max-age=60");
      expect(res.headers.get("etag")).toMatch(/^W\/"[0-9a-f]{16}"$/);
    }
  );

  it("antwortet mit 304 ohne Inhalt, wenn der Client den Stand schon hat", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const erste = await app.request("/events.geojson");
    const etag = erste.headers.get("etag")!;

    const res = await app.request("/events.geojson", { headers: { "If-None-Match": etag } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe("");
    expect(res.headers.get("etag")).toBe(etag);
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
  });

  it("nimmt auch die komprimierte (schwache) Kennung und Listen an", async () => {
    // Nach gzip schickt der Client W/"…" zurück, oft mit älteren.
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const etag = (await app.request("/version.json")).headers.get("etag")!;
    const stark = etag.replace(/^W\//, "");
    const res = await app.request("/version.json", {
      headers: { "If-None-Match": `"veraltet", ${stark}` },
    });
    expect(res.status).toBe(304);
  });

  it("liefert den vollen Feed, sobald sich der Stand geändert hat", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ title: "Andacht" })]));
    const etag = (await app.request("/events.geojson")).headers.get("etag")!;

    // Nächster Tag, neuer Stand — die alte Kennung passt nicht mehr.
    tageVor(1);
    buildFeatureCollection.mockResolvedValue(collection([feature({ title: "Andacht (fällt aus)" })]));
    await vi.waitFor(async () => {
      const res = await app.request("/events.geojson", { headers: { "If-None-Match": etag } });
      expect(res.status).toBe(200);
      expect(res.headers.get("etag")).not.toBe(etag);
    });
  });

  it("gibt bei einer Kennung eines anderen Stands 200 mit Inhalt", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const res = await app.request("/events.geojson", {
      headers: { "If-None-Match": 'W/"0000000000000000"' },
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as EventFeatureCollection).features).toHaveLength(1);
  });
});

describe("GET /categories.json", () => {
  it("liefert ein Array mit Titel, Farbe und Anzahl", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([
        feature({ id: 1, categories: [{ id: 1, title: "Gottesdienst", color: 1 }] }),
        feature({ id: 2, categories: [{ id: 9, title: "gottesdienst", color: 1 }] }),
        feature({ id: 3, categories: [{ id: 2, title: "Konzert", color: 4 }] }),
      ])
    );
    const res = await app.request("/categories.json");
    expect(res.status).toBe(200);

    const body = (await res.json()) as { title: string; color: number; count: number }[];
    // Antwortform ist ein Vertrag: ein Array, kein Objekt.
    expect(Array.isArray(body)).toBe(true);
    expect(body).toEqual([
      { title: "Gottesdienst", color: 1, count: 2 },
      { title: "Konzert", color: 4, count: 1 },
    ]);
  });

  it("antwortet mit 500 und festem Text, wenn gar keine Daten geladen werden können", async () => {
    buildFeatureCollection.mockRejectedValue(new Error("ChurchDesk weg"));
    const res = await app.request("/categories.json");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Datenstand nicht verfügbar." });
  });
});

describe("GET /version.json", () => {
  it("liefert Kennung und Anzahl", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const res = await app.request("/version.json");
    expect(res.status).toBe(200);

    const body = (await res.json()) as { version: string; count: number };
    expect(body.count).toBe(1);
    expect(body.version).toMatch(/^[0-9a-f]{16}$/);
  });

  it("hält die Kennung stabil, wenn sich nur die Reihenfolge ändert", async () => {
    // Sonst lüde jedes Gerät ~700 KB, nur weil ChurchDesk anders sortiert hat.
    const a = feature({ id: 1, title: "Andacht" });
    const b = feature({ id: 2, title: "Konzert" });
    expect(await kennung(collection([b, a]))).toBe(await kennung(collection([a, b])));
  });

  it("ändert die Kennung, wenn sich ein Titel ändert", async () => {
    const erste = await kennung(collection([feature({ title: "Andacht" })]));
    const zweite = await kennung(collection([feature({ title: "Andacht (fällt aus)" })]));
    expect(zweite).not.toBe(erste);
  });

  it("ändert die Kennung, wenn ein Highlight gesetzt wird", async () => {
    const erste = await kennung(collection([feature()]));
    const zweite = await kennung(collection([feature({ highlight: true })]));
    expect(zweite).not.toBe(erste);
  });

  // Alles Sichtbare und Filterbare muss die Kennung ändern.
  it.each<[string, Partial<EventFeature["properties"]>]>([
    ["allDay", { allDay: true }],
    ["showEndtime", { showEndtime: false }],
    ["contributor", { contributor: "Pastorin Petersen" }],
    ["city", { city: "Büsum" }],
    ["zipcode", { zipcode: "25761" }],
    ["parishes", { parishes: ["Büsum", "Urlauberseelsorge"] }],
  ])("ändert die Kennung, wenn sich %s ändert", async (_feld, aenderung) => {
    const erste = await kennung(collection([feature()]));
    const zweite = await kennung(collection([feature(aenderung)]));
    expect(zweite).not.toBe(erste);
  });

  it("antwortet mit 500 und festem Text, wenn gar keine Daten geladen werden können", async () => {
    buildFeatureCollection.mockRejectedValue(new Error("ChurchDesk weg"));
    const res = await app.request("/version.json");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Datenstand nicht verfügbar." });
  });
});

describe("GET /healthz und /status.json", () => {
  it("meldet ok mit 200, wenn alle Organisationen geantwortet haben", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    await app.request("/events.geojson"); // Datenstand füllen

    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "ok",
      events: 1,
      orgsOk: 14,
      orgsFailed: 0,
      generatedAt: "2026-06-15T06:00:00.000Z",
      cacheAgeSeconds: 0,
    });
  });

  it("meldet degraded mit 200, wenn eine Organisation ausgefallen ist", async () => {
    // Sichtbar, aber nicht ungesund.
    buildFeatureCollection.mockResolvedValue(
      collection([feature()], { orgsOk: 13, orgsFailed: 1 })
    );
    await app.request("/events.geojson");

    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "degraded", orgsOk: 13, orgsFailed: 1 });
  });

  it("meldet degraded, wenn für eine Organisation kein Token gesetzt ist", async () => {
    // Orgs ohne Token zählen weder als ok noch als ausgefallen.
    buildFeatureCollection.mockResolvedValue(
      collection([feature()], { orgsOk: 13, orgsFailed: 0, orgsConfigured: 13, orgsMissing: 1 })
    );
    await app.request("/events.geojson");

    const res = await app.request("/healthz");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      status: "degraded",
      orgsOk: 13,
      orgsFailed: 0,
      orgsConfigured: 13,
      orgsMissing: 1,
    });
  });

  it("meldet stale mit 503, wenn der Datenstand zu alt ist", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    await app.request("/events.geojson");

    // Zwei ausgefallene Abrufe sind noch kein Alarm.
    vi.setSystemTime(Date.now() + 14 * 60_000);
    expect((await app.request("/healthz")).status).toBe(200);

    vi.setSystemTime(Date.now() + 2 * 60_000);
    const res = await app.request("/healthz");
    expect(res.status).toBe(503);
    expect(((await res.json()) as { status: string }).status).toBe("stale");
  });

  it("liefert unter /status.json dieselbe Lage plus die Fallback-Orte", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([
        feature({ id: 1, coordSource: "event" }),
        feature({ id: 2, coordSource: "fallback", locationName: "Gemeindehaus", title: "Chor" }),
        feature({ id: 3, coordSource: "fallback", locationName: "Gemeindehaus", title: "Andacht" }),
        feature({ id: 4, coordSource: "fallback", locationName: undefined, parish: "Lunden", title: "Treff" }),
      ])
    );
    await app.request("/events.geojson");

    const res = await app.request("/status.json");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      events: number;
      withEventCoords: number;
      fallback: { name: string; count: number; titles: string[] }[];
    };
    expect(body).toMatchObject({ status: "ok", events: 4, withEventCoords: 1 });
    // Nach Häufigkeit sortiert, mit den Titeln zur Einordnung.
    expect(body.fallback).toEqual([
      { name: "Gemeindehaus", count: 2, titles: ["Chor", "Andacht"] },
      { name: "(kein Ortsname) — Lunden", count: 1, titles: ["Treff"] },
    ]);
  });
});

describe("Betriebsseiten und Suchmaschinen", () => {
  it.each(["/admin", "/status", "/status.json", "/admin/api/locations"])(
    "%s verbietet die Aufnahme in Suchmaschinen",
    async (path) => {
      const res = await app.request(path);
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  );

  it.each(["/admin", "/status"])("%s trägt die Angabe auch in der Seite", async (path) => {
    const html = await (await app.request(path)).text();
    expect(html).toContain('<meta name="robots" content="noindex,nofollow">');
  });

  it.each(["/", "/events.geojson", "/event/1"])(
    "%s bleibt für Suchmaschinen offen",
    async (path) => {
      const res = await app.request(path);
      expect(res.headers.get("x-robots-tag")).toBeNull();
    }
  );
});

describe("GET /", () => {
  // Daran erkennt der Deploy das neue Image.
  const saved = process.env.GIT_SHA;
  afterEach(() => {
    if (saved === undefined) delete process.env.GIT_SHA;
    else process.env.GIT_SHA = saved;
  });

  it("nennt Dienst, Zustand und den gebauten Commit", async () => {
    process.env.GIT_SHA = "0c3969c4d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6";
    const res = await app.request("/");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      service: "moinkark-api",
      status: "ok",
      revision: "0c3969c4d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6",
    });
  });

  it("meldet „unknown“, wenn kein Commit mitgegeben wurde (lokaler Start)", async () => {
    delete process.env.GIT_SHA;
    const res = await app.request("/");
    expect(await res.json()).toEqual({ service: "moinkark-api", status: "ok", revision: "unknown" });
  });
});

describe("Admin-Routen", () => {
  it("weist Zugriffe ohne Token ab", async () => {
    const res = await app.request("/admin/api/locations");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });

  it("weist ein falsches Token ab", async () => {
    const res = await app.request("/admin/api/locations", {
      headers: { Authorization: "Bearer falsch" },
    });
    expect(res.status).toBe(401);
  });

  it("lässt das richtige Token durch", async () => {
    const res = await app.request("/admin/api/locations", { headers: ADMIN });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      static: { excludedCategories: string[] };
      overrides: { locations: object; titles: unknown[]; categories: string[]; highlights: number[] };
    };
    expect(body.static.excludedCategories).toContain("externe buchung");
    expect(body.overrides).toMatchObject({
      locations: {},
      titles: [],
      categories: [],
      highlights: [],
    });
  });

  it("weist auch die Highlight-Route ohne Token ab", async () => {
    const res = await app.request("/admin/api/highlights");
    expect(res.status).toBe(401);
  });

  // Das Feld lässt die Oberfläche den Sperr-Banner verbergen.
  it("meldet im Normalfall keinen Ladefehler der Korrekturen", async () => {
    const res = await app.request("/admin/api/locations", { headers: ADMIN });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { loadError: string | null };
    expect(body.loadError).toBeNull();
  });

  it("schaltet /admin ab, wenn das Token zu kurz ist", async () => {
    process.env.ADMIN_TOKEN = "kurz";
    try {
      await frischeApp();
      const res = await app.request("/admin/api/locations", {
        headers: { Authorization: "Bearer kurz" },
      });
      expect(res.status).toBe(503);
    } finally {
      process.env.ADMIN_TOKEN = ADMIN_TOKEN;
    }
  });

  it("nimmt ein Token mit genau der Mindestlänge an", async () => {
    process.env.ADMIN_TOKEN = "x".repeat(24);
    try {
      await frischeApp();
      const res = await app.request("/admin/api/locations", {
        headers: { Authorization: `Bearer ${"x".repeat(24)}` },
      });
      expect(res.status).toBe(200);
    } finally {
      process.env.ADMIN_TOKEN = ADMIN_TOKEN;
    }
  });

  it("sperrt eine Adresse nach zehn Fehlversuchen für eine Minute", async () => {
    const versuch = (token: string) =>
      app.request("/admin/api/locations", {
        headers: { Authorization: `Bearer ${token}`, "X-Real-IP": "203.0.113.7" },
      });
    for (let i = 0; i < 10; i++) expect((await versuch(`falsch-${i}`)).status).toBe(401);

    // Ab jetzt zählt nicht mehr, ob das Token stimmt — auch das richtige wartet.
    const gesperrt = await versuch("falsch-10");
    expect(gesperrt.status).toBe(429);
    expect(await gesperrt.json()).toEqual({
      error: "Zu viele Fehlversuche — bitte eine Minute warten.",
    });
    expect((await versuch(ADMIN_TOKEN)).status).toBe(429);

    // Eine andere Adresse ist nicht betroffen.
    const andere = await app.request("/admin/api/locations", {
      headers: { ...ADMIN, "X-Real-IP": "203.0.113.8" },
    });
    expect(andere.status).toBe(200);

    // Nach Ablauf der Minute geht es wieder.
    vi.setSystemTime(Date.now() + 61_000);
    expect((await versuch(ADMIN_TOKEN)).status).toBe(200);
  });
});

describe("PUT /admin/api/locations", () => {
  const put = (body: unknown) =>
    app.request("/admin/api/locations", {
      method: "PUT",
      headers: { ...ADMIN, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const LEER = { locations: {}, titles: [], categories: [], highlights: [] };

  it("speichert einen gültigen Stand und gibt ihn normalisiert zurück", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const res = await put({ ...LEER, categories: ["Externe  Probe"] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, overrides: { ...LEER, categories: ["externe probe"] } });
    expect(existsSync(OVERRIDES_FILE)).toBe(true);
  });

  it("weist ungültige Eingaben mit 400 und dem Grund ab", async () => {
    const res = await put({ ...LEER, locations: { Probe: { lat: 0, lng: 0 } } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Ungültige Koordinate für „Probe\"." });
  });

  it("meldet 409, wenn Speichern wegen unlesbarer Ablage gesperrt ist", async () => {
    writeFileSync(OVERRIDES_FILE, "{ kaputt", "utf8");
    await frischeApp();
    const res = await put(LEER);
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/beim Start nicht gelesen werden/);
  });

  it.skipIf(isRoot)("meldet einen Schreibfehler als 500 ohne Dateipfad", async () => {
    // Schreibschutz ist kein Eingabefehler, und der Pfad bleibt im Log.
    chmodSync(DATA_DIR, 0o500);
    const res = await put(LEER);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Korrekturen konnten nicht gespeichert werden." });
  });
});

describe("CORS", () => {
  it("erlaubt eine Origin aus der Liste", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const res = await app.request("/events.geojson", {
      headers: { Origin: "http://localhost:8081" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:8081");
  });

  it("gibt fremden Origins keinen Allow-Origin-Header", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature()]));
    const res = await app.request("/events.geojson", {
      headers: { Origin: "https://boese.example" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("GET /event/:id (Link-Vorschau beim Teilen)", () => {
  it("liefert OpenGraph-Angaben des Termins", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, title: "Orgelkonzert", locationName: "St. Bartholomäus" })])
    );
    const res = await app.request("/event/42");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);

    const html = await res.text();
    expect(html).toContain('property="og:title" content="Orgelkonzert"');
    // Ort und Zeit gehoeren in die Beschreibung, sonst steht in WhatsApp nur ein Titel.
    expect(html).toMatch(/property="og:description" content="[^"]*St. Bartholomäus[^"]*"/);
    expect(html).toContain('property="og:type" content="article"');
  });

  it("verweist auf die Karte mit dem Termin", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain("https://karte.moin-kark.de/?event=42");
  });

  it("schickt Menschen per Skript auf die Karte", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    const html = await (await app.request("/event/42")).text();
    // Crawler lesen die Metadaten, Menschen sollen nicht auf der Zwischenseite landen.
    expect(html).toContain("location.replace");
    expect(html).toContain("https://karte.moin-kark.de/?event=42");
  });

  it("leitet NICHT per meta-refresh weiter", async () => {
    // iMessage folgt dem Refresh und fände auf der SPA keine og-Angaben.
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    const html = await (await app.request("/event/42")).text();
    expect(html).not.toContain("http-equiv=\"refresh\"");
  });

  it("gibt beim ChurchDesk-Flyer dessen Hoehe an", async () => {
    // Die span12-Variante von ChurchDesk ist 1200x676.
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: { url: "https://edge.churchdesk.com/x/span8_16-9/y.jpg" } as any })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="676"');
  });

  it("gibt beim Standardmotiv dessen eigene Hoehe an", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-17T12:00+01:00") });
    // og.jpg ist 1200x630, nicht 676.
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42, image: undefined, parish: "Helgoland" })]));
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:image" content="https://moin-kark.de/og.jpg"');
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
  });

  it("nimmt das Bild des Termins, wenn eines da ist", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: { url: "https://bilder.example/kirche.jpg" } as any })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:image" content="https://bilder.example/kirche.jpg"');
  });

  it("faellt ohne Bild auf das Standardmotiv zurueck", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-17T12:00+01:00") });
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42, image: undefined, parish: "Helgoland" })]));
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:image" content="https://moin-kark.de/og.jpg"');
  });

  it("zeigt ohne Bild im Dunkeln die Nachtfassung", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-17T19:00+01:00") });
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: undefined, parish: "Wesselburen" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:image" content="https://moin-kark.de/wesselburen-abend.jpg"');
    expect(html).toContain('property="og:image:width" content="900"');
    expect(html).toContain('property="og:image:height" content="381"');
  });

  it("zeigt ohne Bild die Kirche der Gemeinde", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-17T12:00+01:00") });
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: undefined, parish: "Wesselburen" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:image" content="https://moin-kark.de/wesselburen.jpg"');
    expect(html).toContain('property="og:image:width" content="1600"');
    expect(html).toContain('property="og:image:height" content="678"');
  });

  it("antwortet 404 fuer einen unbekannten Termin", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    const res = await app.request("/event/999");
    expect(res.status).toBe(404);
  });

  it("antwortet 404 bei nicht-numerischer ID", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    expect((await app.request("/event/abc")).status).toBe(404);
  });

  it("maskiert HTML in Titel und Ort", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, title: 'Konzert" onload="boese()', locationName: "<b>Kirche</b>" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).not.toContain('onload="boese()');
    expect(html).not.toContain("<b>Kirche</b>");
    expect(html).toContain("&quot;");
  });

  it("bricht den Skriptblock der strukturierten Daten nicht auf", async () => {
    // JSON.stringify allein maskiert kein </script>.
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, title: "Konzert</script><img src=x onerror=boese()>" })])
    );
    const html = await (await app.request("/event/42")).text();
    // Als Text im Attribut ist der Versuch harmlos.
    expect(html).not.toContain("</script><img");
    expect(html).not.toContain("<img src=x");
    // Zwei Skriptblöcke, zwei Enden; mehr hieße, der Titel hat einen aufgebrochen.
    expect(html.match(/<\/script>/g) ?? []).toHaveLength(2);
    const datenEnde = html.indexOf("</script>");
    expect(html.slice(0, datenEnde)).toContain("Konzert\\u003c/script\\u003e");
  });
});

describe("Zuordnungsdateien fuer App-Links", () => {
  it("liefert apple-app-site-association als JSON", async () => {
    const res = await app.request("/.well-known/apple-app-site-association");
    expect(res.status).toBe(200);
    // Apple verlangt application/json; ohne den Typ greift der Universal Link nicht.
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    const body = (await res.json()) as any;
    expect(body.applinks.details[0].appIDs).toEqual(["J459G9CJT5.de.godsapp.kkdithkarte"]);
  });

  it("beschraenkt die Zuordnung auf /event/*, ohne Kalenderdateien", async () => {
    const body = (await (await app.request("/.well-known/apple-app-site-association")).json()) as any;
    const components = body.applinks.details[0].components;
    // Apple nimmt den ersten Treffer: der Ausschluss muss vor /event/* stehen.
    expect(components.map((c: any) => [c["/"], c.exclude === true])).toEqual([
      ["/event/*.ics", true],
      ["/event/*", false],
    ]);
  });

  it("liefert assetlinks.json mit Paketname und Fingerprint", async () => {
    const res = await app.request("/.well-known/assetlinks.json");
    expect(res.status).toBe(200);
    const body = (await res.json()) as any[];
    expect(body[0].target.package_name).toBe("de.godsapp.moinkark");
    // Play signiert neu, lokale Builds tragen den Upload-Schlüssel.
    expect(body[0].target.sha256_cert_fingerprints).toHaveLength(2);
    for (const fp of body[0].target.sha256_cert_fingerprints) {
      expect(fp).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    }
    expect(body[0].relation).toEqual(["delegate_permission/common.handle_all_urls"]);
  });
});

describe("Logo in der Link-Vorschau", () => {
  it("nennt das App-Logo neben dem Termin-Bild", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: { url: "https://bilder.example/flyer.jpg" } as any })])
    );
    const html = await (await app.request("/event/42")).text();
    // Der Flyer bleibt og:image, das Logo kommt als eigene Angabe.
    expect(html).toContain('property="og:image" content="https://bilder.example/flyer.jpg"');
    expect(html).toContain('property="og:logo" content="https://moin-kark.de/icon.png"');
  });

  it("traegt den Claim als Seitenbeschreibung", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('name="application-name" content="Moin Kark"');
    expect(html).toMatch(/schema\.org/);
  });
});

describe("Vorschau-Beschreibung", () => {
  it("nennt Zeit, Ort und Gemeinde", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, locationName: "St. Clemens", parish: "Büsum" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toMatch(/property="og:description" content="[^"]*St. Clemens[^"]*Büsum[^"]*"/);
  });

  it("traegt den Claim als Site-Beschreibung", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42 })]));
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain("Kirche. In deiner Nähe.");
  });
});

describe("Vorschaubild in Vorschau-Groesse", () => {
  it("hebt ChurchDesk-Bilder auf die grosse Variante an", async () => {
    // span4 ist 400x225, zu klein für WhatsApp.
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: { url: "https://edge.churchdesk.com/event-1/span4_16-9/public/o/2596/f.jpg?org=2596" } as any })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain("span12_16-9");
    expect(html).not.toContain("span4_16-9");
  });

  it("laesst fremde Bild-URLs unveraendert", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, image: { url: "https://andere.example/bild.jpg" } as any })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('content="https://andere.example/bild.jpg"');
  });
});

describe("GET /app (QR-Weiche in den passenden Store)", () => {
  // Die Weiche für den QR-Code sitzt hier, weil der Code selbst nichts entscheiden kann.
  const IOS = "https://apps.apple.com/de/app/id6781438884";
  const PLAY = "https://play.google.com/store/apps/details?id=de.godsapp.moinkark";

  async function ziel(ua: string): Promise<string | null> {
    const res = await app.request("/app", { headers: { "User-Agent": ua } });
    expect(res.status).toBe(302);
    return res.headers.get("location");
  }

  it("schickt iPhones in den App Store", async () => {
    expect(await ziel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15")).toBe(IOS);
  });

  it("schickt iPads in den App Store", async () => {
    expect(await ziel("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15")).toBe(IOS);
  });

  it("schickt Android-Geraete zu Google Play", async () => {
    expect(await ziel("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36")).toBe(PLAY);
  });

  it("schickt alles andere auf die Startseite", async () => {
    // Desktop, Kommandozeile, unbekannte Scanner: Dort stehen beide Knoepfe.
    expect(await ziel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("https://moin-kark.de/");
    expect(await ziel("curl/8.4.0")).toBe("https://moin-kark.de/");
  });

  it("kommt ohne User-Agent klar", async () => {
    // Manche Scanner senden gar keinen — das darf nicht in einen Fehler laufen.
    const res = await app.request("/app");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://moin-kark.de/");
  });

  it("verwechselt macOS nicht mit iOS", async () => {
    // "Mac OS X" steht auch im iPhone-UA.
    expect(await ziel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15"))
      .toBe("https://moin-kark.de/");
  });

  it("haelt Android von iOS auseinander", async () => {
    // Android-UAs tragen auch "AppleWebKit".
    expect(await ziel("Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/120")).toBe(PLAY);
  });
});

describe("Ortsangabe in der Vorschau", () => {
  it("doppelt die Gemeinde nicht, wenn der Ortsname sie schon enthaelt", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, locationName: "Hennstedt, Gemeindehaus", parish: "Hennstedt" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toMatch(/og:description" content="[^"]*Hennstedt, Gemeindehaus ·/);
    expect(html).not.toContain("Gemeindehaus, Hennstedt");
  });

  it("nennt beides, wenn der Ortsname die Gemeinde nicht enthaelt", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, locationName: "St. Clemens", parish: "Büsum" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain("St. Clemens, Büsum");
  });

  it("kommt mit nur einer der beiden Angaben klar", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, locationName: undefined, parish: "Büsum" })])
    );
    expect(await (await app.request("/event/42")).text()).toContain("Büsum");

    await frischeApp();
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 43, locationName: "St. Clemens", parish: undefined })])
    );
    expect(await (await app.request("/event/43")).text()).toContain("St. Clemens");
  });
});

describe("Kalenderdateien", () => {
  const termin = feature({
    id: 42,
    title: "Orgelkonzert (Kopie)",
    titleShort: "Orgelkonzert",
    parish: "KG Heide",
    parishLabel: "Heide",
    kirchspiel: "Heide und Umgebung",
    startUtc: "2026-06-20T17:00:00Z",
    endUtc: "2026-06-20T18:30:00Z",
  });
  const andere = feature({
    id: 43,
    title: "Krabbelkreis",
    categories: [{ id: 2, title: "Kinder", color: 2 }],
    startUtc: "2026-06-18T08:00:00Z",
    endUtc: "2026-06-18T09:00:00Z",
  });

  it("liefert einen Termin als .ics unter /event/{id}.ics", async () => {
    buildFeatureCollection.mockResolvedValue(collection([termin, andere]));
    const res = await app.request("/event/42.ics");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="moin-kark-42.ics"');
    const ics = await res.text();
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("UID:42@moin-kark.de\r\n");
    expect(ics).toContain("DTSTAMP:20260615T060000Z\r\n");
    // 17:00 UTC im Juni = 19:00 Sommerzeit.
    expect(ics).toContain("DTSTART;TZID=Europe/Berlin:20260620T190000\r\n");
    expect(ics).toContain("DTEND;TZID=Europe/Berlin:20260620T203000\r\n");
    expect(ics).toContain("SUMMARY:Orgelkonzert\r\n");
  });

  it("liefert dieselbe Datei unter /calendar/{id}.ics, außerhalb der App-Links", async () => {
    buildFeatureCollection.mockResolvedValue(collection([termin]));
    const a = await (await app.request("/event/42.ics")).text();
    const b = await (await app.request("/calendar/42.ics")).text();
    expect(b).toBe(a);
  });

  it("antwortet 404 für unbekannte Termine und lässt /event/{id} als Vorschau", async () => {
    buildFeatureCollection.mockResolvedValue(collection([termin]));
    expect((await app.request("/event/99.ics")).status).toBe(404);
    expect((await app.request("/event/abc.ics")).status).toBe(404);
    const vorschau = await app.request("/event/42");
    expect(vorschau.headers.get("content-type")).toMatch(/text\/html/);
  });

  it("liefert das Abo nach Startzeit sortiert, mit Name und Aktualisierung", async () => {
    buildFeatureCollection.mockResolvedValue(collection([termin, andere]));
    const res = await app.request("/calendar.ics");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    const ics = await res.text();
    expect(ics).toContain("X-WR-CALNAME:Moin Kark: alle Termine\r\n");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n");
    const uids = [...ics.matchAll(/UID:(\d+)@/g)].map((m) => m[1]);
    expect(uids).toEqual(["43", "42"]);
  });

  it("filtert das Abo nach Gemeinde (roh oder Anzeige-Name) und Kategorie", async () => {
    buildFeatureCollection.mockResolvedValue(collection([termin, andere]));
    const uids = async (q: string) =>
      [...(await (await app.request(`/calendar.ics?${q}`)).text()).matchAll(/UID:(\d+)@/g)].map((m) => m[1]);
    expect(await uids("parish=Heide")).toEqual(["42"]);
    expect(await uids("parish=KG%20Heide")).toEqual(["42"]);
    expect(await uids("parish=B%C3%BCsum")).toEqual(["43"]);
    expect(await uids("category=kinder")).toEqual(["43"]);
    expect(await uids("parish=Heide,B%C3%BCsum&category=Gottesdienst")).toEqual(["42"]);
    expect(await uids("kirchspiel=West")).toEqual(["43"]);
    expect(await uids("parish=Gibtsnicht")).toEqual([]);
  });
});

describe("Strukturierte Daten der Teilen-Seite", () => {
  /** JSON-LD aus der Vorschauseite. */
  async function ld(id: number): Promise<any> {
    const html = await (await app.request(`/event/${id}`)).text();
    const m = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
    return JSON.parse(m![1]);
  }

  it("nennt Ende, Gemeinde als Veranstalter und den Ort mit Anschrift", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([
        feature({
          id: 42,
          title: "Orgelkonzert (Kopie)",
          titleShort: "Orgelkonzert",
          parish: "KG Heide",
          parishLabel: "Heide",
          locationName: "St.-Jürgen-Kirche",
          address: "Markt 1",
          zipcode: "25746",
          city: "Heide",
        }),
      ])
    );
    expect(await ld(42)).toEqual({
      "@context": "https://schema.org",
      "@type": "Event",
      name: "Orgelkonzert",
      startDate: "2026-06-15T08:00:00Z",
      endDate: "2026-06-15T09:00:00Z",
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        name: "St.-Jürgen-Kirche",
        address: {
          "@type": "PostalAddress",
          streetAddress: "Markt 1",
          postalCode: "25746",
          addressLocality: "Heide",
          addressCountry: "DE",
        },
      },
      image: "https://moin-kark.de/heide.jpg",
      url: "https://karte.moin-kark.de/?event=42",
      organizer: { "@type": "Organization", name: "Kirchengemeinde Heide" },
    });
  });

  it("zeigt den Kurztitel auch in den OpenGraph-Angaben", async () => {
    buildFeatureCollection.mockResolvedValue(
      collection([feature({ id: 42, title: "Orgelkonzert (Kopie)", titleShort: "Orgelkonzert" })])
    );
    const html = await (await app.request("/event/42")).text();
    expect(html).toContain('property="og:title" content="Orgelkonzert"');
  });

  it("lässt die Anschrift weg, wenn keine bekannt ist", async () => {
    buildFeatureCollection.mockResolvedValue(collection([feature({ id: 42, locationName: "St. Clemens" })]));
    expect((await ld(42)).location).toEqual({ "@type": "Place", name: "St. Clemens" });
    expect((await ld(42)).organizer).toEqual({ "@type": "Organization", name: "Kirchengemeinde Büsum" });
  });
});
