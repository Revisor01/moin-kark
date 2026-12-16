import { describe, expect, it } from "vitest";
import type { EventFeature } from "@moinkark/shared";
import { dropCrossOrgDuplicates, isExcludedEvent } from "../src/ausschluss.js";

const raus = (title: string) => isExcludedEvent({ id: 1, title });

describe("isExcludedEvent", () => {
  it.each([
    "Probe Posaunenchor",
    "Chorprobe | Kantorei",
    "Kantoreiprobe",
    "Krippenspielprobe",
    "Probe des Kirchenchores",
    "Gottesdienst mit Krippenspiel - Generalprobe",
    "Kantorei",
    "Abgesagt - Gospelchor",
    "Pop-Chor „Nordkurve“  Nordhastedt",
    "Dienstbesprechung",
    "Besuchsdienst",
    "Konfi-Zeit",
    "Andacht Kita Auferstehung und Anna-Prall-Haus",
    "Adventsandacht Kita Lütt Lämmerstuuv",
    "Weihnachtsgottesdienst der Kita Abenteuerland",
    "Weihnachtsgottesdienst der Grundschule",
    "Weihnachtsgottesdienst der 5. und 6. Klassen der Reimer-Bull-Schule",
    "Übungsabend des Spielmanns- und Fanfarenzuges des TSV Nordhastedt",
    "LandFrauenVerein Nordhastedt: Lesung",
    "Terziano Chor",
    "Probe Kögechor",
    "Weihnachtskonzert der  „Büttpedders“",
    "Städtische Seniorenweihnachtsfeier",
    "MKG Kids",
  ])("blendet „%s“ aus", (titel) => {
    expect(raus(titel)).toBe(true);
  });

  it.each([
    "Christmette mit der Kantorei",
    "Christvesper mit Posaunenchor, Propst Dr. Andreas Crystall",
    "Adventsblasen Posaunenchor",
    "Weihnachtskonzert Crossline",
    "Altjahresgottesdienst mit dem Kammermusikkreis",
    "Gottesdienst mit Team des Besuchsdienstes",
    "Familiengottesdienst mit der Kita",
    "Vorstellungsgottesdienst der Konfirmanden",
    "Karnevalsgottesdienst",
    "Probenwochenende: Abschlusskonzert",
    "TS Kids",
    "„einfach S!NGEN“",
    "Krippenspiel",
  ])("lässt „%s“ stehen", (titel) => {
    expect(raus(titel)).toBe(false);
  });

  it("kommt mit fehlendem Titel zurecht", () => {
    expect(isExcludedEvent({ id: 1, title: undefined as unknown as string })).toBe(false);
  });
});

describe("dropCrossOrgDuplicates", () => {
  const e = (id: number, title: string, spec: number, parish: string | undefined = "St. Michaelisdonn", startUtc = "2026-12-21T16:00:00Z") => ({
    spec,
    feature: { properties: { id, title, parish, startUtc } } as unknown as EventFeature,
  });
  const ids = (entries: ReturnType<typeof e>[]) =>
    dropCrossOrgDuplicates(entries).map((f) => f.properties.id);

  it("behält bei ähnlichem Titel den Eintrag der Gemeinde", () => {
    expect(ids([e(1, "Krativ-Tanzgruppe", 1), e(2, "Kreativtanzgruppe", 2)])).toEqual([2]);
    expect(ids([e(2, "Christvesper", 2), e(1, "Christvesper", 1)])).toEqual([2]);
  });

  it("behält verschiedene Termine zur selben Zeit", () => {
    expect(ids([e(1, "Seniorenkreis", 1), e(2, "Christvesper", 2)])).toEqual([1, 2]);
  });

  it("behält gleiche Titel in anderer Gemeinde, zu anderer Zeit oder aus derselben Organisation", () => {
    expect(ids([e(1, "Christvesper", 1, "Marne"), e(2, "Christvesper", 2)])).toEqual([1, 2]);
    expect(ids([e(1, "Christvesper", 1, "St. Michaelisdonn", "2026-12-24T14:00:00Z"), e(2, "Christvesper", 2)])).toEqual([1, 2]);
    expect(ids([e(1, "Christvesper", 1), e(2, "Christvesper", 1)])).toEqual([1, 2]);
  });

  it("fasst Termine ohne Gemeinde nicht zusammen", () => {
    const ohne = (id: number, spec: number) => {
      const x = e(id, "Christvesper", spec);
      x.feature.properties.parish = undefined;
      return x;
    };
    expect(ids([ohne(1, 1), ohne(2, 2)])).toEqual([1, 2]);
  });
});
