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

// Steuerzeichen als Klammern um Verweise, damit sie das Entfernen der Tags überstehen.
const A_OPEN = "\u0001";
const A_MID = "\u0002";
const A_CLOSE = "\u0003";
const ANCHOR = /<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi;
const MARKED = /\u0001([^\u0001-\u0003]*)\u0002([^\u0001-\u0003]*)\u0003/g;
const CONTROL = /[\u0001-\u0003]/g;

/** Entfernt Tags, bis keines mehr übrig ist; ein Durchgang kann aus Resten ein neues zusammensetzen. */
function stripTags(html: string): string {
  let out = html;
  for (let prev = ""; prev !== out; ) {
    prev = out;
    out = out.replace(/<[^>]+>/g, "");
  }
  return out;
}

function htmlToMarkedText(html: string): string {
  const text = decodeEntities(
    stripTags(
      html
        .replace(CONTROL, "")
        // Bilder im Text zeigt die App nicht, ihre Unterschrift („© Name“) stünde sonst allein da.
        .replace(/<figcaption\b[\s\S]*?<\/figcaption>/gi, "\n")
        .replace(ANCHOR, (_, _q, href, label) => `${A_OPEN}${label}${A_MID}${href}${A_CLOSE}`)
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p>/gi, "\n\n")
    )
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return stripMarkers(text);
}

/** HTML grob zu Klartext, Marker entfernt. */
export function htmlToText(html?: string): string {
  if (!html) return "";
  return htmlToMarkedText(html).replace(MARKED, "$1").replace(CONTROL, "");
}

/** Kurzfassung, sonst die Beschreibung. */
export function descriptionText(summary?: string, descriptionHtml?: string): string {
  return stripMarkers(summary?.trim() ?? "") || htmlToText(descriptionHtml);
}

/** Ein Stück Beschreibung; mit `url` ist es antippbar. */
export interface DescriptionSegment {
  text: string;
  url?: string;
}

const LINK_OR_MAIL =
  /((?:https?:\/\/|www\.)[^\s<>"]+)|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
// Vorwahl mit 0 oder +49, dann Ziffern mit den üblichen Trennern; Punkt und Komma trennen nie, sonst träfe es Datum und Preis.
const PHONE = /(?<![\w.,:/+-])(?:\+49|0049|\(0[1-9]\d*\)|0[1-9])(?:[ /()-]{0,3}\d){5,13}(?![\w]|[.,]\d)/g;
const IBAN_BEFORE = /\b[A-Z]{2}\d{2}[\d ]*$/;
const TRAILING = /[.,;:!?)\]»“”"']+$/;

/** Alle Treffer eines globalen Musters; über exec, weil nicht jede Laufzeit matchAll kennt. */
function matches(pattern: RegExp, input: string): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  pattern.lastIndex = 0;
  for (let m = pattern.exec(input); m; m = pattern.exec(input)) {
    out.push(m);
    if (m[0] === "") pattern.lastIndex += 1;
  }
  return out;
}

function safeUrl(href: string): string | null {
  const url = href.trim();
  return /^(https?:\/\/|mailto:|tel:)\S+$/i.test(url) ? url : null;
}

function push(out: DescriptionSegment[], text: string, url?: string): void {
  if (!text) return;
  const last = out[out.length - 1];
  if (!url && last && !last.url) last.text += text;
  else out.push(url ? { text, url } : { text });
}

function linkifyPhones(out: DescriptionSegment[], text: string): void {
  let pos = 0;
  for (const m of matches(PHONE, text)) {
    const start = m.index ?? 0;
    const digits = m[0].replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15 || IBAN_BEFORE.test(text.slice(0, start))) continue;
    push(out, text.slice(pos, start));
    push(out, m[0], `tel:${m[0].trim().startsWith("+") ? "+" : ""}${digits}`);
    pos = start + m[0].length;
  }
  push(out, text.slice(pos));
}

function linkifyPlain(out: DescriptionSegment[], text: string): void {
  let pos = 0;
  for (const m of matches(LINK_OR_MAIL, text)) {
    const start = m.index ?? 0;
    const raw = m[0].replace(TRAILING, "");
    if (!raw) continue;
    linkifyPhones(out, text.slice(pos, start));
    if (m[2]) push(out, raw, `mailto:${raw}`);
    else push(out, raw, raw.toLowerCase().startsWith("www.") ? `https://${raw}` : raw);
    pos = start + raw.length;
  }
  linkifyPhones(out, text.slice(pos));
}

/** Die Beschreibung in Stücken: Adressen, Mailadressen und Telefonnummern tragen ihr Ziel. */
export function descriptionSegments(summary?: string, descriptionHtml?: string): DescriptionSegment[] {
  const out: DescriptionSegment[] = [];
  const kurz = stripMarkers(summary?.trim() ?? "");
  if (kurz) {
    linkifyPlain(out, kurz);
    return out;
  }
  if (!descriptionHtml) return out;
  const marked = htmlToMarkedText(descriptionHtml);
  let pos = 0;
  for (const m of matches(MARKED, marked)) {
    const start = m.index ?? 0;
    linkifyPlain(out, marked.slice(pos, start).replace(CONTROL, ""));
    const url = safeUrl(m[2]);
    push(out, m[1], url ?? undefined);
    pos = start + m[0].length;
  }
  linkifyPlain(out, marked.slice(pos).replace(CONTROL, ""));
  return out;
}

/** Vergleichsform ohne Groß-/Kleinschreibung, Satzzeichen und doppelte Leerzeichen. */
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Lässt die erste Zeile weg, wenn sie nur den Titel oder seinen Anfang wiederholt; er steht schon darüber. */
export function withoutTitleLine(parts: DescriptionSegment[], titles: string[]): DescriptionSegment[] {
  const [first, ...rest] = parts;
  if (!first || first.url) return parts;
  const body = first.text.trimStart();
  const end = body.indexOf("\n");
  // Ohne Umbruch geht die Zeile in einem Verweis weiter, außer es folgt nichts mehr.
  if (end < 0 && rest.length) return parts;
  const line = plain(end < 0 ? body : body.slice(0, end));
  if (!line || !titles.some((t) => `${plain(t)} `.startsWith(`${line} `))) return parts;
  const text = end < 0 ? "" : body.slice(end).trimStart();
  return text ? [{ ...first, text }, ...rest] : rest;
}

/** So viele Zeilen stehen noch direkt im Termin. */
const INLINE_LINES = 3;
// Vorsichtig gerechnet: so viele Zeichen passen auch auf schmalen Geräten in eine Zeile.
const CHARS_PER_LINE = 34;

/** Längere Texte öffnet ein Knopf in eigenem Fenster. */
export function needsFullView(description: string): boolean {
  const lines = description
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / CHARS_PER_LINE)), 0);
  return lines > INLINE_LINES;
}
