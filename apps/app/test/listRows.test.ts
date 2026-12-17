import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { DEFAULT_FILTERS, activeFilters, type Filters } from "../lib/filters";
import { dayHeaderHeight } from "../lib/listLayout";
import { buildRows, dayLabel, rowLayouts } from "../lib/listRows";

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

// Donnerstag, 24.12.2026, 11 Uhr in Berlin.
const NOW = new Date("2026-12-24T10:00:00Z");
const ev = (id: number, startUtc: string) => ({ properties: { id, startUtc } }) as unknown as EventFeature;

describe("dayLabel", () => {
  it("nennt heute und morgen beim Namen", () => {
    expect(dayLabel("2026-12-24T15:00:00Z", NOW)).toEqual({ key: "2026-12-24", label: "Heute" });
    expect(dayLabel("2026-12-25T09:00:00Z", NOW)).toEqual({ key: "2026-12-25", label: "Morgen" });
  });

  it("schreibt spätere Tage mit Wochentag und Datum", () => {
    expect(dayLabel("2026-12-26T09:00:00Z", NOW)).toEqual({ key: "2026-12-26", label: "Samstag, 26. Dezember" });
    expect(dayLabel("2027-01-06T17:00:00Z", NOW)).toEqual({ key: "2027-01-06", label: "Mittwoch, 6. Januar" });
  });

  it("rechnet den Tag in Berliner Zeit", () => {
    // 23:30 UTC am 24.12. ist in Berlin der 25.12., 00:30 Uhr.
    expect(dayLabel("2026-12-24T23:30:00Z", NOW)).toEqual({ key: "2026-12-25", label: "Morgen" });
  });

  it("zählt einen seit gestern laufenden Termin zu heute", () => {
    expect(dayLabel("2026-12-23T18:00:00Z", NOW)).toEqual({ key: "2026-12-24", label: "Heute" });
  });

  it("findet morgen auch über die Zeitumstellung hinweg", () => {
    // Samstag, 27.03.2027, 23:30 Uhr in Berlin; die Nacht darauf hat nur 23 Stunden.
    const samstag = new Date("2027-03-27T22:30:00Z");
    expect(dayLabel("2027-03-27T22:45:00Z", samstag)).toEqual({ key: "2027-03-27", label: "Heute" });
    expect(dayLabel("2027-03-28T08:00:00Z", samstag)).toEqual({ key: "2027-03-28", label: "Morgen" });
    expect(dayLabel("2027-03-29T08:00:00Z", samstag)).toEqual({ key: "2027-03-29", label: "Montag, 29. März" });
  });
});

describe("buildRows", () => {
  it("setzt vor den ersten Termin jedes Tages eine Überschrift", () => {
    const rows = buildRows(
      [ev(1, "2026-12-24T15:00:00Z"), ev(2, "2026-12-24T21:00:00Z"), ev(3, "2026-12-25T09:00:00Z"), ev(4, "2026-12-27T09:00:00Z")],
      NOW
    );
    expect(rows.map((r) => (r.kind === "day" ? r.label : r.feature.properties.id))).toEqual([
      "Heute",
      1,
      2,
      "Morgen",
      3,
      "Sonntag, 27. Dezember",
      4,
    ]);
  });

  it("vergibt eindeutige Schlüssel für Überschriften und Termine", () => {
    const rows = buildRows([ev(1, "2026-12-24T15:00:00Z"), ev(2, "2026-12-25T09:00:00Z")], NOW);
    expect(rows.map((r) => r.key)).toEqual(["day-2026-12-24", "1", "day-2026-12-25", "2"]);
  });

  it("bleibt ohne Termine leer", () => {
    expect(buildRows([], NOW)).toEqual([]);
  });
});

describe("rowLayouts", () => {
  it("rechnet Überschriften und Karten mit ihren eigenen Höhen", () => {
    expect(dayHeaderHeight(1)).toBe(30);
    const rows = buildRows([ev(1, "2026-12-24T15:00:00Z"), ev(2, "2026-12-24T21:00:00Z"), ev(3, "2026-12-25T09:00:00Z")], NOW);
    expect(rowLayouts(rows, 1)).toEqual([
      { length: 30, offset: 0 },
      { length: 118, offset: 30 },
      { length: 118, offset: 148 },
      { length: 30, offset: 266 },
      { length: 118, offset: 296 },
    ]);
  });

  it("folgt der Systemschrift bis zur Obergrenze", () => {
    const rows = buildRows([ev(1, "2026-12-24T15:00:00Z")], NOW);
    expect(rowLayouts(rows, 1.5)).toEqual([
      { length: 39, offset: 0 },
      { length: 158, offset: 39 },
    ]);
    expect(rowLayouts(rows, 3)).toEqual(rowLayouts(rows, 1.5));
  });
});

describe("activeFilters", () => {
  const labels = (f: Filters, c?: string[]) => activeFilters(f, c).map((a) => a.label);
  const mit = (patch: Partial<Filters>): Filters => ({ ...DEFAULT_FILTERS, ...patch });

  it("nennt ohne weitere Wahl den Zeitraum", () => {
    expect(labels(DEFAULT_FILTERS)).toEqual(["Nächste 7 Tage"]);
    expect(labels(mit({ date: "all" }))).toEqual([]);
    expect(labels(mit({ date: "today" }))).toEqual(["Heute"]);
    expect(labels(mit({ date: "weekend" }))).toEqual(["Wochenende"]);
  });

  it("schreibt einen eigenen Zeitraum aus", () => {
    expect(labels(mit({ date: "range" }))).toEqual(["Zeitraum"]);
    expect(labels(mit({ date: "range", rangeFrom: "2026-12-24" }))).toEqual(["24.12."]);
    expect(labels(mit({ date: "range", rangeFrom: "2026-12-24", rangeTo: "2026-12-26" }))).toEqual(["24.12.–26.12."]);
    expect(labels(mit({ date: "range", rangeFrom: "2026-12-26", rangeTo: "2026-12-24" }))).toEqual(["24.12.–26.12."]);
    expect(labels(mit({ date: "range", rangeFrom: "2026-12-24", rangeTo: "2026-12-24" }))).toEqual(["24.12."]);
  });

  it("nennt Kirchspiel, Gemeinde und Art", () => {
    expect(labels(mit({ kirchspiel: "West" }))).toEqual(["Nächste 7 Tage", "Kirchspiel West"]);
    expect(labels(mit({ kirchspiel: "Heide und Umgebung", parish: "KG Heide" }))).toEqual(["Nächste 7 Tage", "Heide"]);
    expect(labels(mit({ category: "kinder & jugend" }), ["Gottesdienst", "Kinder & Jugend"])).toEqual([
      "Nächste 7 Tage",
      "Kinder & Jugend",
    ]);
  });

  it("zeigt bei Suche und Tipps nicht den Zeitraum, der dann nicht gilt", () => {
    expect(labels(mit({ query: "  Krippenspiel " }))).toEqual(["Suche „Krippenspiel“"]);
    expect(labels(mit({ highlightsOnly: true, date: "today" }))).toEqual(["Tipps"]);
    expect(labels(mit({ query: "Chor", highlightsOnly: true, kirchspiel: "West" }))).toEqual([
      "Suche „Chor“",
      "Kirchspiel West",
    ]);
  });

  it("hebt mit jedem Chip nur den eigenen Filter auf", () => {
    const alle = mit({ date: "range", rangeFrom: "2026-12-24", rangeTo: "2026-12-26", kirchspiel: "West", parish: "Büsum", category: "musik" });
    const ohne = (key: string, f = alle) => ({ ...f, ...activeFilters(f).find((a) => a.key === key)!.clear });
    expect(ohne("date")).toEqual({ ...alle, date: "all", rangeFrom: undefined, rangeTo: undefined });
    expect(ohne("parish")).toEqual({ ...alle, parish: null });
    expect(ohne("kirchspiel", mit({ kirchspiel: "West" }))).toEqual(mit({}));
    expect(ohne("category")).toEqual({ ...alle, category: null });
    expect(ohne("query", mit({ query: "Chor" }))).toEqual({ ...DEFAULT_FILTERS, query: undefined });
    expect(ohne("tips", mit({ highlightsOnly: true }))).toEqual(mit({}));
  });
});

describe("Liste und Kopf", () => {
  it("zeigt die Zeilen mit Tages-Überschrift und rechnet ihre Position", () => {
    const list = read("components/EventList.tsx");
    expect(list).toContain("const rows = useMemo(() => buildRows(features, new Date(now)), [features, now]);");
    expect(list).toContain("const layouts = useMemo(() => rowLayouts(rows, fontScale), [rows, fontScale]);");
    expect(list).toContain('accessibilityRole="header"');
    expect(list).not.toContain("ItemSeparatorComponent");
  });

  it("zeigt die geltenden Filter als Chips über der Liste, in beiden Anordnungen", () => {
    const home = read("app/index.tsx");
    expect(home.match(/\{filterChips\}\n[\s\S]*?<EventList/g)).toHaveLength(2);
    expect(home).toContain("above={active.length > 0 ? CHIP_ROW_HEIGHT : 0}");
    expect(read("components/FilterChips.tsx")).toContain("onPress={() => onClear(f.clear)}");
  });
});
