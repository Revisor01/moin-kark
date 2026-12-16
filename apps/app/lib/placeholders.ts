// Platzhalterbilder: Ortsmotiv nur bei der eigenen Gemeinde, je Motiv quadratisch (Liste) und `-wide` (Detail), beides auch als `-abend`.

const PH_DEICH = require("../assets/ph-deich.jpg");
const PH_KOHL = require("../assets/ph-kohl.jpg");
const PH_DEICH_WIDE = require("../assets/ph-deich-wide.jpg");
const PH_KOHL_WIDE = require("../assets/ph-kohl-wide.jpg");

/** Neutrale Motive für Gemeinden ohne eigenes Bild (Reihenfolge = Rotation). */
const NEUTRAL = [PH_DEICH, PH_KOHL] as const;
const NEUTRAL_WIDE = [PH_DEICH_WIDE, PH_KOHL_WIDE] as const;
const NEUTRAL_ABEND = [require("../assets/ph-deich-abend.jpg"), require("../assets/ph-kohl-abend.jpg")] as const;
const NEUTRAL_ABEND_WIDE = [
  require("../assets/ph-deich-abend-wide.jpg"),
  require("../assets/ph-kohl-abend-wide.jpg"),
] as const;

/** Motiv je `parish` bzw. `city` in ChurchDesk-Schreibweise (kleingeschrieben); `parish` greift zuerst. */
const ORT_PLACEHOLDERS: Record<string, number> = {
  büsum: require("../assets/ph-buesum.jpg"),
  meldorf: require("../assets/ph-meldorf.jpg"),
  wesselburen: require("../assets/ph-wesselburen.jpg"),
  hennstedt: require("../assets/ph-hennstedt.jpg"),
  brunsbüttel: require("../assets/ph-brunsbuettel.jpg"),
  "st. michaelisdonn": require("../assets/ph-michaelisdonn.jpg"),
  marne: require("../assets/ph-marne.jpg"),
  albersdorf: require("../assets/ph-albersdorf.jpg"),
  burg: require("../assets/ph-burg.jpg"),
  "kg heide": require("../assets/ph-heide.jpg"),
  eddelak: require("../assets/ph-eddelak.jpg"),
  "pahlen und delve": require("../assets/ph-pahlen.jpg"),
  weddingstedt: require("../assets/ph-weddingstedt.jpg"),
  wöhrden: require("../assets/ph-woehrden.jpg"),
  "vereinigte süderdithmarscher köge": require("../assets/ph-koege.jpg"),
  neuenkirchen: require("../assets/ph-neuenkirchen.jpg"),
  "kirche wesseln": require("../assets/ph-wesseln.jpg"),
  "kg hemmingstedt": require("../assets/ph-hemmingstedt.jpg"),
};

/** Dieselben Motive im Panorama-Zuschnitt (Detailansicht). */
const ORT_PLACEHOLDERS_WIDE: Record<string, number> = {
  büsum: require("../assets/ph-buesum-wide.jpg"),
  meldorf: require("../assets/ph-meldorf-wide.jpg"),
  wesselburen: require("../assets/ph-wesselburen-wide.jpg"),
  hennstedt: require("../assets/ph-hennstedt-wide.jpg"),
  brunsbüttel: require("../assets/ph-brunsbuettel-wide.jpg"),
  "st. michaelisdonn": require("../assets/ph-michaelisdonn-wide.jpg"),
  marne: require("../assets/ph-marne-wide.jpg"),
  albersdorf: require("../assets/ph-albersdorf-wide.jpg"),
  burg: require("../assets/ph-burg-wide.jpg"),
  "kg heide": require("../assets/ph-heide-wide.jpg"),
  eddelak: require("../assets/ph-eddelak-wide.jpg"),
  "pahlen und delve": require("../assets/ph-pahlen-wide.jpg"),
  weddingstedt: require("../assets/ph-weddingstedt-wide.jpg"),
  wöhrden: require("../assets/ph-woehrden-wide.jpg"),
  "vereinigte süderdithmarscher köge": require("../assets/ph-koege-wide.jpg"),
  neuenkirchen: require("../assets/ph-neuenkirchen-wide.jpg"),
  "kirche wesseln": require("../assets/ph-wesseln-wide.jpg"),
  "kg hemmingstedt": require("../assets/ph-hemmingstedt-wide.jpg"),
};

/** Dieselben Motive bei Nacht, mit Licht in den Fenstern. */
const ORT_ABEND: Record<string, number> = {
  büsum: require("../assets/ph-buesum-abend.jpg"),
  meldorf: require("../assets/ph-meldorf-abend.jpg"),
  wesselburen: require("../assets/ph-wesselburen-abend.jpg"),
  hennstedt: require("../assets/ph-hennstedt-abend.jpg"),
  brunsbüttel: require("../assets/ph-brunsbuettel-abend.jpg"),
  "st. michaelisdonn": require("../assets/ph-michaelisdonn-abend.jpg"),
  marne: require("../assets/ph-marne-abend.jpg"),
  albersdorf: require("../assets/ph-albersdorf-abend.jpg"),
  burg: require("../assets/ph-burg-abend.jpg"),
  "kg heide": require("../assets/ph-heide-abend.jpg"),
  eddelak: require("../assets/ph-eddelak-abend.jpg"),
  "pahlen und delve": require("../assets/ph-pahlen-abend.jpg"),
  weddingstedt: require("../assets/ph-weddingstedt-abend.jpg"),
  wöhrden: require("../assets/ph-woehrden-abend.jpg"),
  "vereinigte süderdithmarscher köge": require("../assets/ph-koege-abend.jpg"),
  neuenkirchen: require("../assets/ph-neuenkirchen-abend.jpg"),
  "kirche wesseln": require("../assets/ph-wesseln-abend.jpg"),
  "kg hemmingstedt": require("../assets/ph-hemmingstedt-abend.jpg"),
};

/** Abendmotive im Panorama-Zuschnitt. */
const ORT_ABEND_WIDE: Record<string, number> = {
  büsum: require("../assets/ph-buesum-abend-wide.jpg"),
  meldorf: require("../assets/ph-meldorf-abend-wide.jpg"),
  wesselburen: require("../assets/ph-wesselburen-abend-wide.jpg"),
  hennstedt: require("../assets/ph-hennstedt-abend-wide.jpg"),
  brunsbüttel: require("../assets/ph-brunsbuettel-abend-wide.jpg"),
  "st. michaelisdonn": require("../assets/ph-michaelisdonn-abend-wide.jpg"),
  marne: require("../assets/ph-marne-abend-wide.jpg"),
  albersdorf: require("../assets/ph-albersdorf-abend-wide.jpg"),
  burg: require("../assets/ph-burg-abend-wide.jpg"),
  "kg heide": require("../assets/ph-heide-abend-wide.jpg"),
  eddelak: require("../assets/ph-eddelak-abend-wide.jpg"),
  "pahlen und delve": require("../assets/ph-pahlen-abend-wide.jpg"),
  weddingstedt: require("../assets/ph-weddingstedt-abend-wide.jpg"),
  wöhrden: require("../assets/ph-woehrden-abend-wide.jpg"),
  "vereinigte süderdithmarscher köge": require("../assets/ph-koege-abend-wide.jpg"),
  neuenkirchen: require("../assets/ph-neuenkirchen-abend-wide.jpg"),
  "kirche wesseln": require("../assets/ph-wesseln-abend-wide.jpg"),
  "kg hemmingstedt": require("../assets/ph-hemmingstedt-abend-wide.jpg"),
};

/** Platzhalter eines Events, sonst stabil nach Event-ID rotierend; `variant` wählt nur den Zuschnitt, `abend` die Nachtfassung. */
export function placeholderFor(
  id: number,
  parish?: string,
  city?: string,
  variant: "card" | "wide" = "card",
  abend = false
) {
  const wide = variant === "wide";
  const table = abend
    ? wide ? ORT_ABEND_WIDE : ORT_ABEND
    : wide ? ORT_PLACEHOLDERS_WIDE : ORT_PLACEHOLDERS;
  for (const name of [parish, city]) {
    const key = name?.trim().toLowerCase();
    // Object.hasOwn: Ortsnamen wie „constructor" träfen sonst die Prototypkette.
    if (key && Object.hasOwn(table, key)) return table[key];
  }
  const pool = abend
    ? wide ? NEUTRAL_ABEND_WIDE : NEUTRAL_ABEND
    : wide ? NEUTRAL_WIDE : NEUTRAL;
  // Math.abs, weil der Modulo negativer Zahlen in JS negativ bleibt.
  return pool[Math.abs(id) % pool.length];
}
