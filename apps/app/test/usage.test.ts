import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, type Filters } from "../lib/filters";
import { filterUsage, openEventUsage, savedEventUsage, searchUsage } from "../lib/usage";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");
const mit = (patch: Partial<Filters>, from: Filters = DEFAULT_FILTERS): Filters => ({ ...from, ...patch });

describe("Termin geöffnet", () => {
  it.each(["liste", "karte", "gemerkt", "link", "mitteilung"] as const)("zählt die Quelle %s", (quelle) => {
    expect(openEventUsage(4711, quelle)).toEqual({ quelle });
  });

  it("zählt einen Tipp neben einen Pin nicht", () => {
    expect(openEventUsage(null, "karte")).toBeNull();
  });
});

describe("Termin gemerkt", () => {
  it("nennt Kurztitel, Berliner Datum und Gemeinde", () => {
    // 23:30 UTC ist in Berlin schon der nächste Tag.
    const p = { title: "Christvesper, Pastorin X", titleShort: "Christvesper", startUtc: "2026-12-23T23:30:00Z", parish: "Büsum", kirchspiel: "West" };
    expect(savedEventUsage(p)).toEqual({ termin: "Christvesper (24.12.2026)", gemeinde: "Büsum" });
  });

  it("meldet nur das Merken, nicht das Entfernen und nicht die Übung in der Einführung", () => {
    const home = read("app/index.tsx");
    expect(home.match(/trackTermin\(/g)).toHaveLength(1);
    expect(home).toContain('if (!wasSaved && !showOnboarding && f) trackTermin("termin-gemerkt", savedEventUsage(f.properties));');
  });

  it("nennt beim Abo die Gemeinde", () => {
    expect(read("components/EventSheet.tsx")).toContain('trackTermin("abo-angetippt", { gemeinde: aboGemeinde });');
  });
});

describe("Filter genutzt", () => {
  it("zählt den Zeitraum", () => {
    expect(filterUsage(DEFAULT_FILTERS, mit({ date: "weekend" }))).toEqual(["zeit"]);
  });

  it("zählt die Wahl eigener Tage nicht noch einmal", () => {
    const range = mit({ date: "range" });
    expect(filterUsage(DEFAULT_FILTERS, range)).toEqual(["zeit"]);
    expect(filterUsage(range, mit({ rangeFrom: "2026-12-24" }, range))).toEqual([]);
  });

  it("zählt das Kirchspiel, ohne die dabei geleerte Gemeinde mitzuzählen", () => {
    const west = mit({ kirchspiel: "West", parish: "Büsum" });
    expect(filterUsage(DEFAULT_FILTERS, mit({ kirchspiel: "West" }))).toEqual(["kirchspiel"]);
    expect(filterUsage(west, mit({ kirchspiel: "Eider", parish: null }, west))).toEqual(["kirchspiel"]);
  });

  it("zählt die Gemeinde", () => {
    const west = mit({ kirchspiel: "West" });
    expect(filterUsage(west, mit({ parish: "Büsum" }, west))).toEqual(["gemeinde"]);
  });

  it("zählt die Art", () => {
    expect(filterUsage(DEFAULT_FILTERS, mit({ category: "konzerte" }))).toEqual(["art"]);
  });

  it("zählt die Tipps", () => {
    expect(filterUsage(DEFAULT_FILTERS, mit({ highlightsOnly: true }))).toEqual(["tipps"]);
  });

  it("zählt das Zurücksetzen als eines, nicht jeden geleerten Filter", () => {
    const viel = mit({ date: "today", kirchspiel: "West", parish: "Büsum", category: "konzerte", query: "Chor" });
    expect(filterUsage(viel, DEFAULT_FILTERS, true)).toEqual(["zuruecksetzen"]);
    expect(filterUsage(mit({ query: "Chor" }), DEFAULT_FILTERS, true)).toEqual(["zuruecksetzen"]);
  });

  it("zählt ein Zurücksetzen ohne gesetzten Filter nicht", () => {
    expect(filterUsage(DEFAULT_FILTERS, DEFAULT_FILTERS, true)).toEqual([]);
  });

  it("zählt einen einzeln geleerten Filter unter seinem Namen", () => {
    expect(filterUsage(mit({ kirchspiel: "West" }), DEFAULT_FILTERS)).toEqual(["kirchspiel"]);
  });

  it("zählt nichts, wenn sich nichts ändert", () => {
    expect(filterUsage(DEFAULT_FILTERS, DEFAULT_FILTERS)).toEqual([]);
    expect(filterUsage(DEFAULT_FILTERS, mit({ query: "" }))).toEqual([]);
  });

  it("zählt die Suche nicht je Buchstabe", () => {
    expect(filterUsage(DEFAULT_FILTERS, mit({ query: "K" }))).toEqual([]);
    expect(filterUsage(mit({ query: "K" }), mit({ query: "Kr" }))).toEqual([]);
  });
});

describe("Suche genutzt", () => {
  it("zählt eine neue Suche beim Schließen des Filters", () => {
    expect(searchUsage("", "Krippenspiel")).toBe(true);
    expect(searchUsage("Chor", "Krippenspiel")).toBe(true);
  });

  it("zählt weder eine leere noch eine unveränderte Suche", () => {
    expect(searchUsage("", "  ")).toBe(false);
    expect(searchUsage("Chor", "chor ")).toBe(false);
    expect(searchUsage("Chor", "")).toBe(false);
  });
});

describe("Verdrahtung im Startbildschirm", () => {
  const home = read("app/index.tsx");

  it("öffnet aus Karte, Liste und Merkliste mit der eigenen Quelle", () => {
    expect(home).toContain('onSelect={(id) => { if (!tourOpen) openEvent(id, "karte"); }}');
    expect(home).toContain('const openFromList = useCallback((id: number) => openEvent(id, "liste"), [openEvent]);');
    expect(home).toContain('onSelectEvent={(id) => openEvent(id, "gemerkt")}');
  });

  it("gibt der Liste in beiden Ansichten denselben zählenden Aufruf", () => {
    expect(home.match(/onSelect=\{openFromList\}/g)).toHaveLength(2);
    expect(home).not.toContain("onSelect={setSelectedId}");
  });

  it("zählt Öffnen nur an einer Stelle", () => {
    expect(home.match(/track\("termin-geoeffnet"/g)).toHaveLength(1);
  });

  it("führt jede Filteränderung über die zählende Funktion", () => {
    expect(home.match(/setFilters\(/g)).toHaveLength(1);
    expect(home.match(/track\("filter-genutzt"/g)).toHaveLength(2);
  });
});

describe("Teilen im Termin", () => {
  it("zählt nur, was shareEvent als geschehen meldet", () => {
    const sheet = read("components/EventSheet.tsx");
    expect(sheet).toContain('.then((weg) => { if (weg) track("geteilt", { weg }); })');
    expect(sheet).not.toContain('track("geteilt", { weg: "system" })');
  });
});
