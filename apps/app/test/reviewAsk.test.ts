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
  asked,
  isDue,
  opened,
  parseReviewAsk,
  useReviewAsk,
  type ReviewAskState,
} from "../lib/reviewAsk";

const stored = () => JSON.parse(storage.peek(REVIEW_ASK_KEY) ?? "null") as ReviewAskState | null;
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

function openTimes(n: number, from: ReviewAskState = INITIAL_REVIEW_ASK): ReviewAskState {
  let s = from;
  for (let i = 0; i < n; i++) s = opened(s);
  return s;
}

describe("Zähllogik", () => {
  it("ist bei der 5. und 10. Öffnung fällig, sonst nicht", () => {
    const due: number[] = [];
    let s = INITIAL_REVIEW_ASK;
    for (let i = 1; i <= 12; i++) {
      s = opened(s);
      if (isDue(s)) {
        due.push(s.opens);
        s = asked(s);
      }
    }
    expect(due).toEqual([5, 10]);
  });

  it("vor der ersten Öffnung ist nichts fällig", () => {
    expect(isDue(INITIAL_REVIEW_ASK)).toBe(false);
  });

  it("eine Öffnung fragt nur einmal", () => {
    const s = asked(openTimes(5));
    expect(s).toEqual({ opens: 5, askedAt: 5 });
    expect(isDue(s)).toBe(false);
    expect(isDue(asked(s))).toBe(false);
  });

  it("eine verpasste fünfte Öffnung wird nicht nachgeholt", () => {
    // Wer bei der 5. nie an eine ruhige Stelle kam, wird erst bei der 10. gefragt.
    expect(isDue(openTimes(6))).toBe(false);
    expect(isDue(openTimes(10))).toBe(true);
  });
});

describe("parseReviewAsk", () => {
  it("liest den gespeicherten Stand zurück", () => {
    const s = { opens: 7, askedAt: 5 };
    expect(parseReviewAsk(JSON.stringify(s))).toEqual(s);
  });

  it("beginnt ohne oder mit beschädigtem Eintrag bei null", () => {
    expect(parseReviewAsk(null)).toEqual({ opens: 0, askedAt: null });
    expect(parseReviewAsk("{kaputt")).toEqual({ opens: 0, askedAt: null });
    expect(parseReviewAsk('{"opens":-3,"askedAt":"x"}')).toEqual({ opens: 0, askedAt: null });
  });
});

describe("useReviewAsk", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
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

  it("zählt den Start und speichert ihn", async () => {
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()).toEqual({ opens: 1, askedAt: null });
    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    await hook.unmount();
  });

  it("fragt bei der fünften Öffnung genau einmal über die Systemabfrage", async () => {
    storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens: 4, askedAt: null }));
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()).toEqual({ opens: 5, askedAt: null });

    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual({ opens: 5, askedAt: 5 });

    // Weitere Ruhe in derselben Öffnung fragt nicht noch einmal.
    await hook.rerender(false);
    await hook.rerender(true);
    await wait(REVIEW_ASK_DELAY_MS * 3);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    await hook.unmount();
  });

  it("zählt die Rückkehr aus dem Hintergrund, nicht aus „inactive“", async () => {
    storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens: 3, askedAt: null }));
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    expect(stored()?.opens).toBe(4);

    await switchTo("inactive");
    await switchTo("active");
    expect(stored()?.opens).toBe(4);

    await switchTo("background");
    await switchTo("active");
    expect(stored()?.opens).toBe(5);

    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    expect(stored()).toEqual({ opens: 5, askedAt: 5 });
    await hook.unmount();
  });

  it("wartet, bis die Stelle ruhig ist", async () => {
    storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens: 4, askedAt: null }));
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), false as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS * 5);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: null });

    await hook.rerender(true);
    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(1);
    await hook.unmount();
  });

  it("verwirft die Wartezeit, wenn vorher ein Termin oder Filter aufgeht", async () => {
    storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens: 4, askedAt: null }));
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS / 2);
    await hook.rerender(false);
    await wait(REVIEW_ASK_DELAY_MS * 2);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: null });
    await hook.unmount();
  });

  it("ohne Systemabfrage (TestFlight) fragt sie nicht und öffnet keine Store-Seite", async () => {
    review.isAvailableAsync.mockResolvedValue(false);
    storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens: 4, askedAt: null }));
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 5, askedAt: 5 });
    await hook.unmount();
  });

  it("im Browser zählt und fragt sie nicht", async () => {
    rn.Platform.OS = "web";
    storage.seed(REVIEW_ASK_KEY, JSON.stringify({ opens: 4, askedAt: null }));
    const hook = await renderHook((calm: boolean) => useReviewAsk(calm), true as boolean);
    await flush();
    await wait(REVIEW_ASK_DELAY_MS);
    expect(storage.setItem).toHaveBeenCalledTimes(0);
    expect(rn.listeners.length).toBe(0);
    expect(review.isAvailableAsync).toHaveBeenCalledTimes(0);
    expect(review.requestReview).toHaveBeenCalledTimes(0);
    expect(stored()).toEqual({ opens: 4, askedAt: null });
    await hook.unmount();
  });
});
