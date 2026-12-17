import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { istAbend } from "@moinkark/shared";

const hoerer = new Set<() => void>();
let aktuell = istAbend(new Date());
let stopp: (() => void) | null = null;

function pruefen(): void {
  const neu = istAbend(new Date());
  if (neu === aktuell) return;
  aktuell = neu;
  hoerer.forEach((h) => h());
}

/** Ein Takt für alle Karten; nach dem Aufwachen sofort, weil Timer im Hintergrund stehen. */
export function abonnieren(h: () => void): () => void {
  hoerer.add(h);
  if (!stopp) {
    const takt = setInterval(pruefen, 60_000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") pruefen();
    });
    stopp = () => {
      clearInterval(takt);
      sub.remove();
    };
    pruefen();
  }
  return () => {
    hoerer.delete(h);
    if (hoerer.size === 0) {
      stopp?.();
      stopp = null;
    }
  };
}

export const abendJetzt = (): boolean => aktuell;

/** true, solange es in Dithmarschen dunkel ist. */
export function useAbend(): boolean {
  return useSyncExternalStore(abonnieren, abendJetzt, abendJetzt);
}
