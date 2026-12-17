// Bildnachweis aus dem Feld der Gemeinde, bereinigt; der Server prüft damit, ob es einen gibt.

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

/** Zeile unter dem Bild im Termin. */
export function imageCreditLine(raw?: string | null): string | null {
  const name = imageCredit(raw);
  return name ? `Bild: ${name}` : null;
}
