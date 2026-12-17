// Plattformneutraler Typ; Metro wählt EventMap.web.tsx oder EventMap.native.tsx.
import type { EventFeature, LatLng } from "@moinkark/shared";
import type { Bounds } from "../lib/filters";

export interface EventMapProps {
  features: EventFeature[];
  onSelect: (id: number | null) => void;
  /** Eigener Standort — zeigt „Du bist hier"-Marker. */
  userLocation?: LatLng | null;
  /** Wird beim Verschieben/Zoomen mit den sichtbaren Bounds aufgerufen. */
  onBoundsChange?: (bounds: Bounds) => void;
  /** Zähler: bei Erhöhung fliegt die Karte zum userLocation (für „Zu mir"-Button/Chip). */
  flyToUserToken?: number;
  /** Zähler: bei Erhöhung fliegt die Karte auf die Dithmarschen-Übersicht (Fallback bei fernem Standort). */
  flyToOverviewToken?: number;
  /** Gebiet, auf das die Karte zoomt; jedes neue Objekt löst einen Flug aus. */
  focusBounds?: Bounds | null;
  /** Vom Listen-Blatt verdeckte Höhe am unteren Rand in Punkten. */
  coveredBottom?: number;
}

// Fallback-Export (Bundler überschreibt per Plattform-Suffix).
export { default } from "./EventMap.web";
