// Hinweis, wenn ohne Netz ein älterer Stand der Termine zu sehen ist.

const BERLIN = "Europe/Berlin";
const dayKey = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: BERLIN, year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
const time = (ms: number) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: BERLIN, hour: "2-digit", minute: "2-digit" }).format(ms);
const date = (ms: number) =>
  new Intl.DateTimeFormat("de-DE", { timeZone: BERLIN, weekday: "short", day: "2-digit", month: "short" }).format(ms);

export interface StaleInput {
  /** Der letzte Abruf ist gescheitert. */
  isError: boolean;
  /** Zeitpunkt der Daten aus dem Netz in dieser Sitzung, 0 ohne solche Daten. */
  dataUpdatedAt: number;
  /** Zeitpunkt des gespeicherten Stands, `null` ohne ihn. */
  cacheTs: number | null;
}

/** Seit wann der gezeigte Stand gilt, wenn er nicht frisch ist; sonst `null`. */
export function staleSince({ isError, dataUpdatedAt, cacheTs }: StaleInput): number | null {
  if (!isError) return null;
  if (dataUpdatedAt > 0) return dataUpdatedAt;
  return cacheTs;
}

/** „Keine Verbindung. Stand: heute, 09:15 Uhr“ */
export function staleNoticeText(since: number, now: number): string {
  const day = dayKey(since);
  const when =
    day === dayKey(now) ? "heute" : day === dayKey(now - 86400_000) ? "gestern" : date(since);
  return `Keine Verbindung. Stand: ${when}, ${time(since)} Uhr`;
}
