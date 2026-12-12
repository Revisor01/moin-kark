// Bitte um eine Bewertung: jede fünfte Öffnung fragt einmal, nur über die Systemabfrage des Stores.
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";
import { useEffect, useRef, useState } from "react";

export const REVIEW_ASK_KEY = "kkd:reviewAsk";
export const REVIEW_ASK_EVERY = 5;
// Kurz warten, damit die Abfrage nicht in den ersten Blick oder einen gerade geöffneten Termin fällt.
export const REVIEW_ASK_DELAY_MS = 2000;

export interface ReviewAskState {
  opens: number;
  /** Öffnung, die zuletzt gefragt hat, damit eine Öffnung nur einmal fragt. */
  askedAt: number | null;
}

export const INITIAL_REVIEW_ASK: ReviewAskState = { opens: 0, askedAt: null };

export function opened(s: ReviewAskState): ReviewAskState {
  return { ...s, opens: s.opens + 1 };
}

export function isDue(s: ReviewAskState): boolean {
  return s.opens > 0 && s.opens % REVIEW_ASK_EVERY === 0 && s.askedAt !== s.opens;
}

export function asked(s: ReviewAskState): ReviewAskState {
  return { ...s, askedAt: s.opens };
}

export function parseReviewAsk(raw: string | null): ReviewAskState {
  if (!raw) return INITIAL_REVIEW_ASK;
  try {
    const v = JSON.parse(raw) as Partial<ReviewAskState>;
    const opens = Number.isInteger(v.opens) && (v.opens as number) >= 0 ? (v.opens as number) : 0;
    const askedAt = Number.isInteger(v.askedAt) ? (v.askedAt as number) : null;
    return { opens, askedAt };
  } catch {
    return INITIAL_REVIEW_ASK;
  }
}

export async function loadReviewAsk(): Promise<ReviewAskState> {
  try {
    return parseReviewAsk(await AsyncStorage.getItem(REVIEW_ASK_KEY));
  } catch {
    return INITIAL_REVIEW_ASK;
  }
}

export async function saveReviewAsk(s: ReviewAskState): Promise<void> {
  await AsyncStorage.setItem(REVIEW_ASK_KEY, JSON.stringify(s)).catch(() => {});
}

/** Ohne Systemabfrage (Web, TestFlight) nichts tun; kein Rückfall auf die Store-Seite, Richtlinie 5.6.1. */
export async function requestSystemReview(): Promise<void> {
  try {
    if (await StoreReview.isAvailableAsync()) await StoreReview.requestReview();
  } catch {
    // Eine verpasste Bitte ist kein Fehler.
  }
}

/** Zählt Start und Rückkehr aus dem Hintergrund; eine fällige Bitte wartet, bis `calm` gilt. */
export function useReviewAsk(calm: boolean): void {
  const [due, setDue] = useState(false);
  // Kette statt Zustand, damit Laden, Zählen und Fragen nacheinander schreiben.
  const chain = useRef<Promise<ReviewAskState> | null>(null);

  useEffect(() => {
    if (Platform.OS === "web") return;
    const step = (fn: (s: ReviewAskState) => ReviewAskState) => {
      const prev = chain.current ?? loadReviewAsk();
      chain.current = prev.then(async (s) => {
        const next = fn(s);
        await saveReviewAsk(next);
        setDue(isDue(next));
        return next;
      });
    };
    step(opened);
    let last = AppState.currentState;
    // Nur aus dem Hintergrund; „inactive“ kommt auch vom Kontrollzentrum.
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && last === "background") step(opened);
      last = next;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web" || !due || !calm || !chain.current) return;
    const timer = setTimeout(() => {
      const prev = chain.current!;
      chain.current = prev.then(async (s) => {
        if (!isDue(s)) return s;
        const next = asked(s);
        await saveReviewAsk(next);
        setDue(false);
        void requestSystemReview();
        return next;
      });
    }, REVIEW_ASK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [due, calm]);
}
