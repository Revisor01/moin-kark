// Android-Zurücktaste: welche Ebene schließt sich, sonst ginge die App in den Hintergrund.

export interface OpenLayers {
  /** Einführung, liegt über allem. */
  tourOpen?: boolean;
  eventOpen: boolean;
  filtersOpen: boolean;
  profileOpen: boolean;
  /** Seite „Bildnachweise und Lizenzen“, liegt über dem Profil. */
  licensesOpen: boolean;
}

export type BackTarget = "tour" | "event" | "filters" | "licenses" | "profile";

/** Oberste offene Ebene (Einführung, Termin, Filter, Lizenzen, Profil), `null` wenn nichts offen ist. */
export function resolveBackPress(layers: OpenLayers): BackTarget | null {
  if (layers.tourOpen) return "tour";
  if (layers.eventOpen) return "event";
  if (layers.filtersOpen) return "filters";
  if (layers.profileOpen) return layers.licensesOpen ? "licenses" : "profile";
  return null;
}
