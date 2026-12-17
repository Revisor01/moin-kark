// Sammelt Lizenzen der ausgelieferten Bibliotheken nach assets/licenses.json. Aufruf: node scripts/collect-licenses.mjs
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoDir = resolve(appDir, "..", "..");
const outFile = join(appDir, "assets", "licenses.json");

// Bauwerkzeuge hängen an den Paketen, landen aber nicht in der App; hier endet die Suche.
const BUILD_ONLY = [
  /^@expo\/(cli|config|config-plugins|config-types|prebuild-config|metro|metro-config|image-utils|package-manager|devtools|env|json-file|plist|osascript|fingerprint|code-signing-certificates|devcert|spawn-async|sudo-prompt|ws-tunnel|xcpretty|schema-utils|require-utils|local-build-cache-provider|server|router-server|log-box|inline-modules)$/,
  /^@react-native\/(community-cli-plugin|dev-middleware|codegen|gradle-plugin|debugger-frontend|debugger-shell|metro-.*|babel-.*)$/,
  /^@babel\/(?!runtime$)/,
  /^(metro|metro-.*|babel-.*|jest-.*|@jest\/.*|terser|lightningcss|postcss|sucrase|esbuild|typescript|chromium-edge-launcher|chrome-launcher|hermes-compiler|hermes-parser|hermes-estree|commander|yargs|glob|rimraf|semver|chalk|debug|ws|connect|serve-static|send|node-forge|resolve-from|resolve-workspace-root|getenv|ci-info|picomatch|minimatch|fast-glob|ora|prompts|tar|pretty-format|jsc-safe-url|lighthouse-logger|open|envinfo|source-map|source-map-support|flow-enums-runtime|flow-parser|ast-types|jscodeshift|recast)$/,
];
const buildOnly = (name) => BUILD_ONLY.some((re) => re.test(name));

function findPackage(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const candidate = join(dir, "node_modules", name);
    if (existsSync(join(candidate, "package.json"))) return candidate;
    if (dir === repoDir || dirname(dir) === dir) return null;
  }
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

function licenseId(pkg) {
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  if (Array.isArray(pkg.licenses)) return pkg.licenses.map((l) => l.type).join(" OR ");
  return "siehe Lizenztext";
}

function readText(dir, pattern) {
  const file = readdirSync(dir)
    .filter((f) => pattern.test(f))
    .sort()[0];
  return file ? readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n").trim() : "";
}

// Nur Zeilen mit Jahr oder Zeichen; „copyright license to …“ mitten im Lizenztext bleibt stehen.
const COPYRIGHT = /^\s*(?:copyright\s+(?:\(c\)|©|\d{4})|\(c\)\s*\d{4}|©\s*\d{4}).*$/gim;

/** Lizenztext ohne Copyright-Zeilen, damit gleiche Lizenzen nur einmal in der Datei stehen. */
function splitCopyright(text) {
  const copyright = [...new Set((text.match(COPYRIGHT) ?? []).map((l) => l.replace(/\s+/g, " ").trim()))].slice(0, 6);
  const body = text
    .replace(COPYRIGHT, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { copyright, body };
}

const texts = {};
function textId(body) {
  if (!body) return null;
  const id = createHash("sha256").update(body.replace(/\s+/g, " ")).digest("hex").slice(0, 10);
  texts[id] ??= body;
  return id;
}

const start = readJson(join(appDir, "package.json"));
const seen = new Map();
const queue = Object.keys(start.dependencies).map((name) => [name, appDir]);
while (queue.length > 0) {
  const [name, from] = queue.pop();
  if (buildOnly(name)) continue;
  const dir = findPackage(name, from);
  if (!dir) continue;
  const pkg = readJson(join(dir, "package.json"));
  const key = `${pkg.name}@${pkg.version}`;
  if (pkg.private || seen.has(key)) continue;
  const { copyright, body } = splitCopyright(readText(dir, /^(licen[sc]e|copying)(\.|-|$)/i));
  const notice = readText(dir, /^notice(\.|$)/i);
  seen.set(key, {
    name: pkg.name,
    version: pkg.version,
    license: licenseId(pkg),
    ...(copyright.length > 0 ? { copyright } : {}),
    ...(body ? { text: textId(body) } : {}),
    ...(notice ? { notice: textId(notice) } : {}),
  });
  for (const dep of Object.keys(pkg.dependencies ?? {})) queue.push([dep, dir]);
}

// Nach Zeichencode, damit die Reihenfolge auf jedem Rechner dieselbe ist.
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const packages = [...seen.values()].sort((a, b) => byCode(a.name, b.name) || byCode(a.version, b.version));

// Häufigster Text je Lizenz, für native Bausteine ohne eigenes Paket.
const standard = {};
for (const id of ["MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause"]) {
  const counts = new Map();
  for (const p of packages) if (p.license === id && p.text) counts.set(p.text, (counts.get(p.text) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || byCode(a[0], b[0]))[0];
  if (best) standard[id] = best[0];
}
// Kein ausgeliefertes Paket trägt den Apache-Text; er kommt aus einem Werkzeug, das ihn unverändert mitbringt.
for (const name of ["detect-libc", "xcode", "exponential-backoff"]) {
  const dir = findPackage(name, appDir);
  const apache = dir ? readText(dir, /^licen[sc]e(\.|$)/i) : "";
  if (!apache.startsWith("Apache License")) continue;
  standard["Apache-2.0"] = textId(apache);
  break;
}

const fonts = [
  ["Bricolage Grotesque", "@expo-google-fonts/bricolage-grotesque"],
  ["DM Sans", "@expo-google-fonts/dm-sans"],
].map(([name, pkg]) => {
  const { copyright, body } = splitCopyright(readText(findPackage(pkg, appDir), /^LICENSE_FONT$/));
  return { name, license: "OFL-1.1", copyright, text: textId(body) };
});

export const result = { packages, fonts, standard, texts };
export const serialized = `${JSON.stringify(result, null, 1)}\n`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(outFile, serialized);
  console.log(`${packages.length} Pakete, ${Object.keys(texts).length} Lizenztexte, ${serialized.length} Zeichen`);
}
