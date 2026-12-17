// Je Gemeinde gilt nur der nächste gekennzeichnete Termin als Tipp.

import type { EventFeature } from "@moinkark/shared";

function isOver(f: EventFeature, now: Date): boolean {
  const end = Date.parse(f.properties.endUtc || f.properties.startUtc);
  return !Number.isNaN(end) && end < now.getTime();
}

/** Nimmt allen späteren Tipps einer Gemeinde die Kennzeichnung; gemeinsame Termine zählen für jede beteiligte. */
export function keepNextHighlights(features: EventFeature[], now: Date): EventFeature[] {
  const taken = new Set<string>();
  const keep = new Set<number>();
  const tips = features
    .filter((f) => f.properties.highlight && !isOver(f, now))
    .sort((a, b) => a.properties.startUtc.localeCompare(b.properties.startUtc) || a.properties.id - b.properties.id);
  for (const { properties: p } of tips) {
    const parishes = p.parishes ?? [p.parish ?? p.orgName];
    if (parishes.every((name) => taken.has(name))) continue;
    keep.add(p.id);
    for (const name of parishes) taken.add(name);
  }
  return features.map((f) =>
    f.properties.highlight && !keep.has(f.properties.id)
      ? { ...f, properties: { ...f.properties, highlight: undefined } }
      : f
  );
}
