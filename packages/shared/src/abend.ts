/** Abendbilder nach Sonnenstand; gerechnet für die Mitte Dithmarschens statt mit dem Gerätestandort, der eine Freigabe bräuchte. */

const LAT = 54.2;
const LON = 9.1;
/** Grad unter dem Horizont, etwa 25 Minuten nach Sonnenuntergang. */
const DUNKEL_AB = -3;

const RAD = Math.PI / 180;

/** Sonnenhöhe in Grad, auf etwa 0,1° genau (Näherung des Astronomical Almanac). */
export function sonnenhoehe(zeit: Date, lat = LAT, lon = LON): number {
  const tage = zeit.getTime() / 86_400_000 + 2440587.5 - 2451545;
  const anomalie = (357.529 + 0.98560028 * tage) * RAD;
  const laenge = (280.459 + 0.98564736 * tage + 1.915 * Math.sin(anomalie) + 0.02 * Math.sin(2 * anomalie)) * RAD;
  const schiefe = (23.439 - 0.00000036 * tage) * RAD;
  const rektaszension = Math.atan2(Math.cos(schiefe) * Math.sin(laenge), Math.cos(laenge));
  const deklination = Math.asin(Math.sin(schiefe) * Math.sin(laenge));
  const sternzeit = (280.46061837 + 360.98564736629 * tage + lon) * RAD;
  const stundenwinkel = sternzeit - rektaszension;
  return (
    Math.asin(
      Math.sin(lat * RAD) * Math.sin(deklination) +
        Math.cos(lat * RAD) * Math.cos(deklination) * Math.cos(stundenwinkel)
    ) / RAD
  );
}

export function istAbend(zeit: Date): boolean {
  return sonnenhoehe(zeit) < DUNKEL_AB;
}
