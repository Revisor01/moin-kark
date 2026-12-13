// Beschreibung eines Termins als Text: HTML und Redaktions-Marker der Quelle entfernt.

/** Die in ChurchDesk gebräuchlichen Redaktions-Marker am Zeilenanfang, nicht jede Großbuchstaben-Zeile. */
const MARKER_LINE = /^\s*(KAT|URL|INFO|TAG|TAGS|LINK|BILD|FOTO|INTERN)\s*:/i;

export function stripMarkers(text: string): string {
  return text
    .split("\n")
    .filter((line) => !MARKER_LINE.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Zeichen zu einem Code; ungültige Codes fallen weg, weil `String.fromCodePoint` sonst wirft. */
function charFromCode(code: number): string {
  const valid = Number.isInteger(code) && code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
  return valid ? String.fromCodePoint(code) : "";
}

const NAMED: Record<string, string> = {
  quot: '"', apos: "'", lsquo: "‘", rsquo: "’",
  ldquo: "“", rdquo: "”", ndash: "–", mdash: "—",
  hellip: "…", euro: "€", szlig: "ß", bdquo: "\u201E",
};

/** Zeichencodes und benannte Zeichen; `&amp;` zuletzt, sonst würde „&amp;#8211;“ vorzeitig zu „&#8211;“. */
function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => charFromCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => charFromCode(parseInt(code, 16)))
    .replace(/&(quot|apos|lsquo|rsquo|ldquo|rdquo|bdquo|ndash|mdash|hellip|euro|szlig);/gi, (_, name) => NAMED[name.toLowerCase()] ?? " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&[a-z]+;/gi, " ");
}

/** HTML grob zu Klartext, Marker entfernt. */
export function htmlToText(html?: string): string {
  if (!html) return "";
  const text = decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return stripMarkers(text);
}

/** Kurzfassung, sonst die Beschreibung. */
export function descriptionText(summary?: string, descriptionHtml?: string): string {
  return stripMarkers(summary?.trim() ?? "") || htmlToText(descriptionHtml);
}
