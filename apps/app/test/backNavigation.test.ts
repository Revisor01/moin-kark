import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveBackPress } from "../lib/backNavigation";

describe("resolveBackPress (Android-Zurücktaste)", () => {
  it("lässt Zurück ans System, wenn nichts offen ist", () => {
    expect(
      resolveBackPress({ eventOpen: false, filtersOpen: false, profileOpen: false, licensesOpen: false })
    ).toBeNull();
  });

  it("schließt zuerst die Terminansicht", () => {
    expect(resolveBackPress({ eventOpen: true, filtersOpen: true, profileOpen: true, licensesOpen: false })).toBe(
      "event"
    );
  });

  it("schließt danach den Filter", () => {
    expect(resolveBackPress({ eventOpen: false, filtersOpen: true, profileOpen: true, licensesOpen: false })).toBe(
      "filters"
    );
  });

  it("schließt zuletzt das Profil", () => {
    expect(resolveBackPress({ eventOpen: false, filtersOpen: false, profileOpen: true, licensesOpen: false })).toBe(
      "profile"
    );
  });

  it("ein aus dem Profil geöffneter Termin schließt sich vor dem Profil", () => {
    // Ist das Profil noch offen, geht Zurück zuerst an den Termin.
    expect(resolveBackPress({ eventOpen: true, filtersOpen: false, profileOpen: true, licensesOpen: false })).toBe(
      "event"
    );
  });

  it("schließt aus der Lizenzen-Seite nur die Seite, das Profil bleibt offen", () => {
    expect(
      resolveBackPress({ eventOpen: false, filtersOpen: false, profileOpen: true, licensesOpen: true })
    ).toBe("licenses");
  });

  it("zählt die Lizenzen-Seite nicht, wenn das Profil zu ist", () => {
    expect(
      resolveBackPress({ eventOpen: false, filtersOpen: false, profileOpen: false, licensesOpen: true })
    ).toBeNull();
  });
});

describe("Zurücktaste im Startbildschirm", () => {
  const home = readFileSync(new URL("../app/index.tsx", import.meta.url), "utf8");

  it("kennt die Lizenzen-Seite als eigene Ebene", () => {
    expect(home).toContain('else if (target === "licenses") setLicensesOpen(false);');
    expect(home).toContain("licensesOpen={licensesOpen}");
    expect(home).toContain("onLicensesOpen={setLicensesOpen}");
  });
});
