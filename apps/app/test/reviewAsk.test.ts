import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { flush, renderHook, storage } from "./helpers";

const rn = vi.hoisted(() => {
  const listeners: ((s: string) => void)[] = [];
  return {
    listeners,
    Platform: { OS: "ios" as string },
    AppState: {
      currentState: "active",
      addEventListener: (_t: string, fn: (s: string) => void) => {
        listeners.push(fn);
        return { remove: () => listeners.splice(listeners.indexOf(fn), 1) };
      },
    },
  };
});
const review = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(async () => true),
  hasAction: vi.fn(async () => true),
  requestReview: vi.fn(async () => {}),
}));

vi.mock("react-native", () => ({ Platform: rn.Platform, AppState: rn.AppState }));
vi.mock("@react-native-async-storage/async-storage", async () => ({
  default: (await import("./helpers")).storage,
}));
vi.mock("expo-store-review", () => review);

import {
  INITIAL_REVIEW_ASK,
  REVIEW_ASK_DELAY_MS,
  REVIEW_ASK_KEY,
  REVIEW_ASK_MIN_AGE_MS,
  REVIEW_ASK_MIN_AWAY_MS,
  asked,
  countsAsOpening,
  isDue,
  opened,
  parseReviewAsk,
  useReviewAsk,
  type ReviewAskState,
} from "../lib/reviewAsk";

const T0 = Date.parse("2026-12-24T10:00:00Z");
const DAY = 86400_000;
/** Erste Öffnung vor vier Tagen: alt genug für die Bitte. */
const OLD = T0 - 4 * DAY;

const stored = () => JSON.parse(storage.peek(REVIEW_ASK_KEY) ?? "null") as ReviewAskState | null;
const seed = (opens: number, firstOpenAt: number | null = OLD, askedAt: number | null = null) =>
  storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens, askedAt, firstOpenAt }));
const switchTo = async (state: string) => {
  await act(async () => {
    for (const fn of [...rn.listeners]) fn(state);
  });
  await flush();
};
const wait = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await flush();
};
/** Einmal in den Hintergrund und nach `ms` zurück. */
const away = async (ms: number) => {
  await switchTo("background");
  vi.setSystemTime(Date.now() + ms);
  await switchTo("active");
};

function openTimes(n: number, from: ReviewAskState = INITIAL_REVIEW_ASK, at = OLD): ReviewAskState {
  let s = from;
  for (let i = 0; i < n; i++) s = opened(s, at);
  return s;
}

describe("Zähllogik", () => {
  it("ist bei der 5. und 10. Öffnung fällig, sonst nicht", () => {
    const due: number[] = [];
    let s = INITIAL_REVIEW_ASK;
    for (let i = 1; i <= 12; i++) {
      s = opened(s, OLD);
      if (isDue(s, T0)) {
        due.push(s.opens);
        s = asked(s);
      }
    }
    expect(due).toEqual([5, 10]);
  });

  it("vor der ersten Öffnung ist nichts fällig", () => {
    expect(isDue(INITIAL_REVIEW_ASK, T0)).toBe(false);
  });

  it("merkt sich den Zeitpunkt der ersten Öffnung und überschreibt ihn nicht", () => {
    const s = opened(opened(INITIAL_REVIEW_ASK, OLD), T0);
    expect(s).toEqual({ opens: 2, askedAt: null, firstOpenAt: OLD });
  });

  it("fragt in den ersten drei Tagen nicht, auch nicht bei der fünften Öffnung", () => {
    const s = openTimes(5, INITIAL_REVIEW_ASK, T0);
    expect(isDue(s, T0)).toBe(false);
    expect(isDue(s, T0 + REVIEW_ASK_MIN_AGE_MS - 1)).toBe(false);
    expect(isDue(s, T0 + REVIEW_ASK_MIN_AGE_MS)).toBe(true);
  });

  it("ohne bekannten ersten Start ist nichts fällig", () => {
    expect(isDue({ opens: 5, askedAt: null, firstOpenAt: null }, T0)).toBe(false);
  });

  it("eine Öffnung fragt nur einmal", () => {
    const s = asked(openTimes(5));
    expect(s).toEqual({ opens: 5, askedAt: 5, firstOpenAt: OLD });
    expect(isDue(s, T0)).toBe(false);
    expect(isDue(asked(s), T0)).toBe(false);
  });

  it("eine verpasste fünfte Öffnung wird nicht nachgeholt", () => {
    // Wer bei der 5. nie an eine ruhige Stelle kam, wird erst bei der 10. gefragt.
    expect(isDue(openTimes(6), T0)).toBe(false);
    expect(isDue(openTimes(10), T0)).toBe(true);
  });

  it("zählt eine Rückkehr erst nach 30 Sekunden im Hintergrund", () => {
    expect(REVIEW_ASK_MIN_AWAY_MS).toBe(30_000);
    expect(countsAsOpening(0)).toBe(false);
    expect(countsAsOpening(29_999)).toBe(false);
    expect(countsAsOpening(30_000)).toBe(true);
  });
});

describe("parseReviewAsk", () => {
  it("liest den gespeicherten Stand zurück", () => {
    const s = { opens: 7, askedAt: 5, firstOpenAt: OLD };
    expect(parseReviewAsk(JSON.stringify(s))).toEqual(s);
  });

  it("beginnt ohne oder mit beschädigtem Eintrag bei null", () => {
    const leer = { opens: 0, askedAt: null, firstOpenAt: null };
    expect(parseReviewAsk(null)).toEqual(leer);
    expect(parseReviewAsk("{kaputt")).toEqual(leer);
    expect(parseReviewAsk('{"opens":-3,"askedAt":"x","firstOpenAt":"gestern"}')).toEqual(leer);
  });

  it("liest einen Stand ohne ersten Start und setzt ihn bei der nächsten Öffnung", () => {
    const alt = parseReviewAsk('{"opens":4,"askedAt":null}');
    expect(alt).toEqual({ opens: 4, askedAt: null, firstOpenAt: null });
    expect(opened(alt, T0)).toEqual({ opens: 5, askedAt: null, firstOpenAt: T0 });
  });
});

describe("useReviewAsk", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(T0);
    storage.reset();
    rn.listeners.length = 0;
    rn.Platform.OS = "ios";
    rn.AppState.currentState = "active";
    review.isAvailableAsync.mockReset().mockResolvedValue(true);
    review.requestReview.mockReset().mockResolvedValue(undefined);
    review.hasAction.mockReset().mockResolvedValue(true);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("zählt den Start und speichert ihn mit dem Zeitpunkt", async () => {
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()).toEqual({ opens: 1, askedAt: null, firstOpenAt: T0 });
    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    await hook.unmount();
  });

  it("fragt bei der fünften Öffnung genau einmal über die Systemabfrage", async () => {
    seed(4);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()).toEqual({ opens: 5, askedAt: null, firstOpenAt: OLD });

    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual({ opens: 5, askedAt: 5, firstOpenAt: OLD });

    // Weitere Ruhe in derselben Öffnung fragt nicht noch einmal.
    await hook.rerender(false);
    await hook.rerender(true);
    await wait(REVIEW_ASK_DELAY_MS * 3);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    await hook.unmount();
  });

  it("fragt bei der fünften Öffnung nicht, wenn der erste Start erst gestern war", async () => {
    seed(4, T0 - DAY);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS * 3);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: null, firstOpenAt: T0 - DAY });
    await hook.unmount();
  });

  it("zählt die Rückkehr nach 30 Sekunden im Hintergrund, nicht aus „inactive“", async () => {
    seed(3);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()?.opens).toBe(4);

    await switchTo("inactive");
    vi.setSystemTime(Date.now() + 60_000);
    await switchTo("active");
    expect(stored()?.opens).toBe(4);

    await away(REVIEW_ASK_MIN_AWAY_MS);
    expect(stored()?.opens).toBe(5);

    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual({ opens: 5, askedAt: 5, firstOpenAt: OLD });
    await hook.unmount();
  });

  it("zählt kurze Abwesenheiten nicht, etwa Systemdialoge auf Android", async () => {
    rn.Platform.OS = "android";
    seed(1);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()?.opens).toBe(2);

    // Standort-Erlaubnis, Mitteilungs-Erlaubnis, Teilen, Kalender: je ein paar Sekunden.
    for (const ms of [2_000, 5_000, 12_000, 29_999]) await away(ms);
    expect(stored()?.opens).toBe(2);
    await wait(REVIEW_ASK_DELAY_MS * 3);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    await hook.unmount();
  });

  it("misst die Abwesenheit ab dem ersten „background“, auch über „inactive“ hinweg", async () => {
    seed(1);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await switchTo("background");
    vi.setSystemTime(Date.now() + 20_000);
    await switchTo("inactive");
    vi.setSystemTime(Date.now() + 10_000);
    await switchTo("active");
    expect(stored()?.opens).toBe(3);
    await hook.unmount();
  });

  it("wartet, bis die Stelle ruhig ist", async () => {
    seed(4);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), false as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS * 5);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: null, firstOpenAt: OLD });

    await hook.rerender(true);
    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    await hook.unmount();
  });

  it("verwirft die Wartezeit, wenn vorher ein Termin oder Filter aufgeht", async () => {
    seed(4);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS / 2);
    await hook.rerender(false);
    await wait(REVIEW_ASK_DELAY_MS * 2);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: null, firstOpenAt: OLD });
    await hook.unmount();
  });

  it("ohne Systemabfrage (TestFlight) fragt sie nicht und öffnet keine Store-Seite", async () => {
    review.isAvailableAsync.mockResolvedValue(false);
    seed(4);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: 5, firstOpenAt: OLD });
    await hook.unmount();
  });

  it("im Browser zählt und fragt sie nicht", async () => {
    rn.Platform.OS = "web";
    seed(4);
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS);
    expect(storage.setItem).toHaveBeenCalledTimes(0);
    expect(rn.listeners.length).toBe(0);
    expect(review.isAvailableAsync).toHaveBeenCalledTimes(0);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 4, askedAt: null, firstOpenAt: OLD });
    await hook.unmount();
  });
});
