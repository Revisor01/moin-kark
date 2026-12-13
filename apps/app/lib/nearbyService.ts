// Kachel „Nächster Gottesdienst in der Nähe“: Auswahl und Beschriftung, ohne Komponenten.
import type { EventFeature, LatLng } from "@moinkark/shared";
import { distanceKm, formatEventTime } from "./filters";

/** Weiter fährt für einen Gottesdienst kaum jemand; darüber bleibt die Kachel weg. */
export const NEARBY_RADIUS_KM = 15;

export interface NearbyService {
  feature: EventFeature;
  km: number;
}

function isService(f: EventFeature): boolean {
  return f.properties.categories.some((c) => c.title.trim().toLowerCase().startsWith("gottesdienst"));
}

/** Der zeitlich nächste, noch nicht begonnene Gottesdienst im Umkreis; bei gleichem Beginn der nähere. */
export function nextServiceNearby(
  features: EventFeature[],
  location: LatLng | null | undefined,
  now: Date,
  radiusKm = NEARBY_RADIUS_KM
): NearbyService | null {
  if (!location) return null;
  let best: (NearbyService & { start: number }) | null = null;
  for (const feature of features) {
    if (!isService(feature)) continue;
    const start = new Date(feature.properties.startUtc).getTime();
    if (!Number.isFinite(start) || start <= now.getTime()) continue;
    const [lng, lat] = feature.geometry.coordinates;
    const km = distanceKm(location, { lat, lng });
    if (!Number.isFinite(km) || km > radiusKm) continue;
    if (!best || start < best.start || (start === best.start && km < best.km)) best = { feature, km, start };
  }
  return best ? { feature: best.feature, km: best.km } : null;
}

/** „800 m“, „1,4 km“, „12 km“ */
export function distanceLabel(km: number): string {
  if (km < 0.95) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  if (km < 9.95) return `${km.toFixed(1).replace(".", ",")} km`;
  return `${Math.round(km)} km`;
}

/** Zeile unter der Überschrift der Kachel: Zeit, Ort, Entfernung. */
export function nearbyServiceLine({ feature, km }: NearbyService): string {
  const p = feature.properties;
  const ort = p.locationName?.trim() || p.city?.trim();
  return [formatEventTime(p.startUtc, undefined, p.allDay, false), ort, distanceLabel(km)]
    .filter(Boolean)
    .join(" · ");
}
