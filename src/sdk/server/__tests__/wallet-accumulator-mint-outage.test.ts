import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { loadMint } = vi.hoisted(() => ({ loadMint: vi.fn<() => Promise<void>>() }));

vi.mock("@cashu/cashu-ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@cashu/cashu-ts")>();
  const { DEFAULT_REQUIRED_NUTS } = await import("../../../lib/cashu/health");
  const nuts = {
    ...Object.fromEntries(DEFAULT_REQUIRED_NUTS.map((nut) => [String(nut), { supported: true }])),
    "4": { methods: [{ method: "bolt11", unit: "sat" }] },
    "5": { methods: [{ method: "bolt11", unit: "sat" }] },
  };
  class Wallet {
    loadMint = loadMint;
    getMintInfo = () => ({ cache: { nuts } });
    keyChain = {
      getKeyset: (id: string) => {
        if (id === "unknown") throw new Error("Keyset not found");
        return { expiry: 1 };
      },
    };
  }
  return { ...actual, Wallet };
});

const { getWallet } = await import("../../../lib/cashu/wallet");
const { startAccumulatorMonitor } = await import("../wallet-accumulator-monitor");

const HOUR_MS = 60 * 60_000;
const DVM_ID = "dvm-outage";
const KEYSETS = ["unknown", "expired-a", "expired-b"];

/** Start the real monitor over rows held at `mintUrl`; returns the parameters of every row deletion. */
function monitorRowsAt(mintUrl: string): { deletions: unknown[][]; stop: () => void } {
  const deletions: unknown[][] = [];
  const query = (text: string, params: unknown[] = []) => {
    if (text.includes("pg_try_advisory_lock")) return Promise.resolve({ rows: [{ acquired: true }] });
    if (text.includes("SELECT DISTINCT mint_url, proof_keyset_id")) {
      return Promise.resolve({
        rows: KEYSETS.map((id) => ({ mint_url: mintUrl, proof_keyset_id: id })),
      });
    }
    if (text.startsWith("DELETE FROM wallet_accumulator")) {
      deletions.push(params);
      return Promise.resolve({ rows: [], rowCount: 1 });
    }
    return Promise.resolve({ rows: [], rowCount: 0 });
  };
  const pool = {
    connect: () => Promise.resolve({ query, release: () => undefined }),
  } as unknown as Pool;
  return { deletions, stop: startAccumulatorMonitor({ pool, dvmId: DVM_ID }).stop };
}

describe("accumulator monitor during a mint outage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    loadMint.mockReset().mockRejectedValue(new Error("404"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("settles to one attempt an hour, keeps every row, and resumes after the mint returns", async () => {
    const mintUrl = "https://outage.example.com";
    const monitor = monitorRowsAt(mintUrl);

    await vi.advanceTimersByTimeAsync(2 * HOUR_MS);
    const attemptsWhileBackingOff = loadMint.mock.calls.length;
    expect(attemptsWhileBackingOff).toBeLessThanOrEqual(8);

    await vi.advanceTimersByTimeAsync(24 * HOUR_MS);
    expect(loadMint.mock.calls.length - attemptsWhileBackingOff).toBe(24);
    expect(monitor.deletions).toEqual([]);

    loadMint.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(HOUR_MS);
    // The mint not knowing one keyset must not read as another outage and hide the rest.
    expect(monitor.deletions.slice(0, 2)).toEqual([
      [DVM_ID, mintUrl, "expired-a"],
      [DVM_ID, mintUrl, "expired-b"],
    ]);
    monitor.stop();
  });

  it("lets a payment load the mint the moment it returns", async () => {
    const mintUrl = "https://payment-during-outage.example.com";
    const monitor = monitorRowsAt(mintUrl);
    await vi.advanceTimersByTimeAsync(2 * HOUR_MS);
    const attempts = loadMint.mock.calls.length;

    loadMint.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(loadMint).toHaveBeenCalledTimes(attempts);
    await expect(getWallet(mintUrl)).resolves.toBeDefined();
    monitor.stop();
  });
});
