// Kartenstil auf OpenFreeMap-Tiles; Web und Native nutzen dieselben Layer, nativ über toNativeStyle().

import { alpha, mapColors } from "./theme";

const TILES = "https://tiles.openfreemap.org/planet";
const GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";

// Dithmarschen-Kartengrenzen + Startansicht. Kartengeometrie, kein Design-Wert.
/** Rand beim Einpassen: oben die Knöpfe, unten die Liste. */
export function fitPadding(coveredBottom: number) {
  return { top: 72, right: 32, bottom: 32 + coveredBottom, left: 32 };
}

/** Rand der Übersicht: schmaler, die Knöpfe liegen dort außerhalb der Kreisgrenze. */
export function overviewPadding(coveredBottom: number) {
  return { top: 16, right: 12, bottom: 12 + coveredBottom, left: 12 };
}

export const DITHMARSCHEN = {
  center: [9.0, 54.13] as [number, number], // [lng, lat]
  zoom: 9.4,
  /** Grenzen als [west, south, east, north], wie MapLibre auf beiden Plattformen sie erwartet. */
  // West bei 7.7, damit Helgoland erreichbar ist.
  bounds: [7.7, 53.8, 9.6, 54.5] as [number, number, number, number],
  /** Festland ohne Helgoland und Trischen, darauf passt die Übersicht ein. */
  mainland: [8.807, 53.877, 9.445, 54.379] as [number, number, number, number],
  // MapLibre GL hält den ganzen Bildschirm in den Grenzen, auch den Teil unter der Liste; nativ zählt nur die Mitte.
  webBounds: [7.3, 53.2, 10.3, 54.8] as [number, number, number, number],
};

// Vollständiger Style als Objekt (statt URL) → volle Farbkontrolle.
export const MAP_STYLE: any = {
  version: 8,
  glyphs: GLYPHS,
  sources: {
    openmaptiles: {
      type: "vector",
      url: TILES,
    },
  },
  layers: [
    // Land / Hintergrund — warmer Sand.
    {
      id: "background",
      type: "background",
      paint: { "background-color": mapColors.land },
    },
    // Grünflächen / Wald / Parks — dezentes Salzwiesen-Grün.
    {
      id: "landcover",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "landcover",
      paint: { "fill-color": mapColors.green, "fill-opacity": 0.7 },
    },
    {
      id: "park",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "park",
      paint: { "fill-color": mapColors.green, "fill-opacity": 0.5 },
    },
    // Wasser — Nordsee-Blau.
    {
      id: "water",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "water",
      paint: { "fill-color": mapColors.water },
    },
    {
      id: "waterway",
      type: "line",
      source: "openmaptiles",
      "source-layer": "waterway",
      paint: { "line-color": mapColors.water, "line-width": 1.2 },
    },
    // Gebäude — sehr dezent, erst ab Zoom 14.
    {
      id: "building",
      type: "fill",
      source: "openmaptiles",
      "source-layer": "building",
      minzoom: 14,
      paint: { "fill-color": mapColors.building, "fill-opacity": 0.6 },
    },
    // Straßen — reduziert: nur eine ruhige Sand-Linie, Hauptstraßen etwas kräftiger.
    {
      id: "road-minor",
      type: "line",
      source: "openmaptiles",
      "source-layer": "transportation",
      minzoom: 11,
      filter: ["in", "class", "minor", "service", "track"],
      paint: {
        "line-color": mapColors.road,
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.4, 16, 2],
      },
    },
    {
      id: "road-major",
      type: "line",
      source: "openmaptiles",
      "source-layer": "transportation",
      filter: ["in", "class", "primary", "secondary", "tertiary", "trunk", "motorway"],
      paint: {
        "line-color": mapColors.road,
        "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 12, 2.5, 16, 6],
      },
    },
    // Grenzen — dezent gestrichelt.
    {
      id: "boundary",
      type: "line",
      source: "openmaptiles",
      "source-layer": "boundary",
      filter: ["<=", "admin_level", 6],
      paint: {
        "line-color": mapColors.boundary,
        "line-width": 0.8,
        "line-dasharray": [3, 2],
        "line-opacity": 0.6,
      },
    },
    // Bis Zoom 12 nur `city`/`town`; nach `rank` geht nicht, Büsum und Weiler tragen denselben Rang.
    {
      id: "place-labels",
      type: "symbol",
      source: "openmaptiles",
      "source-layer": "place",
      filter: [
        "match",
        ["get", "class"],
        ["city", "town"],
        true,
        ["village"],
        [">=", ["zoom"], 12],
        false,
      ],
      layout: {
        // Rückfall auf `name`, weil `name:de` bei den meisten Orten in Dithmarschen leer ist.
        "text-field": ["coalesce", ["get", "name:de"], ["get", "name"]],
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 8, 11, 13, 16],
        "text-max-width": 8,
        "symbol-sort-key": ["coalesce", ["get", "rank"], 99],
      },
      paint: {
        "text-color": mapColors.label,
        "text-halo-color": mapColors.land,
        "text-halo-width": 1.6,
      },
    },
  ],
};

// --- Fog of War + Umriss des Kirchenkreises (Paint, beide Plattformen) ---
export const fogPaint = { "fill-color": mapColors.fog, "fill-opacity": alpha.fog };
export const outlinePaint = { "line-color": mapColors.outline, "line-width": 3, "line-opacity": 0.9 };

// --- Standort-Marker („Du bist hier") ---
export const userMarker = {
  color: mapColors.user,
  ring: mapColors.ring,
  ringWidth: 3,
  haloOpacity: alpha.halo,
};

// --- Event-Layer (Cluster + Pins) ---
export const SOURCE_ID = "events";
export const CLUSTER_LAYER = "clusters";
const CLUSTER_COUNT_LAYER = "cluster-count";
export const POINT_LAYER = "unclustered-point";

export const sourceConfig = {
  type: "geojson" as const,
  cluster: true,
  clusterMaxZoom: 13,
  clusterRadius: 48,
};

// Cluster-Kreise: Teal, weicher weißer Ring, Größe nach Anzahl.
export const clusterLayer = {
  id: CLUSTER_LAYER,
  type: "circle" as const,
  source: SOURCE_ID,
  filter: ["has", "point_count"] as any,
  paint: {
    "circle-color": mapColors.cluster,
    "circle-opacity": 0.94,
    "circle-radius": ["step", ["get", "point_count"], 16, 5, 20, 15, 26, 40, 34] as any,
    "circle-stroke-width": 3,
    "circle-stroke-color": mapColors.ring,
  },
};

export const clusterCountLayer = {
  id: CLUSTER_COUNT_LAYER,
  type: "symbol" as const,
  source: SOURCE_ID,
  filter: ["has", "point_count"] as any,
  layout: {
    "text-field": ["get", "point_count_abbreviated"] as any,
    "text-font": ["Noto Sans Bold"] as any,
    "text-size": 13,
    // Nie ausblenden, aber auch keine Ortsnamen verdrängen.
    "text-allow-overlap": true as any,
    "text-ignore-placement": true as any,
  },
  paint: { "text-color": mapColors.ring },
};

// Einzel-Pins: Koralle, weißer Ring.
export const pointLayer = {
  id: POINT_LAYER,
  type: "circle" as const,
  source: SOURCE_ID,
  filter: ["!", ["has", "point_count"]] as any,
  paint: {
    "circle-color": mapColors.pin,
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 9, 6, 14, 9] as any,
    "circle-stroke-width": 2.5,
    "circle-stroke-color": mapColors.ring,
  },
};

/** Schreibt Layer in die camelCase-Form, die MapLibre RN v11 erwartet. */
export function toNativeStyle(...parts: Record<string, unknown>[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const part of parts) {
    for (const [key, value] of Object.entries(part)) {
      out[key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value;
    }
  }
  return out;
}
