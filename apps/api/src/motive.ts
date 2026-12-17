// Kirchenmotive der Landingpage für Link-Vorschauen, Zuordnung wie `apps/app/lib/placeholders.ts`.

const BILD_BASIS = "https://moin-kark.de";

export interface Vorschaumotiv {
  url: string;
  width: number;
  height: number;
}

/** Für Gemeinden ohne eigenes Motiv. */
export const STANDARDMOTIV: Vorschaumotiv = { url: `${BILD_BASIS}/og.jpg`, width: 1200, height: 630 };

/** Dasselbe für Links, die im Dunkeln geteilt werden. */
export const STANDARDMOTIV_ABEND: Vorschaumotiv = { url: `${BILD_BASIS}/deich-abend.jpg`, width: 900, height: 381 };

/** Dateiname je `parish` bzw. `city` in ChurchDesk-Schreibweise (kleingeschrieben). */
export const ORTSMOTIVE: Readonly<Record<string, string>> = {
  büsum: "buesum",
  meldorf: "meldorf",
  wesselburen: "wesselburen",
  hennstedt: "hennstedt",
  brunsbüttel: "brunsbuettel",
  "st. michaelisdonn": "michaelisdonn",
  marne: "marne",
  albersdorf: "albersdorf",
  burg: "burg",
  "kg heide": "heide",
  eddelak: "eddelak",
  "pahlen und delve": "pahlen",
  weddingstedt: "weddingstedt",
  wöhrden: "woehrden",
  "vereinigte süderdithmarscher köge": "koege",
  neuenkirchen: "neuenkirchen",
  "kirche wesseln": "wesseln",
  "kg hemmingstedt": "hemmingstedt",
};

/** Motiv der Gemeinde, sonst des Ortes, sonst das Standardmotiv; `abend` wählt die Nachtfassung. */
export function vorschauMotiv(parish?: string, city?: string, abend = false): Vorschaumotiv {
  for (const name of [parish, city]) {
    const key = name?.trim().toLowerCase();
    // Object.hasOwn: Ortsnamen wie „constructor" träfen sonst die Prototypkette.
    if (key && Object.hasOwn(ORTSMOTIVE, key))
      return abend
        ? { url: `${BILD_BASIS}/${ORTSMOTIVE[key]}-abend.jpg`, width: 900, height: 381 }
        : { url: `${BILD_BASIS}/${ORTSMOTIVE[key]}.jpg`, width: 1600, height: 678 };
  }
  return abend ? STANDARDMOTIV_ABEND : STANDARDMOTIV;
}
