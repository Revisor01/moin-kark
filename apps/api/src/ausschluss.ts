// Titelregeln für Termine, die öffentlich im Kalender stehen, aber nicht in den Feed gehören, und Dubletten zwischen Organisationen.

import { normalizeKey, type EventFeature } from "@moinkark/shared";
import type { CdEvent } from "./churchdesk.js";

/** Muster auf dem normalisierten Titel. */
const TITEL: RegExp[] = [
  // Internes; von den Proben nur die fürs Krippenspiel, Chorproben sind Einladungen zum Mitsingen.
  /krippenspiel.*prob(e|en)(?!\p{L})|prob(e|en)(?!\p{L}).*krippenspiel/u,
  /besprechung(en)?(?!\p{L})/u,
  /^besuchsdienst$/,
  /^konfi-?zeit(?!\p{L})/u,
  // Kita und Schule unter sich; „mit der Kita“ bleibt, das ist ein offener Gottesdienst.
  /(andacht|gottesdienst) ((der|für die) )?(kita|kindergarten)(?!\p{L})/u,
  /gottesdienst (der|für die) (\p{L}*schule|.*klassen)(?!\p{L})/u,
  // Fremde Veranstalter in Gemeinderäumen
  /spielmanns- und fanfarenzug/,
  /^landfrauenverein/,
  /^terziano chor$/,
  /büttpedders/,
  /^städtische seniorenweihnachtsfeier$/,
];

/** Einzelne Dubletten, die zwei Gemeinden unter verschiedenen Titeln führen. */
const EINZELTERMINE = new Set<number>([69179820]);

/** Gehört der Termin nach Titel oder ID nicht in den Feed? */
export function isExcludedEvent(ev: Pick<CdEvent, "id" | "title">): boolean {
  if (EINZELTERMINE.has(ev.id)) return true;
  const titel = normalizeKey(ev.title ?? "").replace(/^abgesagt\s*[-–:]\s*/, "");
  return TITEL.some((re) => re.test(titel));
}

/** Öffentliche Termine, die Gemeinden in einer internen Kategorie führen. */
const OEFFENTLICH: RegExp[] = [/^lebendiger adventskalender(?!\p{L})/u, /^adventsoase(?!\p{L})/u, /^schnupperstunde(?!\p{L})/u];

/** Gehört der Termin trotz ausgeschlossener Kategorie in den Feed? */
export function isPublicByTitle(ev: Pick<CdEvent, "title">): boolean {
  const titel = normalizeKey(ev.title ?? "");
  return OEFFENTLICH.some((re) => re.test(titel));
}

function bigramme(s: string): string[] {
  const t = normalizeKey(s).replace(/[^\p{L}\p{N}]/gu, "");
  return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2));
}

/** Ähnlichkeit zweier Titel von 0 bis 1 (Dice-Koeffizient), fängt Tippfehler und Zusätze ab. */
function aehnlichkeit(a: string, b: string): number {
  const x = bigramme(a);
  const rest = bigramme(b);
  const summe = x.length + rest.length;
  if (summe === 0) return 0;
  let treffer = 0;
  for (const g of x) {
    const i = rest.indexOf(g);
    if (i < 0) continue;
    treffer++;
    rest.splice(i, 1);
  }
  return (2 * treffer) / summe;
}

const AEHNLICH_AB = 0.6;

/** Entfernt Termine, die eine spezifischere Organisation für dieselbe Gemeinde zur selben Zeit ähnlich betitelt führt. */
export function dropCrossOrgDuplicates(
  entries: { feature: EventFeature; spec: number }[]
): EventFeature[] {
  const gruppen = new Map<string, typeof entries>();
  const key = (f: EventFeature) => `${f.properties.startUtc}|${normalizeKey(f.properties.parish ?? "")}`;
  for (const e of entries) {
    if (!e.feature.properties.parish) continue;
    const k = key(e.feature);
    const g = gruppen.get(k);
    if (g) g.push(e);
    else gruppen.set(k, [e]);
  }
  return entries
    .filter(
      (e) =>
        !(gruppen.get(key(e.feature)) ?? []).some(
          (o) =>
            o.spec > e.spec &&
            aehnlichkeit(o.feature.properties.title, e.feature.properties.title) >= AEHNLICH_AB
        )
    )
    .map((e) => e.feature);
}
