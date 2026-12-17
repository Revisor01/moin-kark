// Bildnachweis aus dem Feld der Gemeinde, bereinigt für die Seite „Bildnachweise und Lizenzen“.
import { displayTitle, type EventFeature } from "@moinkark/shared";

const EMPTY = new Set(["null", "undefined", "unbekannt", "keine", "n/a"]);

/** Der Nachweis ohne Vorsatz wie „©“ oder „Foto:“; `null`, wenn die Gemeinde nichts Brauchbares eingetragen hat. */
export function imageCredit(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:©|\(c\)|(?:copyright|foto|bild|quelle)\s*:)\s*/i, "")
    .trim();
  if (!/[\p{L}\p{N}]/u.test(name) || EMPTY.has(name.toLowerCase())) return null;
  return name;
}

export interface ImageCreditGroup {
  name: string;
  titles: string[];
}

/** Nachweise aller Terminbilder, nach Namen sortiert, mit den Terminen dazu. */
export function imageCreditGroups(features: EventFeature[]): ImageCreditGroup[] {
  const groups = new Map<string, Set<string>>();
  for (const { properties: p } of features) {
    const name = p.image?.url ? imageCredit(p.image.copyright) : null;
    if (!name) continue;
    const titles = groups.get(name) ?? new Set<string>();
    titles.add(displayTitle(p));
    groups.set(name, titles);
  }
  return [...groups]
    .map(([name, titles]) => ({ name, titles: [...titles] }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}
