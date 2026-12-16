// Abruftakt gegen ChurchDesk: tagsüber alle 20 Minuten, nachts stündlich.

const MIN = 60_000;
const DAY_MS = 20 * MIN;
const NIGHT_MS = 60 * MIN;
const RETRY_MS = 5 * MIN;
const NIGHT_FROM = 21;
const NIGHT_TO = 7;

/** Zwei Nachtläufe plus Puffer; kürzer schlüge die Überwachung bei normalem Nachttakt Alarm. */
export const STALE_AFTER_MS = 2 * NIGHT_MS + 10 * MIN;

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Abstand bis zum nächsten Abruf; der letzte der Nacht endet um 7 Uhr. */
export function refreshIntervalMs(now: Date = new Date()): number {
  const [h, m] = clock.format(now).split(":").map(Number);
  if (h >= NIGHT_TO && h < NIGHT_FROM) return DAY_MS;
  if (h >= NIGHT_FROM) return NIGHT_MS;
  return Math.min(NIGHT_MS, (NIGHT_TO * 60 - (h * 60 + m)) * MIN);
}

/** Ruft `run` sofort und dann im Takt auf; meldet `run` einen Ausfall, folgt einmal ein früher Versuch. */
export function startRefreshLoop(run: () => Promise<boolean>): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let retried = false;

  const tick = async (): Promise<void> => {
    const startedAt = Date.now();
    const complete = await run();
    if (stopped) return;
    const regular = refreshIntervalMs(new Date(startedAt));
    const retry = !complete && !retried;
    retried = retry;
    const wait = retry ? Math.min(RETRY_MS, regular) : regular;
    // Ab Beginn gerechnet, damit der Takt dem Ablauf des Zwischenspeichers zuvorkommt.
    timer = setTimeout(() => void tick(), Math.max(0, startedAt + wait - Date.now()));
    // Node soll wegen des Timers nicht am Beenden gehindert werden.
    timer.unref?.();
  };

  void tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
