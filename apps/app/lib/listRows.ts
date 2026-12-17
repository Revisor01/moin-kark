// Zeilen der Terminliste: Termine mit Tages-Überschriften, samt Position jeder Zeile.
import type { EventFeature } from "@moinkark/shared";
import { LIST_PADDING_TOP, dayHeaderHeight, rowHeight } from "./listLayout";

export type ListRow =
  | { kind: "day"; key: string; label: string }
  | { kind: "event"; key: string; feature: EventFeature };

// Einmal je Modul, weil der Bau eines Formatters teuer ist und die Liste ihn je Termin braucht.
const keyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const berlinDayKey = (d: Date) => keyFmt.format(d);

const dayFmt = new Intl.DateTimeFormat("de-DE", {
  timeZone: "Europe/Berlin",
  weekday: "long",
  day: "numeric",
  month: "long",
});

/** Kalendertag nach `key` (`YYYY-MM-DD`), über den Mittag gerechnet, damit die Zeitumstellung nichts verschiebt. */
function nextDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1, 12)).toISOString().slice(0, 10);
}

/** „Heute“, „Morgen“, sonst „Freitag, 25. Dezember“; schon laufende Termine von gestern zählen zu heute. */
export function dayLabel(startUtc: string, now: Date): { key: string; label: string } {
  const today = berlinDayKey(now);
  const start = new Date(startUtc);
  const raw = berlinDayKey(start);
  const key = raw < today ? today : raw;
  if (key === today) return { key, label: "Heute" };
  if (key === nextDayKey(today)) return { key, label: "Morgen" };
  return { key, label: dayFmt.format(start) };
}

/** Nach Beginn sortierte Termine mit einer Überschrift vor dem ersten Termin jedes Tages. */
export function buildRows(features: EventFeature[], now: Date): ListRow[] {
  const rows: ListRow[] = [];
  let current = "";
  for (const feature of features) {
    const day = dayLabel(feature.properties.startUtc, now);
    if (day.key !== current) {
      current = day.key;
      rows.push({ kind: "day", key: `day-${day.key}`, label: day.label });
    }
    rows.push({ kind: "event", key: String(feature.properties.id), feature });
  }
  return rows;
}

/** Höhe einer Zeile; Termine tragen den Abstand zur nächsten Zeile in sich. */
export function rowLength(row: ListRow, fontScale = 1): number {
  return row.kind === "day" ? dayHeaderHeight(fontScale) : rowHeight(fontScale);
}

/** Position jeder Zeile für getItemLayout, damit die Liste rechnet statt misst. */
export function rowLayouts(rows: ListRow[], fontScale = 1): { length: number; offset: number }[] {
  let offset = LIST_PADDING_TOP;
  return rows.map((row) => {
    const length = rowLength(row, fontScale);
    const layout = { length, offset };
    offset += length;
    return layout;
  });
}
