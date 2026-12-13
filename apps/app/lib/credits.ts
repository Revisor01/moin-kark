// Inhalte der Seite „Bildnachweise und Lizenzen“, die nicht aus den Paketen kommen.

export interface LicensePackage {
  name: string;
  version: string;
  license: string;
  copyright?: string[];
  text?: string;
  notice?: string;
}

export interface LicenseFont {
  name: string;
  license: string;
  copyright: string[];
  text: string | null;
}

export interface LicenseData {
  packages: LicensePackage[];
  fonts: LicenseFont[];
  standard: Record<string, string>;
  texts: Record<string, string>;
}

export const PAGE_TITLE = "Bildnachweise und Lizenzen";

export const IMAGE_CREDITS = [
  "Die Fotos der Kirchen und der Landschaft, die du bei Terminen ohne eigenes Bild siehst, sind von Simon Luthe. © Simon Luthe",
  "Bilder zu den Terminen kommen von den Gemeinden über ChurchDesk. Von wem ein Bild ist, steht im Termin direkt darunter.",
  "Das Logo gehört dem Ev.-Luth. Kirchenkreis Dithmarschen.",
];

export const MAP_CREDITS = [
  "Kartendaten © OpenStreetMap-Mitwirkende, frei unter der Open Database License (ODbL).",
  "Kartenkacheln von OpenFreeMap im Schema von © OpenMapTiles, Beschriftung in Noto Sans (SIL Open Font License 1.1).",
  "Dargestellt wird die Karte mit MapLibre.",
];

export const MAP_LINKS = [
  { label: "openstreetmap.org/copyright", url: "https://www.openstreetmap.org/copyright" },
  { label: "openfreemap.org", url: "https://openfreemap.org" },
  { label: "openmaptiles.org", url: "https://openmaptiles.org" },
];

export const DATA_CREDIT = "Die Termine tragen die Gemeinden in ChurchDesk ein; die App zeigt sie, wie sie dort stehen.";

export interface NativeCredit {
  name: string;
  /** Lizenzkennung; mit Eintrag in `standard` zeigt die Seite den Text dazu. */
  license: string;
  holder: string;
  platform: "iPhone und Android" | "iPhone" | "Android";
  /** Pods, die dieser Eintrag abdeckt, für den Abgleich mit dem Podfile.lock. */
  pods?: string[];
}

/** Bausteine aus den nativen Teilen der App, die in keinem npm-Paket stecken. */
export const NATIVE_CREDITS: NativeCredit[] = [
  { name: "Hermes", license: "MIT", holder: "Copyright (c) Meta Platforms, Inc. and affiliates.", platform: "iPhone und Android", pods: ["hermes-engine"] },
  { name: "Folly", license: "Apache-2.0", holder: "Copyright (c) Meta Platforms, Inc. and affiliates.", platform: "iPhone und Android", pods: ["RCT-Folly"] },
  { name: "Boost", license: "BSL-1.0", holder: "Boost-Autoren, siehe boost.org", platform: "iPhone und Android", pods: ["boost"] },
  { name: "glog", license: "BSD-3-Clause", holder: "Copyright (c) 2008, Google Inc.", platform: "iPhone und Android", pods: ["glog"] },
  { name: "double-conversion", license: "BSD-3-Clause", holder: "Copyright 2006-2011, the V8 project authors.", platform: "iPhone und Android", pods: ["DoubleConversion"] },
  { name: "{fmt}", license: "MIT", holder: "Copyright (c) 2012 - present, Victor Zverovich and {fmt} contributors", platform: "iPhone und Android", pods: ["fmt"] },
  { name: "fast_float", license: "MIT", holder: "Copyright (c) 2021 The fast_float authors", platform: "iPhone und Android", pods: ["fast_float"] },
  { name: "SocketRocket", license: "BSD-3-Clause", holder: "Copyright (c) 2016-present, Facebook, Inc.; Copyright 2012 Square Inc.", platform: "iPhone", pods: ["SocketRocket"] },
  { name: "MapLibre Native", license: "BSD-2-Clause", holder: "Copyright (c) 2021 MapLibre contributors; Copyright (c) 2014-2020 Mapbox", platform: "iPhone und Android" },
  { name: "Fresco", license: "MIT", holder: "Copyright (c) Meta Platforms, Inc. and affiliates.", platform: "Android" },
  { name: "OkHttp und Okio", license: "Apache-2.0", holder: "Copyright (c) Square, Inc.", platform: "Android" },
  { name: "AndroidX und Material Components", license: "Apache-2.0", holder: "Copyright (c) The Android Open Source Project", platform: "Android" },
  { name: "Kotlin-Standardbibliothek und kotlinx.coroutines", license: "Apache-2.0", holder: "Copyright (c) JetBrains s.r.o. and Kotlin Programming Language contributors", platform: "Android" },
  { name: "Google Play In-App Review und Google-Play-Dienste (Standort)", license: "Nutzungsbedingungen von Google", holder: "Google LLC", platform: "Android" },
];

/** Zeile in der Bibliotheksliste. */
export function packageLine(p: Pick<LicensePackage, "name" | "version" | "license">): string {
  return `${p.name} ${p.version} · ${p.license}`;
}

/** Was beim Aufklappen eines Pakets zu lesen ist: Copyright, Lizenztext, Hinweisdatei. */
export function packageDetail(p: LicensePackage, texts: Record<string, string>): string {
  return [p.copyright?.join("\n"), p.text ? texts[p.text] : undefined, p.notice ? texts[p.notice] : undefined]
    .filter((part): part is string => Boolean(part))
    .join("\n\n");
}
