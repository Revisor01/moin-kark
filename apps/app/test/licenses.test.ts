import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IMAGE_CREDITS, MAP_CREDITS, NATIVE_CREDITS, PAGE_TITLE, packageDetail, packageLine, type LicenseData } from "../lib/credits";
import { serialized } from "../scripts/collect-licenses.mjs";

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const data = JSON.parse(read("assets/licenses.json")) as LicenseData;

describe("Lizenzliste der Bibliotheken", () => {
  it("entspricht den installierten Paketen (sonst: node scripts/collect-licenses.mjs)", () => {
    expect(read("assets/licenses.json")).toBe(serialized);
  });

  it("nennt jede Abhängigkeit, die die App direkt einbindet", () => {
    const deps = Object.keys((JSON.parse(read("package.json")) as { dependencies: Record<string, string> }).dependencies);
    const listed = new Set(data.packages.map((p) => p.name));
    expect(deps.filter((d) => d !== "@moinkark/shared" && !listed.has(d))).toEqual([]);
  });

  it("lässt Bauwerkzeuge weg, die nicht in der App landen", () => {
    const names = data.packages.map((p) => p.name);
    expect(names.filter((n) => /^(metro|@babel\/core|@expo\/cli|typescript)/.test(n))).toEqual([]);
  });

  it("findet zu jedem Verweis einen Lizenztext", () => {
    const refs = [
      ...data.packages.flatMap((p) => [p.text, p.notice]),
      ...data.fonts.map((f) => f.text),
      ...Object.values(data.standard),
    ].filter((id): id is string => typeof id === "string");
    expect(refs.filter((id) => !data.texts[id])).toEqual([]);
  });

  it("trägt für React Native und MapLibre Urheber und Text", () => {
    const rn = data.packages.find((p) => p.name === "react-native");
    expect(rn?.license).toBe("MIT");
    expect(rn?.copyright).toEqual(["Copyright (c) Meta Platforms, Inc. and affiliates."]);
    const map = data.packages.find((p) => p.name === "maplibre-gl");
    expect(map?.license).toBe("BSD-3-Clause");
    expect(packageDetail(map!, data.texts)).toContain("Redistribution and use in source and binary forms");
  });

  it("schreibt eine Zeile mit Name, Version und Lizenz", () => {
    expect(packageLine({ name: "react", version: "19.2.0", license: "MIT" })).toBe("react 19.2.0 · MIT");
  });
});

describe("Schriften", () => {
  it("nennt beide gebündelten Schriften mit Urheber und dem Text der OFL", () => {
    expect(data.fonts.map((f) => f.name)).toEqual(["Bricolage Grotesque", "DM Sans"]);
    for (const font of data.fonts) {
      expect(font.copyright).toHaveLength(1);
      expect(font.copyright[0]).toMatch(/^Copyright 20\d\d The .+ Project Authors/);
      expect(data.texts[font.text as string]).toContain("SIL OPEN FONT LICENSE Version 1.1");
    }
  });
});

describe("Native Bausteine", () => {
  it("zeigt zu jeder freien Lizenz einen Text", () => {
    expect(data.texts[data.standard["Apache-2.0"]].startsWith("Apache License")).toBe(true);
    expect(data.texts[data.standard.MIT]).toContain("Permission is hereby granted, free of charge");
    const ohneText = NATIVE_CREDITS.filter((c) => !data.standard[c.license]).map((c) => c.license);
    expect(ohneText).toEqual(["BSL-1.0", "Nutzungsbedingungen von Google"]);
  });

  it("deckt jeden Pod ab, der fremden Code mitbringt und in keinem npm-Paket steckt", () => {
    const lock = read("ios/Podfile.lock");
    const fremd = [...lock.matchAll(/^ {2}([^\s:]+):\n {4}:path: build\/rndeps-facades\//gm)].map((m) => m[1]);
    expect(fremd).toEqual(["boost", "DoubleConversion", "fast_float", "fmt", "glog", "RCT-Folly", "SocketRocket"]);
    expect(lock).toContain("  hermes-engine:\n    :podspec:");
    const covered = NATIVE_CREDITS.flatMap((c) => c.pods ?? []).sort();
    expect(covered).toEqual([...fremd, "hermes-engine"].sort());
  });
});

describe("Bildnachweise", () => {
  it("nennen die Ortsfotos, die Bilder der Gemeinden und die Karte", () => {
    expect(IMAGE_CREDITS[0]).toContain("© Simon Luthe");
    expect(IMAGE_CREDITS[1]).toContain("von den Gemeinden über ChurchDesk");
    expect(MAP_CREDITS[0]).toContain("© OpenStreetMap-Mitwirkende");
    expect(MAP_CREDITS[1]).toContain("OpenFreeMap");
  });

  it("decken jedes Bild im Asset-Ordner ab", () => {
    const eigen = /^(ph-[a-z]+(-wide)?\.jpg|kkd-logo\.png|bird\.png|favicon\.png|splash-icon\.png|notification-icon\.png|icon(-ios-(dark|light|tinted))?\.png|android-icon-(background|foreground|monochrome)\.png)$/;
    const bilder = readdirSync(new URL("../assets/", import.meta.url)).filter((f) => /\.(jpe?g|png|webp|gif|svg)$/i.test(f));
    expect(bilder.filter((f) => f.startsWith("ph-"))).toHaveLength(40);
    expect(bilder.filter((f) => !eigen.test(f))).toEqual([]);
  });
});

describe("Seite im Profil", () => {
  const profile = read("components/ProfileSheet.tsx");
  const page = read("components/LicensesSheet.tsx");

  it("ist aus dem Profil erreichbar und heißt überall gleich", () => {
    expect(PAGE_TITLE).toBe("Bildnachweise und Lizenzen");
    expect(profile).toContain("onPress={() => onLicensesOpen(true)}");
    expect(profile).toContain("accessibilityLabel={PAGE_TITLE}");
    expect(profile).toContain("if (licensesOpen) return <LicensesSheet onClose={() => onLicensesOpen(false)} />;");
    expect(page).toContain('<Text style={styles.heading} accessibilityRole="header">{PAGE_TITLE}</Text>');
  });

  it("steht mit dem Datenschutz als eigene Zeile im Profil, nicht als Fußnote", () => {
    const abschnitt = profile.slice(profile.indexOf(">Rechtliches</Text>"), profile.indexOf("<View style={styles.footer}>"));
    expect(abschnitt.match(/style=\{(?:\[styles\.linkRow, styles\.linkRowDivider\]|styles\.linkRow)\}/g)).toHaveLength(2);
    expect(abschnitt.match(/<Text style=\{styles\.linkRowChevron\}>›<\/Text>/g)).toHaveLength(2);
    expect(abschnitt).toContain("onPress={() => Linking.openURL(PRIVACY_URL)}");
    expect(abschnitt).toContain('accessibilityRole="link"');
    expect(abschnitt).toContain('accessibilityLabel="Datenschutz"');
    expect(abschnitt).toContain("onPress={() => onLicensesOpen(true)}");
    expect(abschnitt).toContain('accessibilityRole="button"');
    expect(profile).toContain('const PRIVACY_URL = "https://simonluthe.de/apps/moinkark/datenschutz/";');
    const fuss = profile.slice(profile.indexOf("<View style={styles.footer}>"), profile.indexOf("const styles = StyleSheet.create"));
    expect(fuss).not.toContain("Datenschutz");
    expect(fuss).not.toContain("PAGE_TITLE");
    expect(fuss).toContain("-Mitwirkende · Tiles: OpenFreeMap · Daten: ChurchDesk");
  });

  it("lädt die Liste erst beim Öffnen", () => {
    expect(page).toContain('import("../assets/licenses.json")');
    expect(page).not.toMatch(/^import .*licenses\.json/m);
    expect(profile).not.toContain("licenses.json");
  });
});
