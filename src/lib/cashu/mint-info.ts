import type { Wallet } from "@cashu/cashu-ts";

import { getWallet } from "./wallet";

const FIRST_RETRY_DELAY_MS = 60_000;
const MAX_RETRY_DELAY_MS = 60 * 60_000;

const unreachableMints = new Map<string, { delayMs: number; retryAtMs: number }>();

/**
 * NUT-02 `final_expiry` (unix seconds) for a specific keyset at a mint, or
 * `undefined` if the mint doesn't advertise one or the keyset is unknown.
 *
 * Used by the accumulator reaper: once `now > final_expiry`, the
 * mint has likely garbage-collected its spent-set, so accumulator rows
 * keyed by `(dvm_id, proof_secret_hash)` lose their enforcement meaning
 * and can be dropped.
 *
 * Network failures return `undefined` — the reaper treats unknown expiries
 * as "keep the row." A transient mint outage shouldn't drop rows.
 *
 * The reaper asks every tick, so after a failure this skips the mint for a
 * minute, doubling to an hour. The wait lives here rather than in `getWallet`
 * because payments load the mint too and must retry as soon as it returns.
 */
export async function getKeysetFinalExpiry(
  mintUrl: string,
  keysetId: string
): Promise<number | undefined> {
  const outage = unreachableMints.get(mintUrl);
  if (outage && Date.now() < outage.retryAtMs) return undefined;

  let wallet: Wallet;
  try {
    wallet = await getWallet(mintUrl);
  } catch {
    const delayMs = outage
      ? Math.min(outage.delayMs * 2, MAX_RETRY_DELAY_MS)
      : FIRST_RETRY_DELAY_MS;
    unreachableMints.set(mintUrl, { delayMs, retryAtMs: Date.now() + delayMs });
    return undefined;
  }
  unreachableMints.delete(mintUrl);

  try {
    return wallet.keyChain.getKeyset(keysetId).expiry;
  } catch {
    return undefined;
  }
}
