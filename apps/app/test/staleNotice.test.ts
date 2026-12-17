import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { categoryTitles } from "../lib/filters";
import { staleNoticeText, staleSince } from "../lib/staleNotice";

const NOW = Date.parse("2026-12-24T10:00:00Z");

describe("staleSince", () => {
  it("meldet nichts, solange der Abruf gelingt oder noch läuft", () => {
    expect(staleSince({ isError: false, dataUpdatedAt: NOW, cacheTs: NOW - 5000 })).toBeNull();
    expect(staleSince({ isError: false, dataUpdatedAt: 0, cacheTs: NOW - 5000 })).toBeNull();
  });

  it("nennt den gespeicherten Stand, wenn der Start ohne Netz geschieht", () => {
    expect(staleSince({ isError: true, dataUpdatedAt: 0, cacheTs: NOW - 5000 })).toBe(NOW - 5000);
  });

  it("nennt den letzten Abruf der Sitzung, wenn das Netz später wegfällt", () => {
    expect(staleSince({ isError: true, dataUpdatedAt: NOW - 60_000, cacheTs: NOW - 86400_000 })).toBe(NOW - 60_000);
  });

  it("meldet nichts, wenn es gar keinen Stand gibt", () => {
    expect(staleSince({ isError: true, dataUpdatedAt: 0, cacheTs: null })).toBeNull();
  });
});

describe("staleNoticeText", () => {
  it("nennt heute, gestern und sonst das Datum, in Berliner Zeit", () => {
    expect(staleNoticeText(Date.parse("2026-12-24T08:15:00Z"), NOW)).toBe("Keine Verbindung. Stand: heute, 09:15 Uhr");
    expect(staleNoticeText(Date.parse("2026-12-23T17:30:00Z"), NOW)).toBe("Keine Verbindung. Stand: gestern, 18:30 Uhr");
    expect(staleNoticeText(Date.parse("2026-12-20T17:30:00Z"), NOW)).toBe(
      "Keine Verbindung. Stand: So., 20. Dez., 18:30 Uhr"
    );
  });

  it("rechnet den Tageswechsel in Berliner Zeit, nicht in UTC", () => {
    // 23:30 UTC am 23.12. ist in Berlin schon der 24.12.
    expect(staleNoticeText(Date.parse("2026-12-23T23:30:00Z"), NOW)).toBe("Keine Verbindung. Stand: heute, 00:30 Uhr");
  });
});

describe("categoryTitles", () => {
  const f = (...titles: string[]) =>
    ({ properties: { categories: titles.map((title, id) => ({ id, title, color: 1 })) } }) as unknown as EventFeature;

  it("nimmt die Liste des Servers, höchstens 14", () => {
    const server = Array.from({ length: 20 }, (_, i) => ({ title: `Art ${i}`, color: 1, count: 20 - i }));
    expect(categoryTitles(server, [f("Andacht")])).toEqual(server.slice(0, 14).map((c) => c.title));
  });

  it("leitet die Arten ohne Netz aus den gespeicherten Terminen ab, die häufigste zuerst", () => {
    const features = [f("Gottesdienst"), f("Konzerte", "Gottesdienst"), f("Andacht"), f("Gottesdienst"), f("Konzerte")];
    expect(categoryTitles(undefined, features)).toEqual(["Gottesdienst", "Konzerte", "Andacht"]);
    expect(categoryTitles([], features)).toEqual(["Gottesdienst", "Konzerte", "Andacht"]);
  });

  it("bleibt ohne Server und ohne Termine leer", () => {
    expect(categoryTitles(undefined, [])).toEqual([]);
  });
});

describe("Hinweis im Startbildschirm", () => {
  const home = readFileSync(new URL("../app/index.tsx", import.meta.url), "utf8");

  it("zeigt den Stand unter dem Kopf und sagt ihn Screenreadern an", () => {
    expect(home).toContain("{staleAt !== null ? (");
    expect(home).toContain("{staleNoticeText(staleAt, nowTick)}");
    expect(home).toContain('accessibilityLiveRegion="polite"');
  });
});
