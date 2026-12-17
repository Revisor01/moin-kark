// Reine, testbare Filterlogik. Wirkt clientseitig auf das gecachte GeoJSON — kein Refetch.

import { eventParishes, parishLabel, type EventFeature, type FeedCategory, type LatLng } from "@moinkark/shared";

export type DateFilter = "all" | "today" | "week" | "weekend" | "range";

// Nur weitergereicht, damit Importe aus ./filters gelten.
export type { LatLng };

export interface Filters {
  date: DateFilter;
  /** Normalisierter Kategorie-Titel (lowercase) oder null = alle. */
  category: string | null;
  /** Kirchspiel-Name (exakt) oder null = alle. */
  kirchspiel: string | null;
  /** Kirchengemeinde (parish, exakt) oder null = alle. Nur sinnvoll mit gewähltem Kirchspiel. */
  parish: string | null;
  /** „Tipps"-Modus: nur Highlight-Events, über ALLE Zeiten (Datumsfilter aus). */
  highlightsOnly: boolean;
  /** Eigener Zeitraum, erster Tag als `YYYY-MM-DD` (Berliner Kalendertag). Nur bei `date: "range"`. */
  rangeFrom?: string;
  /** Eigener Zeitraum, letzter Tag als `YYYY-MM-DD` — einschließlich. */
  rangeTo?: string;
  /** Freitext; gesetzt gilt er für alle kommenden Termine, ohne Zeitraum und Kartenausschnitt. */
  query?: string;
}

export const DEFAULT_FILTERS: Filters = {
  date: "week", // Vorauswahl: die nächsten 7 Tage, sonst sind die Cluster riesig
  category: null,
  kirchspiel: null,
  parish: null,
  highlightsOnly: false,
};

/** Haversine-Distanz in km zwischen zwei Punkten. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Ob ein Punkt grob in Dithmarschen oder auf Helgoland liegt; sonst fällt „Zu meinem Standort“ auf die Übersicht zurück. */
export function isInDithmarschen(loc: LatLng): boolean {
  return loc.lat >= 53.7 && loc.lat <= 54.6 && loc.lng >= 7.7 && loc.lng <= 9.7;
}

function inBounds(f: EventFeature, b: Bounds): boolean {
  const [lng, lat] = f.geometry.coordinates;
  return lng >= b.west && lng <= b.east && lat >= b.south && lat <= b.north;
}

const BERLIN_TZ = "Europe/Berlin";

/** Formatter einmal je Modul, weil der Bau teuer ist. */
function once<T>(make: () => T): () => T {
  let value: T | undefined;
  return () => (value ??= make());
}

const berlinDateFmt = once(
  () =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: BERLIN_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
    })
);
const berlinOffsetFmt = once(
  () => new Intl.DateTimeFormat("en-US", { timeZone: BERLIN_TZ, timeZoneName: "longOffset" })
);
const eventDateFmt = once(
  () =>
    new Intl.DateTimeFormat("de-DE", {
      timeZone: BERLIN_TZ,
      weekday: "short",
      day: "2-digit",
      month: "short",
    })
);
const eventTimeFmt = once(
  () => new Intl.DateTimeFormat("de-DE", { timeZone: BERLIN_TZ, hour: "2-digit", minute: "2-digit" })
);

/** Berlin-lokales Datum (Jahr/Monat/Tag) eines UTC-ISO-Strings. */
function berlinParts(utc: string): { y: number; m: number; d: number; dow: number } {
  const date = new Date(utc);
  const parts = berlinDateFmt().formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dowMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    y: Number(get("year")),
    m: Number(get("month")),
    d: Number(get("day")),
    dow: dowMap[get("weekday")] ?? 0,
  };
}

function sameDay(a: { y: number; m: number; d: number }, b: { y: number; m: number; d: number }) {
  return a.y === b.y && a.m === b.m && a.d === b.d;
}

/** Beginn des Berliner Kalendertags von `d` in UTC-ms, mit dem Offset des Zeitpunkts. */
function startOfBerlinDay(d: Date): number {
  const p = berlinParts(d.toISOString());
  // Kandidat: der Kalendertag um 00:00, zunächst als UTC gelesen.
  const asUtc = Date.UTC(p.y, p.m - 1, p.d);
  // longOffset statt toLocaleString-Reparse, das in der Gerätezeitzone liefe.
  const tzName = berlinOffsetFmt()
    .formatToParts(new Date(asUtc))
    .find((part) => part.type === "timeZoneName")?.value;
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(tzName ?? "");
  const offsetMs = m
    ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 3600_000 + Number(m[3]) * 60_000)
    : 0;
  // Wanduhr-Mitternacht liegt um den Offset VOR der gleich benannten UTC-Zeit.
  return asUtc - offsetMs;
}

/** Beginn des Berliner Kalendertags `YYYY-MM-DD` in UTC-ms. */
function berlinDayStart(tag: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tag);
  if (!m) return null;
  const mittags = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12));
  return startOfBerlinDay(mittags);
}

/** Ob der Termin im gewählten Zeitraum liegt; verkehrte Spannen werden gedreht, eine fehlende Grenze filtert nicht. */
function matchesRange(startUtc: string, von?: string, bis?: string): boolean {
  // Ein einzelnes Datum meint genau diesen Tag.
  const vonTag = von ?? bis;
  const bisTag = bis ?? von;
  if (!vonTag || !bisTag) return true;
  const a = berlinDayStart(vonTag);
  const b = berlinDayStart(bisTag);
  if (a === null || b === null) return true;
  const start = Math.min(a, b);
  const ende = Math.max(a, b) + 86400_000; // Ende = Beginn des Folgetags
  const t = new Date(startUtc).getTime();
  return t >= start && t < ende;
}

function matchesDate(
  startUtc: string,
  filter: DateFilter,
  now: Date,
  rangeFrom?: string,
  rangeTo?: string
): boolean {
  if (filter === "all") return true;
  if (filter === "range") return matchesRange(startUtc, rangeFrom, rangeTo);
  const ev = berlinParts(startUtc);
  const today = berlinParts(now.toISOString());

  if (filter === "today") return sameDay(ev, today);

  if (filter === "weekend") {
    // Genau ein Wochenende, das laufende oder das nächste.
    if (ev.dow !== 6 && ev.dow !== 0) return false;
    // Tage bis zum Samstag dieses Wochenendes (heute, falls Sa/So).
    const daysToSat = today.dow === 0 ? -1 : (6 - today.dow) % 7;
    const satMs = startOfBerlinDay(now) + daysToSat * 86400_000;
    const sunEndMs = satMs + 2 * 86400_000; // Ende Sonntag = Beginn Montag
    const start = new Date(startUtc).getTime();
    return start >= satMs && start < sunEndMs;
  }

  if (filter === "week") return isWithinDays(startUtc, now, 7);
  return true;
}

function isWithinDays(startUtc: string, now: Date, days: number): boolean {
  const start = new Date(startUtc).getTime();
  const from = now.getTime();
  const to = from + days * 86400_000;
  // Vergangenes filtert bereits isPast() (über die Endzeit) — hier nur das Fenster nach vorn.
  return start <= to;
}

function matchesCategory(f: EventFeature, category: string | null): boolean {
  if (!category) return true;
  return f.properties.categories.some((c) => c.title.trim().toLowerCase() === category);
}

export interface FilterContext {
  now?: Date;
  /** Sichtbarer Karten-Ausschnitt — Liste folgt der Karte, wenn gesetzt. */
  bounds?: Bounds | null;
}

/** Ist das Event vorbei? Maßgeblich ist die Endzeit; fehlt sie, Start + 2h Kulanz. */
export function isPast(f: EventFeature, now: Date = new Date()): boolean {
  const start = new Date(f.properties.startUtc).getTime();
  const endRaw = f.properties.endUtc ? new Date(f.properties.endUtc).getTime() : NaN;
  const end = Number.isFinite(endRaw) && endRaw > start ? endRaw : start + 2 * 3600_000;
  return end < now.getTime();
}

/** Für die Suche: klein, ohne Akzente, ß als ss, Leerzeichen zusammengezogen. */
export function searchKey(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ß/g, "ss")
    .replace(/\s+/g, " ")
    .trim();
}

/** Jedes Wort der Suche muss in Titel, Ort, Gemeinde, Kategorie oder Mitwirkenden vorkommen. */
export function matchesQuery(f: EventFeature, query?: string): boolean {
  const words = searchKey(query ?? "").split(" ").filter(Boolean);
  if (words.length === 0) return true;
  const p = f.properties;
  const hay = searchKey(
    [
      p.title,
      p.titleShort,
      p.locationName,
      p.city,
      ...(p.parishes ?? (p.parish ? [p.parish] : [])),
      ...(p.parishLabels ?? (p.parishLabel ? [p.parishLabel] : [])),
      p.kirchspiel,
      p.contributor,
      ...p.categories.map((c) => c.title),
    ]
      .filter(Boolean)
      .join(" | ")
  );
  return words.every((w) => hay.includes(w));
}

export function applyFilters(
  features: EventFeature[],
  filters: Filters,
  ctx: FilterContext = {}
): EventFeature[] {
  const now = ctx.now ?? new Date();
  const searching = searchKey(filters.query ?? "") !== "";
  // Wer ein Gebiet oder die Tipps wählt, will alle davon, nicht nur die im Ausschnitt.
  const area = filters.kirchspiel !== null || filters.parish !== null || filters.highlightsOnly;
  return features.filter((f) => {
    // Vergangene Events IMMER raus (Endzeit liegt in der Vergangenheit).
    if (isPast(f, now)) return false;
    if (searching) {
      // Wer „Krippenspiel“ sucht, will auch die Termine nach den nächsten 7 Tagen finden.
      if (!matchesQuery(f, filters.query)) return false;
    } else if (filters.highlightsOnly) {
      if (!f.properties.highlight) return false;
    } else {
      if (!matchesDate(f.properties.startUtc, filters.date, now, filters.rangeFrom, filters.rangeTo))
        return false;
    }
    if (!matchesCategory(f, filters.category)) return false;
    if (filters.kirchspiel && f.properties.kirchspiel !== filters.kirchspiel) return false;
    // Mehrfach zugeordnete Events zählen zu jeder ihrer Gemeinden.
    if (filters.parish && !eventParishes(f.properties).includes(filters.parish)) return false;
    if (ctx.bounds && !searching && !area && !inBounds(f, ctx.bounds)) return false;
    return true;
  });
}

/** Mindestmaß des Ausschnitts in Grad, damit ein einzelner Ort nicht bis auf die Straße zoomt. */
const MIN_SPAN = 0.08;

/** Luft um ein gewähltes Gebiet, je Seite als Anteil seiner Größe. */
const AREA_MARGIN = 0.25;

/** Westlich davon liegt nur Helgoland. */
const MAINLAND_WEST = 8.2;

/** Ausschnitt um alle Termine innerhalb von `within`; null, wenn keiner darin liegt. */
export function boundsOf(features: EventFeature[], within: Bounds): Bounds | null {
  const inside = features.filter((f) => inBounds(f, within)).map((f) => f.geometry.coordinates);
  if (inside.length === 0) return null;
  // Festland und Insel zusammen ergäben einen Ausschnitt voller Nordsee.
  const mainland = inside.filter(([lng]) => lng >= MAINLAND_WEST);
  const points = mainland.length > 0 ? mainland : inside;
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  const [west, east] = widen(Math.min(...lngs), Math.max(...lngs));
  const [south, north] = widen(Math.min(...lats), Math.max(...lats));
  return { west, south, east, north };
}

function widen(min: number, max: number): [number, number] {
  const missing = Math.max(0, MIN_SPAN - (max - min)) / 2;
  return [min - missing, max + missing];
}

/**
 * Wohin die Karte nach einer Filteränderung zoomt: auf das gewählte Gebiet, bei „Alle“ auf die Übersicht,
 * sonst `undefined` (stehen bleiben). Es zählen alle kommenden Termine des Gebiets, mit Luft ringsum.
 */
export function areaFocus(
  features: EventFeature[],
  prev: Filters,
  next: Filters,
  within: Bounds,
  now: Date = new Date()
): Bounds | "overview" | undefined {
  const noArea = next.kirchspiel === null && next.parish === null;
  if (next.highlightsOnly && !prev.highlightsOnly && noArea) return "overview";
  if (prev.kirchspiel === next.kirchspiel && prev.parish === next.parish) return undefined;
  if (noArea) return "overview";
  const whole: Filters = { ...DEFAULT_FILTERS, date: "all", kirchspiel: next.kirchspiel, parish: next.parish };
  const area = boundsOf(applyFilters(features, whole, { now }), within);
  if (!area) return "overview";
  const dx = (area.east - area.west) * AREA_MARGIN;
  const dy = (area.north - area.south) * AREA_MARGIN;
  return { west: area.west - dx, south: area.south - dy, east: area.east + dx, north: area.north + dy };
}

const DATE_NAMES: Record<Exclude<DateFilter, "range">, string> = {
  all: "Alle Termine",
  today: "Heute",
  week: "Nächste 7 Tage",
  weekend: "Wochenende",
};

/** `2026-12-24` → `24.12.` */
function shortDay(tag?: string): string | null {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(tag ?? "");
  return m ? `${m[2]}.${m[1]}.` : null;
}

function rangeName(von?: string, bis?: string): string {
  const [a, b] = [shortDay(von), shortDay(bis)].filter((x): x is string => x !== null);
  if (!a) return "Zeitraum";
  if (!b || a === b) return a;
  return (von as string) <= (bis as string) ? `${a}–${b}` : `${b}–${a}`;
}

export interface ActiveFilter {
  key: "query" | "tips" | "date" | "parish" | "kirchspiel" | "category";
  label: string;
  /** Änderung, die nur diesen Filter aufhebt. */
  clear: Partial<Filters>;
}

/** Was gerade gilt, in der Reihenfolge der Wirkung; die Suche und die Tipps setzen den Zeitraum außer Kraft. */
export function activeFilters(filters: Filters, categories: string[] = []): ActiveFilter[] {
  const active: ActiveFilter[] = [];
  const query = (filters.query ?? "").replace(/\s+/g, " ").trim();
  if (searchKey(query) !== "") active.push({ key: "query", label: `Suche „${query}“`, clear: { query: undefined } });
  else if (filters.highlightsOnly) active.push({ key: "tips", label: "Tipps", clear: { highlightsOnly: false } });
  else if (filters.date !== "all")
    active.push({
      key: "date",
      label: filters.date === "range" ? rangeName(filters.rangeFrom, filters.rangeTo) : DATE_NAMES[filters.date],
      clear: { date: "all", rangeFrom: undefined, rangeTo: undefined },
    });
  if (filters.parish) active.push({ key: "parish", label: parishLabel(filters.parish), clear: { parish: null } });
  else if (filters.kirchspiel)
    active.push({ key: "kirchspiel", label: `Kirchspiel ${filters.kirchspiel}`, clear: { kirchspiel: null } });
  if (filters.category) {
    const key = filters.category;
    active.push({
      key: "category",
      label: categories.find((c) => c.trim().toLowerCase() === key) ?? key,
      clear: { category: null },
    });
  }
  return active;
}

/** Arten für den Filter: die Liste des Servers, ohne Netz aus den gespeicherten Terminen abgeleitet. */
export function categoryTitles(server: FeedCategory[] | undefined, features: EventFeature[], max = 14): string[] {
  if (server && server.length > 0) return server.slice(0, max).map((c) => c.title);
  const counts = new Map<string, number>();
  for (const f of features)
    for (const c of f.properties.categories) counts.set(c.title, (counts.get(c.title) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([title]) => title);
}

/** Sortiert nach Startzeit aufsteigend. */
export function sortByStart(features: EventFeature[]): EventFeature[] {
  return [...features].sort(
    (a, b) => new Date(a.properties.startUtc).getTime() - new Date(b.properties.startUtc).getTime()
  );
}

/** Formatiert Start (+ optional Ende) in Berlin-Zeit, deutsch. */
export function formatEventTime(startUtc: string, endUtc?: string, allDay?: boolean, showEnd = true): string {
  const start = new Date(startUtc);
  const dateFmt = eventDateFmt();
  const timeFmt = eventTimeFmt();
  const datePart = dateFmt.format(start);
  if (allDay) return `${datePart} · ganztägig`;
  const startTime = timeFmt.format(start);
  if (showEnd && endUtc) {
    const end = new Date(endUtc);
    // Über Jahr, Monat und Tag, nur der Monatstag hielt 21.08. → 21.09. für eintägig.
    const sameDayEnd = sameDay(berlinParts(startUtc), berlinParts(endUtc));
    if (sameDayEnd) return `${datePart} · ${startTime}–${timeFmt.format(end)} Uhr`;
  }
  return `${datePart} · ${startTime} Uhr`;
}
