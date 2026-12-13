// Bitte um eine Bewertung: jede fünfte Öffnung fragt einmal, frühestens drei Tage nach dem ersten Start, nur über die Systemabfrage des Stores.
import { AppState, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as StoreReview from "expo-store-review";
import { useEffect, useRef, useState } from "react";

export const REVIEW_ASK_KEY = "kkd:reviewAsk";
export const REVIEW_ASK_EVERY = 5;
// Kurz warten, damit die Abfrage nicht in den ersten Blick oder einen gerade geöffneten Termin fällt.
export const REVIEW_ASK_DELAY_MS = 2000;
// Wer die App gerade erst hat, kann sie noch nicht bewerten.
export const REVIEW_ASK_MIN_AGE_MS = 3 * 86400_000;
// Android meldet „background“ auch bei Systemdialogen und fremden Fenstern; die dauern kürzer.
export const REVIEW_ASK_MIN_AWAY_MS = 30_000;

export interface ReviewAskState {
  opens: number;
  /** Öffnung, die zuletzt gefragt hat, damit eine Öffnung nur einmal fragt. */
  askedAt: number | null;
  /** Zeitpunkt der ersten gezählten Öffnung in ms. */
  firstOpenAt: number | null;
}

export const INITIAL_REVIEW_ASK: ReviewAskState = { opens: 0, askedAt: null, firstOpenAt: null };

export function opened(s: ReviewAskState, now: number): ReviewAskState {
  return { ...s, opens: s.opens + 1, firstOpenAt: s.firstOpenAt ?? now };
}

export function isDue(s: ReviewAskState, now: number): boolean {
  if (s.opens === 0 || s.opens % REVIEW_ASK_EVERY !== 0 || s.askedAt === s.opens) return false;
  return s.firstOpenAt !== null && now - s.firstOpenAt >= REVIEW_ASK_MIN_AGE_MS;
}

/** Ob eine Rückkehr aus dem Hintergrund als neue Öffnung zählt. */
export function countsAsOpening(awayMs: number): boolean {
  return awayMs >= REVIEW_ASK_MIN_AWAY_MS;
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
    const firstOpenAt =
      typeof v.firstOpenAt === "number" && Number.isFinite(v.firstOpenAt) && v.firstOpenAt > 0
        ? v.firstOpenAt
        : null;
    return { opens, askedAt, firstOpenAt };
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

/** Zählt Start und Rückkehr nach längerer Abwesenheit; eine fällige Bitte wartet, bis `calm` gilt. */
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
        setDue(isDue(next, Date.now()));
        return next;
      });
    };
    step((s) => opened(s, Date.now()));
    // Nur aus dem Hintergrund; „inactive“ kommt auch vom Kontrollzentrum.
    let awaySince: number | null = AppState.currentState === "background" ? Date.now() : null;
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background") awaySince ??= Date.now();
      if (next !== "active" || awaySince === null) return;
      const away = Date.now() - awaySince;
      awaySince = null;
      if (countsAsOpening(away)) step((s) => opened(s, Date.now()));
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === "web" || !due || !calm || !chain.current) return;
    const timer = setTimeout(() => {
      const prev = chain.current!;
      chain.current = prev.then(async (s) => {
        if (!isDue(s, Date.now())) return s;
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
