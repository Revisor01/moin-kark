// Aggregiert Events aller 14 Orgs zu einem deduplizierten GeoJSON.

import {
  normalizeKey,
  type EventFeature,
  type EventFeatureCollection,
  type FeedCategory,
} from "@moinkark/shared";
import { fetchOrgEvents, fmtDate, type CdEvent } from "./churchdesk.js";
import { toFeature } from "./geojson.js";
import { isDynamicallyExcludedCategory } from "./locations.js";
import { dropCrossOrgDuplicates, isExcludedEvent, isPublicByTitle } from "./ausschluss.js";
import { keepNextHighlights } from "./tipps.js";
import { loadOrgs, missingOrgIds } from "./orgs.js";

/** Spezifität einer Org fürs Kirchspiel-Label bei Doppel-Events. */
function specificity(orgId: number): number {
  if (orgId === 2596) return 0; // Dach
  if ([2720, 2725, 2729, 6572].includes(orgId)) return 1; // Kirchspiele
  return 2; // Einzelgemeinden
}

/** Nicht öffentliche Kategorien (normalisiert); weitere lassen sich über /admin ausschließen. */
export const EXCLUDED_CATEGORIES = new Set<string>([
  "externe buchung",
  "interne veranstaltungen",
  "mitarbeiterbesprechung",
  "kirchengemeinderatssitzung",
  "amtshandlungen -intern-",
  "konfirmanden",
  "konfirmand:innen",
  "konfirmand*innen",
  "konfirmand_innen",
  "konfirmand/innen",
  "konfirmandinnen",
  "konfirmandinnen und konfirmanden",
  "konfirmandenunterricht",
  "konfirmandenarbeit",
  "konfis",
]);

/** Kategorie-Vergleich mit derselben Normalisierung wie /admin, sonst greifen Ausschlüsse bei doppelten Leerzeichen nicht. */
function isExcludedCategory(title: string): boolean {
  const t = normalizeKey(title);
  return EXCLUDED_CATEGORIES.has(t) || isDynamicallyExcludedCategory(t);
}

function isExcluded(ev: Pick<CdEvent, "categories">): boolean {
  return (ev.categories ?? []).some((c) => isExcludedCategory(c.title));
}

/** Interne Kategorien heißen öffentlich „Treffpunkt“, sonst stünde „Externe Buchung“ am Termin. */
function withPublicCategories(ev: CdEvent): CdEvent {
  return {
    ...ev,
    categories: ev.categories?.map((c) => (isExcludedCategory(c.title) ? { ...c, title: "Treffpunkt" } : c)),
  };
}

/** Letzte erfolgreiche Antwort je Organisation, Ersatz bei einem Ausfall. */
const lastGood = new Map<number, CdEvent[]>();

/** Termine der letzten Antwort, die im neuen Fenster noch nicht vorbei sind. */
function keptEvents(orgId: number, from: Date): CdEvent[] {
  const firstDay = fmtDate(from);
  return (lastGood.get(orgId) ?? []).filter((ev) => {
    const end = new Date(ev.endDate || ev.startDate);
    return !Number.isNaN(end.getTime()) && fmtDate(end) >= firstDay;
  });
}

export async function buildFeatureCollection(
  from: Date,
  to: Date
): Promise<EventFeatureCollection> {
  const orgs = loadOrgs();

  const settled = await Promise.allSettled(
    orgs.map((org) => fetchOrgEvents(org, from, to).then((events) => ({ org, events })))
  );

  let orgsOk = 0;
  // IDs der ausgefallenen Orgs, sonst hielte die App deren Termine für abgesagt.
  const orgsFailedIds: number[] = [];
  // Map id → {feature, specificity} für Dedup mit „spezifischere Org gewinnt".
  const byId = new Map<number, { feature: EventFeature; spec: number }>();

  settled.forEach((r, i) => {
    const org = orgs[i];
    if (r.status !== "fulfilled") {
      orgsFailedIds.push(org.id);
      console.error(`[aggregate] Org ${org.id}: Fetch fehlgeschlagen:`, r.reason?.message ?? r.reason);
    } else {
      orgsOk++;
      lastGood.set(org.id, r.value.events);
    }
    const events = r.status === "fulfilled" ? r.value.events : keptEvents(org.id, from);
    for (const ev of events) {
      // Ein kaputter Datensatz darf nicht den Refresh aller Gemeinden kippen.
      try {
        if ((isExcluded(ev) && !isPublicByTitle(ev)) || isExcludedEvent(ev)) continue;
        const spec = specificity(org.id);
        const existing = byId.get(ev.id);
        if (existing && existing.spec >= spec) continue; // schon spezifischer erfasst
        byId.set(ev.id, { feature: toFeature(withPublicCategories(ev), org.id), spec });
      } catch (e: any) {
        console.error(
          `[aggregate] Org ${org.id}: Event ${ev?.id} übersprungen (unbrauchbarer Datensatz):`,
          e?.message ?? e
        );
      }
    }
  });

  // Bei Totalausfall werfen statt leer liefern, sonst ersetzen alle Geräte ihren Bestand durch nichts.
  if (orgsOk === 0) {
    throw new Error(`Alle ${orgs.length} Org-Fetches fehlgeschlagen — alter Datenstand bleibt stehen.`);
  }

  const features = keepNextHighlights(dropCrossOrgDuplicates([...byId.values()]), from);
  const withEventCoords = features.filter((f) => f.properties.coordSource === "event").length;

  return {
    type: "FeatureCollection",
    features,
    meta: {
      generatedAt: new Date().toISOString(),
      from: from.toISOString(),
      to: to.toISOString(),
      // Das Fenster, das ChurchDesk wirklich bekommt: Berliner Kalendertage.
      windowFrom: fmtDate(from),
      windowTo: fmtDate(to),
      total: features.length,
      withEventCoords,
      withFallbackCoords: features.length - withEventCoords,
      orgsOk,
      orgsFailed: orgsFailedIds.length,
      orgsFailedIds,
      orgsConfigured: orgs.length,
      orgsMissing: missingOrgIds().length,
    },
  };
}

/** Kategorien für die Filter-Chips, nach Titel dedupliziert und mit Häufigkeit. */
export function extractCategories(
  fc: EventFeatureCollection
): FeedCategory[] {
  const map = new Map<string, FeedCategory>();
  for (const f of fc.features) {
    for (const c of f.properties.categories) {
      const key = normalizeKey(c.title);
      const existing = map.get(key);
      if (existing) existing.count++;
      else map.set(key, { title: c.title.trim(), color: c.color, count: 1 });
    }
  }
  return [...map.values()].sort(
    (a, b) => b.count - a.count || a.title.localeCompare(b.title, "de")
  );
}
