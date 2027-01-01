// Was als Nutzung gezählt wird; ohne Komponenten, damit Tests es prüfen.
import { berlinDayKey, displayTitle, parishesLabel } from "@moinkark/shared";
import { searchKey, type Filters } from "./filters";
import type { EREIGNISSE } from "./analytics";

export type OpenSource = (typeof EREIGNISSE)["termin-geoeffnet"]["quelle"][number];
export type FilterName = (typeof EREIGNISSE)["filter-genutzt"]["filter"][number];

/** Merkmale fürs Öffnen eines Termins; ohne Termin (Tipp neben einen Pin) gibt es nichts zu zählen. */
export function openEventUsage(id: number | null, quelle: OpenSource): { quelle: OpenSource } | null {
  return id === null ? null : { quelle };
}

/** Angaben zu einem gemerkten Termin; das Datum trennt gleichnamige, etwa jeden Sonntag „Gottesdienst“. */
export function savedEventUsage(p: Parameters<typeof displayTitle>[0] & Parameters<typeof parishesLabel>[0] & { startUtc: string }) {
  const tag = berlinDayKey(new Date(p.startUtc)).split("-").reverse().join(".");
  return { termin: `${displayTitle(p)} (${tag})`, gemeinde: parishesLabel(p) || "ohne Angabe" };
}

/** Welche Filter eine Änderung benutzt hat; die Suche zählt `searchUsage`, sonst zählte jeder Buchstabe. */
export function filterUsage(prev: Filters, next: Filters, reset = false): FilterName[] {
  const used: FilterName[] = [];
  if (prev.date !== next.date) used.push("zeit");
  if (prev.kirchspiel !== next.kirchspiel) used.push("kirchspiel");
  // Ein neues Kirchspiel leert die Gemeinde; das ist keine eigene Wahl.
  else if (prev.parish !== next.parish) used.push("gemeinde");
  if (prev.category !== next.category) used.push("art");
  if (prev.highlightsOnly !== next.highlightsOnly) used.push("tipps");
  if (!reset) return used;
  const searchCleared = searchKey(prev.query ?? "") !== searchKey(next.query ?? "");
  return used.length > 0 || searchCleared ? ["zuruecksetzen"] : [];
}

/** Ob zwischen Öffnen und Schließen des Filters eine neue Suche entstanden ist. */
export function searchUsage(queryAtOpen: string, queryAtClose: string): boolean {
  const after = searchKey(queryAtClose);
  return after !== "" && after !== searchKey(queryAtOpen);
}
