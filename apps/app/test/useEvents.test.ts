import { beforeEach, describe, expect, it, vi } from "vitest";

const { api, refetch } = vi.hoisted(() => ({ api: { fetchVersion: vi.fn() }, refetch: vi.fn() }));
vi.mock("../lib/api", () => ({ ...api, fetchEvents: vi.fn(), fetchCategories: vi.fn() }));
vi.mock("../lib/eventCache", () => ({ loadCachedEntry: async () => null, saveCachedEvents: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ refetch, isSuccess: false, isError: false, isLoading: true, dataUpdatedAt: 0 }),
}));
vi.mock("react-native", () => ({
  // Beim Kaltstart auf iOS ist der Zustand noch nicht „active“.
  AppState: { currentState: "unknown", addEventListener: () => ({ remove: () => {} }) },
}));

import { AppState } from "react-native";
import { useEvents } from "../lib/hooks/useEvents";
import { flush, renderHook } from "./helpers";

describe("useEvents: Änderungen kurz nach dem Start", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    refetch.mockReset();
    api.fetchVersion.mockReset();
    (AppState as { currentState: string }).currentState = "unknown";
    return () => void vi.useRealTimers();
  });

  async function nachFuenfMinuten(versionen: string[]) {
    for (const v of versionen) api.fetchVersion.mockResolvedValueOnce(v);
    const hook = await renderHook(() => useEvents(), undefined);
    await flush();
    (AppState as { currentState: string }).currentState = "active";
    vi.advanceTimersByTime(5 * 60_000);
    await flush();
    await hook.unmount();
  }

  it("lädt neu, wenn sich der Bestand in den ersten 5 Minuten ändert", async () => {
    await nachFuenfMinuten(["a", "b"]);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("lädt nicht neu, wenn der Bestand gleich bleibt", async () => {
    await nachFuenfMinuten(["a", "a"]);
    expect(api.fetchVersion).toHaveBeenCalledTimes(2);
    expect(refetch).not.toHaveBeenCalled();
  });
});
