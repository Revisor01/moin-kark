<p align="center">
  <img src="apps/app/assets/icon.png" alt="" width="112" height="112">
</p>

<h1 align="center">Moin Kark</h1>

<p align="center">
  Was ist los in Dithmarschen? Gottesdienste, Konzerte, Gruppen und Feste<br>
  der evangelischen Kirchengemeinden im Kirchenkreis Dithmarschen, auf einer Karte.
</p>

<p align="center">
  <a href="https://apps.apple.com/de/app/id6781438884">App Store</a> ·
  <a href="https://play.google.com/store/apps/details?id=de.godsapp.moinkark">Google Play</a> ·
  <a href="https://karte.moin-kark.de">Im Browser</a> ·
  <a href="https://moin-kark.de">moin-kark.de</a>
</p>

<p align="center">
  <img src="docs/bilder/karte.jpg" alt="Karte mit gebündelten Terminen und der Liste darunter" width="260">
  &nbsp;&nbsp;
  <img src="docs/bilder/termin.jpg" alt="Geöffneter Termin mit Ort, Adresse und Knöpfen für Kalender und Karte" width="260">
</p>

## Worum es geht

Die Termine der Kirchengemeinden stehen in vielen einzelnen Kalendern. Moin Kark
holt sie zusammen: jede Veranstaltung als Punkt an ihrem Ort, mit Gemeinde und
Kirchspiel, zum Filtern, Merken und Weitergeben. Die Daten kommen direkt aus
den Kalendern der Gemeinden. Ein Konto gibt es nicht.

## Funktionen

- **Karte und Liste:** alle Termine als Punkte, nahe beieinander liegende
  gebündelt, dazu eine Liste zum Hochziehen.
- **Filter:** Heute, 7 Tage, Wochenende oder ein eigener Zeitraum, dazu
  Kirchspiel, Gemeinde und Art der Veranstaltung. Die geltenden Filter stehen
  über der Liste und lassen sich dort einzeln aufheben.
- **Suche:** nach Titel, Ort, Gemeinde, Art oder Mitwirkenden, über alle
  kommenden Termine.
- **Tipps:** Jede Gemeinde kann einen Termin hervorheben, der Stern zeigt sie.
- **Merken und Erinnern:** am Vorabend, zwei Stunden vorher oder beides. Fällt
  ein gemerkter Termin aus oder verschiebt er sich, meldet die App das.
- **Kalender:** einen Termin übernehmen oder alle Termine einer Gemeinde
  abonnieren.
- **Teilen:** Der Link zeigt eine Vorschau mit Bild und öffnet den Termin in
  der App oder im Browser.
- **Unterwegs:** Standort auf der Karte, Weg zum Ort in Apple Karten oder
  Google Maps, zuletzt geladene Termine auch ohne Netz.
- Web, iOS und Android aus einer Codebasis.

## Aufbau

Ein npm-Workspace mit vier Teilen:

| Teil | Was |
|---|---|
| [`apps/api`](apps/api) | Server (Hono). Holt die Termine aus den Kalendern der Gemeinden, ordnet Orte und Kirchspiele zu und liefert sie als GeoJSON und als Kalender (ICS). |
| [`apps/app`](apps/app) | Die App (Expo, React Native, MapLibre), auch für den Browser. |
| [`apps/web`](apps/web) | Homepage moin-kark.de, statisches HTML. |
| [`packages/shared`](packages/shared) | Gemeinsame Typen, Kirchspiele, Koordinaten der Kirchen, Gestaltung. |

Die Schnittstelle beschreibt [docs/openapi.yaml](docs/openapi.yaml).

## Selbst ausprobieren

Nötig ist Node 22 oder neuer. `npm install` läuft einmal im Wurzelverzeichnis.

```bash
git clone https://github.com/Revisor01/moin-kark.git
cd moin-kark
npm install
```

**API starten.** Sie braucht für jeden Kalender ein Lese-Token. Ohne
Tokens startet sie trotzdem und liefert eine leere Karte.

```bash
cp apps/api/.env.example apps/api/.env   # Tokens eintragen
npm run dev:api                          # Port 8787, Probe: curl localhost:8787/healthz
```

| Variable | Bedeutung |
|---|---|
| `CD_TOKEN_<org>` | ChurchDesk-Lese-Token je Organisation |
| `ALLOWED_ORIGINS` | erlaubte Herkunft für Browser, kommagetrennt |
| `ADMIN_TOKEN` | schaltet die Ortsverwaltung unter `/admin` frei, leer heißt aus |
| `DATA_DIR` | Ablage der Ortskorrekturen aus `/admin` |
| `PORT`, `DEFAULT_WINDOW_DAYS` | Port und Zeitfenster der Termine |

**App starten.** Ohne Angabe nutzt die App die öffentliche API. Für die eigene
gilt `EXPO_PUBLIC_API_URL`, deren Herkunft dann in `ALLOWED_ORIGINS` stehen muss.

```bash
cd apps/app
EXPO_PUBLIC_API_URL=http://localhost:8787 npm run web
```

iOS und Android brauchen einen nativen Build mit Xcode oder Android Studio
(`npm run ios`, `npm run android`).

**Prüfen.** `npm test` testet alle Teile, `npm run typecheck` die Typen.

## Worauf es ankommt

- **Ausgelieferte Apps nie brechen.** Die Versionen in den Stores lesen die API
  mit und lassen sich nicht mitaktualisieren. Antworten bekommen nur neue
  Felder dazu; vorhandene verschwinden nicht und ändern ihren Typ nicht.
- **Zugangsdaten bleiben auf dem Server.** Die App kennt nur die Adresse der API.
- **Gestaltung an einer Stelle.** Farben, Abstände und Schriften stehen in
  `packages/shared/src/theme.ts`. Die Homepage liest sie aus `apps/web/theme.css`;
  nach Änderungen `npm run sync:theme-css`, sonst schlägt ein Test fehl.
- **Fürs Web `npm run build:web`.** Der Befehl legt den Karten-Worker bei, ohne
  ihn bleibt die Karte leer.
- **Kennungen bleiben.** iOS `de.godsapp.kkdithkarte`, Android
  `de.godsapp.moinkark` und das Link-Schema `kkdith` lassen sich nicht ändern,
  ohne die App im Store zu ersetzen und geteilte Links zu brechen.

## Versionen

Was sich geändert hat, steht in [CHANGELOG.md](CHANGELOG.md), aus Sicht der
Nutzer:innen und nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/).

## Mitmachen

Fehler und Vorschläge gern als
[Issue](https://github.com/Revisor01/moin-kark/issues). Sicherheitslücken bitte
vertraulich melden, wie in [SECURITY.md](SECURITY.md) beschrieben. Wie Beiträge
aussehen sollen, steht in [CONTRIBUTING.md](CONTRIBUTING.md).

## Datenschutz

Kein Konto, keine Werbung. Merkliste, Erinnerungen und Standort bleiben auf dem
Gerät. Gezählt wird nur anonym und auf eigenem Server, welche Funktionen
benutzt, welche Termine gemerkt und welche Gemeinde-Abos angetippt werden.

- App und Karte: [simonluthe.de/apps/moinkark/datenschutz](https://simonluthe.de/apps/moinkark/datenschutz/)
- Homepage: [moin-kark.de/datenschutz](https://moin-kark.de/datenschutz/)

## Lizenz

[GNU Affero General Public License v3.0](LICENSE). Wer Moin Kark verändert und
anderen zur Verfügung stellt, auch als Webdienst, legt den Quelltext unter
derselben Lizenz offen.

Für Inhalt und Richtigkeit der Termine sind die Kirchengemeinden verantwortlich.

## Kontakt

Pastor Simon Luthe für den Kirchenkreis Dithmarschen ·
[moin@moin-kark.de](mailto:moin@moin-kark.de) · [moin-kark.de](https://moin-kark.de)
