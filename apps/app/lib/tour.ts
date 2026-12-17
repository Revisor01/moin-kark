// Einführung auf der echten Oberfläche: Schritte und Lage der Hervorhebung.
import type { ComponentRef } from "react";
import type { View } from "react-native";
import { HANDLE_HEIGHT, SHEET_FULL_FRACTION } from "./listLayout";
import { spacing } from "./theme";

/** Wert hinter einem Ref auf eine View. */
export type ViewRef = ComponentRef<typeof View>;

export type TourStep = "liste" | "herz" | "teilen" | "kalender" | "abo" | "erinnerung" | "merkliste";

/** Schritte, für die ein Termin offen steht. */
export const EVENT_STEPS: readonly TourStep[] = ["teilen", "kalender", "abo"];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Nur Schritte, die es hier gibt: kein Griff neben der breiten Karte, keine Erinnerung im Browser. */
export function tourSteps(o: { wide: boolean; web: boolean; hasEvents: boolean; canShare: boolean; hasAbo: boolean }): TourStep[] {
  const steps: TourStep[] = [];
  if (!o.wide) steps.push("liste");
  if (o.hasEvents) {
    steps.push("herz");
    if (o.canShare) steps.push("teilen");
    steps.push("kalender");
    if (o.hasAbo) steps.push("abo");
  }
  steps.push(o.web ? "merkliste" : "erinnerung");
  return steps;
}

/** Griff des Listen-Blatts; gerechnet, weil eine Messung die laufende Animation nicht kennt. */
export function handleRect(root: { width: number; height: number }, mapAreaHeight: number, hiddenPx: number): Rect {
  const visible = mapAreaHeight * SHEET_FULL_FRACTION - hiddenPx;
  return { x: 0, y: root.height - visible, width: root.width, height: HANDLE_HEIGHT };
}

/** Im Blatt Gemessenes auf die Lage des Griffs beziehen, der Fehler der Animation hebt sich auf. */
export function onSheet(target: Rect, measuredHandle: Rect, handle: Rect): Rect {
  return { ...target, y: target.y - measuredHandle.y + handle.y };
}

/** Wie weit der Termin scrollen muss, damit das Ziel ganz über der Fußleiste steht. */
export function scrollToReveal(target: Rect, footerTop: number): number {
  return Math.max(0, target.y + target.height - footerTop);
}

/** Karte auf der Seite mit mehr Platz, waagerecht am Ziel ausgerichtet. */
export function cardPlacement(
  hole: Rect,
  root: { width: number; height: number },
  cardWidth: number,
  gap: number
): { left: number; top?: number; bottom?: number } {
  const left = Math.max(
    spacing.lg,
    Math.min(hole.x + hole.width - cardWidth, root.width - cardWidth - spacing.lg)
  );
  const above = hole.y + hole.height / 2 > root.height / 2;
  return above ? { left, bottom: root.height - hole.y + gap } : { left, top: hole.y + hole.height + gap };
}
