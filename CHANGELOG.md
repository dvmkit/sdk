# Changelog

## Unreleased

- Fixed: a DVM holding Cashu rows from an unreachable mint no longer retries that mint every 30 seconds. The keyset-expiry check now waits a minute after a failure, doubling to an hour, and resumes once the mint answers. Payments still contact the mint immediately, and no rows are dropped during the outage.

## Upgrade details

- New x402 fallback funding IDs use an opaque authorization digest if the facilitator confirms payment without a transaction hash. Existing funding IDs remain valid for replay and receipt recovery. Payer-limit errors omit the wallet address. The caller-facing settlement headers retain the optional `payer` for x402 compatibility.
- Pause fallback x402 funding and stop all older writers sharing the payment store before enabling the upgrade. Overlapping versions can credit the same authorization once under each ID format. After any digest-keyed payment commits, keep fallback x402 funding disabled on rollback unless the rollback build also recognizes digest markers. Once receiver keys are migrated, keep related report delivery paused on rollback unless the rollback build emits the same opaque IDs.
- Pause new draws on legacy hashless x402 credits before assigning their report keys at cutover. Keep draw creation on those credits paused through any rollback to a build without the reservation. This includes job submissions, balance payments, standing mandates on running jobs, and direct ledger writes. Resume only when every draw writer enforces the reservation again. An older writer can take a key already assigned to the historical draw and change its report ID on the next upgrade.
- If sent or queued reports contain legacy x402 IDs, reconcile their deliveries before cutover and map the SDK-generated keys in related receiver records before releasing new reports. The original draw uses a reserved report ID to keep it distinct from caller draws on the same credit. Existing caller draws keep their IDs. Queued reports retain the identifiers under which they may already have been delivered.

The Tempo close-report routes below shipped in `0.10.0`. The completed-draw refund changes are included in `0.11.0-rc.1`.

- Add authenticated admin routes to list, retry, and write off hosted Tempo close reports, with exact native amounts and explicit refusal codes. New wire examples are in `protocol-fixtures/tempo-close-reports.json`. Existing direct write-off calls retain their boolean result; `includeDetails: true` additionally returns the amount forgone. The default list is an action queue; `all=1` exposes terminal history with per-row action flags and write-off details. Successful retries emit a catalogued audit event. Initialization adds a nullable write-off timestamp column; existing decision times remain unknown.

- Add authenticated `POST /admin/credit/refund-draw` to restore all or part of a completed credit draw to its original open credit, with durable refund IDs, original-result replay, ownership checks, and original-asset restoration. The `refund` report kind posts `/_internal/credit-draw-refund` with `dvmId`, `creditId`, `drawId`, `jobId`, `refundId`, `amountMicro`, `creditCurrency`, `ledgerSeq`, `refundedAt`, and optional `reason`. The portable fixture is `protocol-fixtures/credit-draw-refund.json`.
- Initialize the additive `credit_draw_refunds` history table, nullable `credits.last_funding_ledger_seq`, nullable `credit_draws.settled_sats` and `credit_draws.refund_dvm_id`, and `credit_funding_lots.sats_basis_known` defaulting to false. Financial evidence exports retain these facts without request or free-text reason content. Bitcoin restoration requires authoritative actual-settlement `settled_sats`, including zero. Historical `allocated_msats` markers alone are insufficient; missing basis returns `credit_refund_basis_unavailable`. Both historical evidence refusals direct an operator to inspect independent payment/funding/drain evidence before arranging a repair, because retry alone supplies no proof. Zero-sat rounding stays distinct from missing basis.
- Before the first refund, deploy the platform endpoint, pause monetary writes, and upgrade every process sharing the ledger and outbox, including funding writers and retry workers. Older writers can invalidate the funding watermark, and older readers cannot interpret the new report kind or known-zero lots. Mixed-version monetary history after new metadata is written needs a state compatibility assessment. Assess state compatibility before rolling back after refund state exists; additive DDL alone does not make rolling activation or rollback safe. Ambiguous historical full-drain reopening returns HTTP 422 `credit_refund_state_unavailable`; known closure remains `credit_not_open`, proven reopening remains eligible, and exact replay retains its original result.

### Breaking changes

- The public `CreditLedgerLike` interface now requires `refundDraw`. This is a breaking change for custom credit stores: implement transactional refund accounting and report enqueue before using this interface with the new SDK. The provided memory ledger remains development-only and cannot serve the admin refund route.

## [0.46.2](https://github.com/dvmkit/sdk/compare/v0.46.1...v0.46.2) (2026-12-08)


### Bug Fixes

* **cashu:** back off the keyset-expiry check when a mint is unreachable ([#237](https://github.com/dvmkit/sdk/issues/237)) ([42b8f6b](https://github.com/dvmkit/sdk/commit/42b8f6b2e27d2c7a9dcfa66ded78cbd8072918f6))

## [0.46.1](https://github.com/dvmkit/sdk/compare/v0.46.0...v0.46.1) (2026-12-07)

- Changed: an agent wallet with no configured mints now funds at `https://mint.macadamia.cash` instead of `https://mint.coinos.io`, whose mint is offline. Wallets with configured mints are unaffected. To restore a seed that was funded under the old default, name that mint explicitly: `dvm wallet restore --mint https://mint.coinos.io`.
- Fixed: a cooperative x402 drain now follows the requested credit's own recorded channel, including one recorded at another origin of the same attested DVM. If the DVM's terms no longer derive that channel, the drain refuses with `x402_channel_mismatch` and timed-withdrawal guidance before signing or reading anything. It no longer signs a refund voucher for, or resets the local cursor of, a sibling credit's channel. A credit without its own record still drains through a channel it shares with an earlier credit of that DVM, unless the local credit store tracks that earlier credit as live. Two own records across verified origins raise `x402_channel_ambiguous`.
- Fixed: funding, corrective re-signing, `assertX402RequirementDescribesChannel` and the drain pick the batch offer that derives the recorded channel, wherever it appears in the challenge. Before, a DVM that listed a new payout offer ahead of the recorded one caused a refused top-up. `x402_batch_not_offered` still applies when the channel's chain is not offered, and `x402_channel_mismatch` when no offer on it derives the channel.

### Bug Fixes

* **wallet:** move the default mint to macadamia ([#236](https://github.com/dvmkit/sdk/issues/236)) ([d3b9fee](https://github.com/dvmkit/sdk/commit/d3b9feeff6359fb67fb69e97be63b5f5ac62c030))
* **x402:** bind cooperative drain to the requested credit's channel and recorded offer ([c407bf3](https://github.com/dvmkit/sdk/commit/c407bf3b7ef553817e6f9321fa2dfff9d7e291e7))
* **x402:** bind cooperative refund retries to the selected channel ([295671b](https://github.com/dvmkit/sdk/commit/295671b1e49df1bc6ab3b64d0b191f3c497b3585))

## [0.46.0](https://github.com/dvmkit/sdk/compare/v0.45.0...v0.46.0) (2026-11-23)

### Breaking API changes

- The public `CreditTerms` interface from `@dvmkit/sdk/server` now declares `mandate_max_duration?: null`. Extensions that declare a numeric property with the same name must rename their custom property or adopt the SDK field's type. A value of `null` indicates support for caller-chosen mandate expiry without a duration ceiling.
- `SDKJobContext` gains `sleep` and `sleepUntil`. Existing builder handlers require no changes; custom implementations of `SDKJobContext` must implement the two new methods.
- Job store implementations must replace `heartbeatActiveJobs` with `heartbeatJobExecutors`, which compares the executor's sleep generation before refreshing activity. Implement `failReactivation` as a compare-and-set against the observed job snapshot and verified inbound progress. Use `ctx.complete` or `ctx.fail` for provider outcomes. Only callers can send `decline`.
- Additive: standing credit mandates accept caller-chosen future expiries, advertised with `credit.mandate_max_duration: null` on `/v1/info`; `ctx.sleep` and `ctx.sleepUntil` provide durable waits, `/v1/job` reports optional `working.wake_at_ms`, and `createTestContext` can inspect sleeps. Wire examples are in `protocol-fixtures/durable-sleep-v1.json`.
- Fixed: mandate settlement rolls back if the mandate expires while the provider clears the ask's skip marker.

### Migrations

- Postgres initialization adds `sleep_until_ms`, `sleep_id`, `sleep_generation`, and `sleep_resumes` to `jobs`. An older worker ignores these columns and reaps sleeping jobs as `worker_died_mid_job` after its watchdog window (five minutes by default), charging finished pieces. Do not run older workers against a store that holds sleeping jobs.
- Postgres initialization also adds nullable `job_payment_intents.request_seq` so recovery can match an accepted rail payment to its ask. Existing intents keep an unknown request sequence.
- Mandate jobs that are mid-run with rail payments recorded before this upgrade can, on replay, treat a later balance-only deposit as payment for their next ask. Let such jobs finish before upgrading. Payments recorded after the upgrade match their ask exactly.

### Compatibility requirements

- Node.js 22 or newer, unchanged. No dependency floor changes.

### dvmctl and platform prerequisites

- A platform that projects SDK diagnostics must admit the catalogue events `replay_divergence` and `sleep_not_durable` and the reason `job_sleeping`; until then they are stored as `diagnostic.unknown`.
- dvmctl 0.20.1 runs `dev` and `serve` on its own pinned SDK 0.37.0, so a handler that calls `ctx.sleep` cannot run under those commands until a dvmctl release pins this version. A container deploy builds with the project's own SDK and needs no dvmctl change.


### ⚠ BREAKING CHANGES

* **sdk:** custom SDKJobContext implementations must add sleep and sleepUntil. Job stores must replace heartbeatActiveJobs with heartbeatJobExecutors and implement failReactivation as a compare-and-set. Postgres initialization adds sleep columns to jobs and a nullable request_seq to job_payment_intents.
* **sdk:** the public CreditTerms interface from @dvmkit/sdk/server now declares mandate_max_duration?: null. Extensions declaring a numeric property with that name must rename it or adopt the SDK field's type.

### Features

* **sdk:** add durable job sleeps that survive restarts ([#230](https://github.com/dvmkit/sdk/issues/230)) ([ca95a64](https://github.com/dvmkit/sdk/commit/ca95a6409ce9a0daedda74a069c86b55a152b2ca))
* **sdk:** let callers choose standing mandate expiry ([#228](https://github.com/dvmkit/sdk/issues/228)) ([ecf130d](https://github.com/dvmkit/sdk/commit/ecf130d9add5e74e00b9ddc46a34c87d8a25e057))


### Miscellaneous Chores

* roll API baseline to v0.45.0 ([#231](https://github.com/dvmkit/sdk/issues/231)) ([01763ad](https://github.com/dvmkit/sdk/commit/01763adbb78e29e670cb750f2ac4ff5dbf594099))

## [0.45.0](https://github.com/dvmkit/sdk/compare/v0.44.2...v0.45.0) (2026-11-22)

### Breaking changes

- New x402 credits derive per-DVM batch channels using the verified attested identity, or the endpoint origin when no verified identity is available. The attested identity keeps the channel ID stable across origins for identical payment terms. Each funding request has its own `fund_id`. Re-funding a drained legacy credit by explicitly using its old credit ID at the recorded origin keeps using the recorded legacy channel and network. The internal entry exports `deriveX402ChannelSalt` and `deriveLegacyX402ChannelSalt`. Batch correction requires the recorded channel ID.
- Cooperative drain can follow an attested credit's channel across origins when the stored and requested identities match. When several fallback records qualify, drain using the credit ID at its recorded origin, or use the channel ID for a timed on-chain withdrawal. Automatic adoption of an unrecorded legacy channel assumes one DVM per origin. At a self-hosted origin serving several DVMs with identical payment terms, chain state alone cannot identify the owner. Drain with an explicit credit ID that has a known local channel record.


### ⚠ BREAKING CHANGES

* **x402:** scope batch channel salts per DVM ([#224](https://github.com/dvmkit/sdk/issues/224))

### Bug Fixes

* **x402:** scope batch channel salts per DVM ([#224](https://github.com/dvmkit/sdk/issues/224)) ([f5436d8](https://github.com/dvmkit/sdk/commit/f5436d8216046292c00f111e9b8c18ed50ad3d8b))


### Miscellaneous Chores

* roll API baseline to v0.44.2 ([#225](https://github.com/dvmkit/sdk/issues/225)) ([457c9ad](https://github.com/dvmkit/sdk/commit/457c9adc49c5ad5c34195e4aa653879d237677bf))

## [0.44.2](https://github.com/dvmkit/sdk/compare/v0.44.1...v0.44.2) (2026-11-22)

- A successful x402 cooperative refund with invalid channel state keeps the caller's pre-refund chain snapshot for reporting. The SDK marks it unreconciled and reads fresh chain state before sizing the next funding payment.


### Bug Fixes

* **server:** report Lightning invoice repairs through the deposit override ([79e1f9f](https://github.com/dvmkit/sdk/commit/79e1f9f207a736bda2c006109d8c6dd322c5a704))
* **server:** settle a Tempo charge on retry after an unconfirmed broadcast ([ceb1128](https://github.com/dvmkit/sdk/commit/ceb11286f17032e5e0e19001d5c05810f0e92634))
* **x402:** preserve channel records after malformed refund state ([3362f4c](https://github.com/dvmkit/sdk/commit/3362f4c4723957faf138c548ab07e6a64c380013))


### Miscellaneous Chores

* roll API baseline to v0.44.1 ([#223](https://github.com/dvmkit/sdk/issues/223)) ([32654d8](https://github.com/dvmkit/sdk/commit/32654d85a9bd248b732dcb84d811728f98834d59))

## [0.44.1](https://github.com/dvmkit/sdk/compare/v0.44.0...v0.44.1) (2026-11-21)


### Bug Fixes

* **server:** redact x402 fallback funding references ([fc23255](https://github.com/dvmkit/sdk/commit/fc23255ccde740f5bc6ce2723f54ed8d346ddd3e))
* **server:** report committed x402 deposits through overrides ([f3ffc2a](https://github.com/dvmkit/sdk/commit/f3ffc2a2bb8c096283ab99cfee38a27d2a12c8e2))
* **server:** settle a Tempo charge from the chain when its broadcast call fails ([efc66d6](https://github.com/dvmkit/sdk/commit/efc66d610eb852e89bfe207a6652d080c9855e21))


### Miscellaneous Chores

* roll API baseline to v0.44.0 ([#218](https://github.com/dvmkit/sdk/issues/218)) ([4db5a64](https://github.com/dvmkit/sdk/commit/4db5a64651aec271152cf70bea0013491238d748))

## [0.44.0](https://github.com/dvmkit/sdk/compare/v0.43.0...v0.44.0) (2026-11-20)


### Features

* export a diagnostic projection epoch that moves only on narrowing ([#211](https://github.com/dvmkit/sdk/issues/211)) ([75cbb39](https://github.com/dvmkit/sdk/commit/75cbb39fe1015181ed990b05ad8a1136fa4c8ddd))


### Miscellaneous Chores

* roll API baseline to v0.43.0 ([#213](https://github.com/dvmkit/sdk/issues/213)) ([7507ae3](https://github.com/dvmkit/sdk/commit/7507ae383c264206cc19953c0396e5f72066d884))

## [0.43.0](https://github.com/dvmkit/sdk/compare/v0.42.0...v0.43.0) (2026-11-19)

- A resent x402 channel deposit whose payment terms changed after the DVM already took it is answered from its stored attempt (settled, reconciled on chain, or already complete) instead of `requirements_mismatch`; a stored deposit that never left is refused with `requirements_mismatch` and is never settled under the old terms. A caller that re-signs under the changed terms replaces an expired `prepared` deposit for the same credit effect instead of failing on an identity conflict.
- Credit-deposit reports for settled one-request Tempo charges can include the verified transfer payer as an optional lowercase `payerAddress`.
- Credit-deposit reports for settled one-request x402 exact payments can include the verified EIP-3009 authorizer as an optional lowercase `payerAddress`. The authenticated caller key remains separate.
- A standing-mandate ask the provider will not pay now carries `content.mandate_skipped.reason` on its `payment-request`, so a caller can pay the open ask at once instead of waiting out settlement timing. Providers advertise it as `credit.mandate_skipped: true` on `/v1/info`. The portable shape is in `protocol-fixtures/standing-mandate-v1.json`.

### Breaking API changes

- `JobRecord`, exported from `@dvmkit/sdk` and `@dvmkit/sdk/server`, drops `receivedProofs`. Payment results and `JobManager` job objects also drop the field. Remove it from custom job-store readers, writers, and record builders. The Cashu wallet accumulator owns inbound proofs, and caller change tokens follow the existing path.

Every other signature change against `0.42.0` is additive, and needs no code change in a builder or custom store:

- `PaymentRequestContent` gains optional `mandate_skipped` with a reason, and `CreditTerms` gains the optional `mandate_skipped: true` capability flag. Job records, stores, content retention helpers, and credit-menu helpers pick up these fields through their existing message or credit types.
- `CreditFundingReport` and `CreditDepositPayload` gain optional `payerAddress` for settled one-request x402 exact payments and Tempo charges. Ledger, reporting, and DVM configuration types pick up the field through their existing report types.
- `X402Receipt` gains optional `authorizer` for the verified x402 exact payer. Exact-settlement acceptance, server, and option types pick up the field through the receipt. Host, job manager, and credit-route signatures reflect the optional fields in the types they already use.

### Migrations

- New Postgres job tables omit `received_proofs`. Existing columns can stay in place with their original empty-array default. Regular job reads and writes ignore the column, and the content sweep still erases historical values where the column exists.

### ⚠ BREAKING CHANGES

* **server:** JobRecord drops receivedProofs. Custom job stores should remove the property from readers and writers. Existing Postgres job tables retain their legacy proof column and the content sweep still clears it.

### Features

* **server:** report the verified Tempo charge payer on per-call deposits ([#207](https://github.com/dvmkit/sdk/issues/207)) ([31a4965](https://github.com/dvmkit/sdk/commit/31a496506cad43ca9631456ea3614a6012016ef7))
* **server:** report the verified x402 payer on per-call deposits ([#206](https://github.com/dvmkit/sdk/issues/206)) ([464d9e3](https://github.com/dvmkit/sdk/commit/464d9e37000c989b081473c0ff014619474b912c))
* **server:** show callers when a standing mandate will not pay an ask ([9851911](https://github.com/dvmkit/sdk/commit/9851911753776919940566a6185958761dd1c27d))


### Bug Fixes

* **server:** answer a changed-terms deposit resend from its stored attempt ([a98e93d](https://github.com/dvmkit/sdk/commit/a98e93d6d18fb5fc85ea0f947a24b8a8a78ebb3c))
* **server:** fund x402 credit without hosted exact support ([80d7992](https://github.com/dvmkit/sdk/commit/80d799210c985bb8fa8e69dc8a40fb33d2b4fe04))
* **server:** retire duplicate job proof storage ([b064bc4](https://github.com/dvmkit/sdk/commit/b064bc407f00a45e77ba4dd7fe8cd48fec8d5e04))


### Documentation

* disclose the additive signature changes since 0.42.0 ([#210](https://github.com/dvmkit/sdk/issues/210)) ([21a8ada](https://github.com/dvmkit/sdk/commit/21a8adae3f5aa78b0df670814c1a84edf7332e1b))

## [0.42.0](https://github.com/dvmkit/sdk/compare/v0.41.0...v0.42.0) (2026-11-19)

- JSON job message reads accept `limit` for pages of up to 50 messages, with `next_after` and `has_more` for continuation. Omitting `limit` keeps the existing full response, and SSE keeps its streaming contract.
- A root-mounted DVM no longer records request spans for requests under another DVM's mount prefix on the same host. Sibling health and internal requests remain excluded from request spans.
- When a reusable x402 channel deposit is confirmed absent on chain, credit funding returns a retryable `503 settlement_not_on_chain` that asks the caller to resend the same signed request.
- When an x402 channel deposit submission returns an error, credit funding reports an unknown deposit outcome and asks the caller to resend the original signed request.

### Breaking API changes

Against `0.41.0`, no supported use stops working. All signature changes are additive:

- The Hono context variables that `@dvmkit/sdk/server` types as `AppEnv` gain an optional `prefixedDVMRequest` flag, which the host sets on requests under another DVM's mount prefix. `CreditRouteDeps` and `handleCreditRequest` change signature only because they reach `AppEnv` through their Hono context.
- `PostgresJobStore` gains `getMessageReadState(jobId)`, which reads a job's ownership and retention metadata without loading its message history, and `getMessages` accepts an optional `cancellationOnly` flag.


### Features

* **server:** paginate JSON job messages ([ce59a80](https://github.com/dvmkit/sdk/commit/ce59a8071a21b8abbefc006dd91ceaaf80007061))


### Bug Fixes

* **observability:** exclude sibling mounts from root request spans ([576a2b0](https://github.com/dvmkit/sdk/commit/576a2b0a533d25d1dab959982ef2ef1c61b112bb))
* **server:** clarify ambiguous x402 deposit outcomes ([6e78752](https://github.com/dvmkit/sdk/commit/6e78752fec9d4f5d0fb4c8eb48cf98c36444b2f9))
* **server:** make absent x402 deposits retryable ([7c652a4](https://github.com/dvmkit/sdk/commit/7c652a4e13b59ee9f173dcac3338803484093c79))
* **server:** preserve paid pieces on notification resume ([1a498af](https://github.com/dvmkit/sdk/commit/1a498afd84a2904b9eb49844b03e07ecc46374df))
* **server:** recover jobs after signed credit payments ([65c6c02](https://github.com/dvmkit/sdk/commit/65c6c0237bd1483e36436e60d3a2af3702d6b0c2))


### Miscellaneous Chores

* roll API baseline to v0.41.0 ([#200](https://github.com/dvmkit/sdk/issues/200)) ([7e4658d](https://github.com/dvmkit/sdk/commit/7e4658df22852774f6214b758f05627db3245136))

## [0.41.0](https://github.com/dvmkit/sdk/compare/v0.40.0...v0.41.0) (2026-11-17)


A caller paying a metered job from prepaid credit can sign spending limits once at submit (a standing mandate), and the provider then pays each later ask from that credit with no caller message. This keeps metered jobs paid while a caller's agent is not running.

### Breaking API changes

Against `0.40.0`:

- `PaymentContent.credit` is now a union: the signed balance authorization, or an unsigned mandate payment `{ mandate: true, credit_id, draw_id, payment_id, request_seq, amount_micro, currency }`. Code that reads `content.credit.signature` must narrow on `mandate` first.
- `JobRecord` gains optional `mandate` (`StandingMandate`, newly exported from `@dvmkit/sdk/server`) and `stopRequested`. A custom `JobStore` must persist `mandate` insert-only and preserve `stopRequested` across snapshot saves; `DeclineOutcome` gains `"stop_requested"` for `declineJob`.
- `CREDIT_ENVELOPE_KEYS` and `CreditEnvelope` include `mandate`; the credit menu advertises `standing_mandate`.
- The other changed signatures (`createDVMHost`, `JobManager`, the x402 settlement servers and the testing helpers among them) change only through these reachable types.

### Breaking protocol reservation

- `data.mandate` is now reserved protocol metadata on job submission, including when a capability schema declares that key. Builders using `mandate` for application data must rename it. It is always removed from handler input and requires the signed credit envelope, so payment authorization never reaches application code.

### Features

- **server:** standing mandate for credit-paid metered jobs ([#188](https://github.com/dvmkit/sdk/issues/188)) ([b4ef0b7](https://github.com/dvmkit/sdk/commit/b4ef0b7253e80d549b5590582d1ce51973e4548d))
- Accept signed standing credit limits on job submission and persist them immutably with the job. The additive nullable `jobs.mandate` JSONB column is initialized automatically. `/v1/info` advertises `credit.standing_mandate: true` alongside durable balance-payment support; callers must check this field because older providers silently strip unknown data fields. Invalid mandates return HTTP 400 `invalid_mandate`. See `protocol-fixtures/standing-mandate-v1.json` and the protocol notes.
- Pay a mandated job's later asks from the caller's credit without a caller message. After each `payment-request`, the provider writes a `payment` from `requester` whose `content.credit` carries `mandate: true`, `request_seq`, `amount_micro`, `currency`, `credit_id`, `draw_id`, and a deterministic `payment_id`, with the same draw growth, piece, and `credit_balance_payments` record as a signed balance payment. A mandate that expires while waiting for its credit lock or during settlement rolls back all payment writes before commit. An expired mandate, an ask above `max_ask_micro`, a job total above `max_total_micro`, a short balance, a currency mismatch, or an intended draw that belongs to another job leaves the ask open for a signed payment and emits `mandate_payment_skipped` with the reason. The stale-job sweep settles and resumes a mandated job still suspended on its ask after a 10-second grace period, including one whose signed balance payment committed before its worker stopped, without charging twice.
- Mandated credit jobs accept a durable decline between asks, expose the pending stop on job status (`stop_requested` with a `display` line), and decline the next ask without paying it, charging only finished pieces. Existing open-ask declines and jobs without mandates keep their behavior. The built-in memory job store preserves pending stops.

### Fixes

- A job replayed on another worker after a restart now wakes when a signed balance payment for its open ask arrives on that worker. Previously the replayed handler refused the claim for an ask written by an earlier process and stayed suspended although the payment was accepted.

## [0.40.0](https://github.com/dvmkit/sdk/compare/v0.40.0-rc.1...v0.40.0) (2026-11-17)


Promotes `0.40.0-rc.1` unchanged. Its notes below, including the breaking `./internal` changes and the move to x402 2.31, apply to this release.

### Breaking API changes

Against `0.39.0`, the same as `0.40.0-rc.1` (details in its section below):

- `createX402BatchSettlementServer`, `CreateX402BatchSettlementServerOpts`, `CreditRouteDeps` and `handleCreditRequest` change signature through x402 2.31's `Channel` type, which drops `pendingRequest`; `PostgresX402ChannelStorage` implements x402 2.31's `ChannelLockStorage`.
- A builder's own batch-settlement `storage` must implement `ChannelLockStorage` for fleet-wide channel admission.
- `@dvmkit/sdk/internal`: `processX402BatchResponseForWallet` requires `paymentHeader`; `processX402BatchResponse` throws on an unsigned or mismatched channel; `DvmX402ChannelStorage` gains `stageRefundResidual`.

### Miscellaneous Chores

* release 0.40.0 ([#186](https://github.com/dvmkit/sdk/issues/186)) ([7b43c9a](https://github.com/dvmkit/sdk/commit/7b43c9aca0115e07772d6e82d78445d82c4e17f1))

## [0.40.0-rc.1](https://github.com/dvmkit/sdk/compare/v0.39.0...v0.40.0-rc.1) (2026-11-17)


### ⚠ BREAKING CHANGES

* **x402:** ./internal processX402BatchResponseForWallet requires the journalled paymentHeader; see CHANGELOG for the other ./internal changes.

### Bug Fixes

* **x402:** run on x402 2.31 with a shared channel admission lock ([#184](https://github.com/dvmkit/sdk/issues/184)) ([9679760](https://github.com/dvmkit/sdk/commit/96797606d8a4badb13f7bdddb9a8a06aa3b0526a))

### Breaking API changes

- `PostgresX402ChannelStorage` implements x402 2.31's `ChannelLockStorage` (`acquire`, `release` and `isHeld`), and the channels it returns no longer carry `pendingRequest`. `createX402BatchSettlementServer`, `CreateX402BatchSettlementServerOpts`, `CreditRouteDeps` and `handleCreditRequest` change signature through x402 2.31's `Channel` type, which drops `pendingRequest` and gains an optional `network`, and the types that carry it.
- A builder's own `storage` in the batch-settlement configuration must implement x402 2.31's `ChannelLockStorage` for a request on a channel to be admitted fleet-wide. Without `acquire`, `release` and `isHeld`, x402 2.31 admits per process, the server logs `x402_channel_lock_in_process` once at startup (outside dev/test in-memory mode), and charges across machines rely on the store's `updateChannel` being the atomic compare-and-set x402 2.31's storage contract requires. With the previous SDK the reservation lived in that store's channel row. A DVM that gives the SDK a database (`db` or a `PostgresX402ChannelStorage` passed as `channelStorage` or `storage`) is unaffected.
- `processX402BatchResponseForWallet` (unstable `@dvmkit/sdk/internal` caller entry) now requires `paymentHeader`, the journalled `PAYMENT-SIGNATURE` the answer acknowledges: x402 2.31 advances a channel record from the payment's own voucher and deposit, not from the answer alone. Pass the pending funding's journalled header.
- `processX402BatchResponse` (`@dvmkit/sdk/internal`) now throws `x402 batch scheme signed no payment to acknowledge` when `scheme` did not sign a payment through `createX402BatchPayment`, and throws when `channelId` names a channel other than the signed payment's, where it previously dropped the answer's channel state.
- `DvmX402ChannelStorage` (`@dvmkit/sdk/internal`) gains `stageRefundResidual`, and the `SettleResponse` type's `extra` gains an optional `chargedAmount`.

### Migrations

- Initialization creates the `x402_batch_channel_locks` table. The `pending_request` column on `x402_batch_channels` is kept: the SDK no longer writes it but honours a live reservation an older SDK wrote there, treating the channel as held until that reservation clears or expires, and leaves it in place when it updates the row, so a rolling deploy or a rollback to the previous SDK keeps working. An unreadable `pending_request` fails the request closed.
- Reusable-channel payment requirements stay as they were: the server drops the `extra.minDeposit` hint x402 2.31 adds, because a payment must carry every `extra` field the server requires and a caller's journalled payment signed against the previous SDK's 402 has none. The SDK does not enforce a minimum deposit.

### Compatibility requirements

- Node.js 22 or newer, unchanged. `@x402/core`, `@x402/evm` and `@x402/extensions` move to exactly 2.31.0.

### dvmctl and platform prerequisites

- A platform that projects SDK diagnostics must admit the catalogue events `x402_channel_lock_in_process` and `x402_channel_lock_release_failed`; until then they are stored as `diagnostic.unknown`.

### Fix details

- Run on `@x402/core`, `@x402/evm` and `@x402/extensions` 2.31.0, pinned exactly. The production dependency graph no longer carries an advisory-affected Zod.
- Reusable-channel (`batch-settlement`) payments use x402 2.31's per-channel admission lock. On a Postgres-backed DVM the lock is a row in the new `x402_batch_channel_locks` table, so every machine sharing the database sees it, and a request on a channel another request holds is refused with `invalid_batch_settlement_evm_channel_busy`, as before. A lock lasts the payment requirements' `maxTimeoutSeconds` (60 seconds); a machine that stops while holding one blocks that channel for at most that long. A request keeps its own lock past that time until another request takes it over. When the lock store itself fails, x402 2.31 continues without a lock and its charge compare-and-set still admits one charge per voucher; the request's ledger work commits normally. A lock that cannot be released logs `x402_channel_lock_release_failed` and expires on its own.
- `/v1/credit` reusable-channel answers carry `extra.chargedAmount` in `PAYMENT-RESPONSE` beside the kept `extra.channelState`, including a deposit the DVM recovers from chain evidence after a crash, which also carries the charged total as `extra.channelState.chargedCumulativeAmount`. An x402 2.31 client advances its channel record by that amount and cannot advance it without one. The SDK's paying client takes the charge from the voucher it signed when an older DVM sends only the cumulative and that cumulative is exactly the one the voucher signed.
- A fleet that has lost a channel's row and meets a voucher during the payer's withdrawal now refuses it as `invalid_batch_settlement_evm_cumulative_amount_mismatch` and stores nothing: x402 2.31 checks a rowless voucher against the on-chain claimed total. Charges recorded only on the lost row and never claimed are no longer recoverable through that voucher.
- A cooperative refund that leaves money in the channel keeps the paying client's channel record with the DVM's reported remaining balance, as before; x402 2.31 would otherwise delete it.


## [0.39.0](https://github.com/dvmkit/sdk/compare/v0.38.0...v0.39.0) (2026-11-16)


### Bug Fixes

* **deps:** update Hono dependencies to patched versions ([82c877c](https://github.com/dvmkit/sdk/commit/82c877c281efee43e673c0b8072046cdb7ef7b9c))
* **pricing:** preserve fractional digits in USD formatting ([36d96bc](https://github.com/dvmkit/sdk/commit/36d96bc698f289a9b9f791e7a3f90ab6892b49f0))
* **receipts:** omit piece breakdowns that conflict with recorded draws ([c18f6e3](https://github.com/dvmkit/sdk/commit/c18f6e341ac5f9448a1bfadf3e81dc04f89734ae))
* **release:** enforce API baseline and changelog rollover ([dcd95c8](https://github.com/dvmkit/sdk/commit/dcd95c822a3adb3972a4a13169dcbec66760ef51))
* **server:** report unsigned credit payments without a caller ([33294f5](https://github.com/dvmkit/sdk/commit/33294f57da6374ea69e129631708195afcab0020))
* **types:** ship PostgreSQL pool types to consumers ([cd58bc7](https://github.com/dvmkit/sdk/commit/cd58bc729028a751a8b4e9aeb3e3b3182bc47707))
* **x402:** explain oversized result retrieval ([c9b99e2](https://github.com/dvmkit/sdk/commit/c9b99e227968d135be093bf86fd13fe4bf507c1b))


### Miscellaneous Chores

* release 0.39.0 ([61324a8](https://github.com/dvmkit/sdk/commit/61324a811835e193e79bcc83999e6398f6d1760d))

### Breaking API changes

- `CreditSnapshot.callerPubkey`, credit funding inputs, funding callbacks, and expiry-release owners now allow `null`. Custom credit ledgers must accept null ownership and compare owners without treating null as a wildcard. Signed-only credit access and reclaim still require an authenticated owner. Caller-bound funding receipts are withheld for unsigned funding; terminal job receipts continue to carry `requester_pubkey: null`, with no receipt schema version change.
- Oversized x402 route results now return `payload_in: "messages_endpoint"` with a `messages_url`; clients must handle this value when `messages` is absent. Additive export: `INLINE_RESULT_MESSAGES_MAX_BYTES`.

### Migrations

- Initialization drops the caller non-null constraints on credits and expiry releases and clears historical `anonymous` and `dev-anonymous` owners in credits, funding records, and expiry releases. Balances, draws, and stored signed receipts are preserved. Stop monetary writers and retry workers sharing the database before upgrading all of them; older versions cannot safely read or write nullable ownership. Assess state compatibility before rolling back.
- Delivery clears sentinel callers in older queued reports, and unfinished x402 exact-payment intents accept ownerless retries without a second settlement. Existing stale rows remain stale and require accounting review; this upgrade does not redeliver reports already rejected by the platform.
- No configuration migration.

### Compatibility requirements

- Node.js 22 or newer, unchanged. `hono` moves to 4.13.18 and `@hono/node-server` to 2.1.8; the server now answers `400 Bad Request` to a request path containing a raw backslash, and cancels a response body when the client has already disconnected. PostgreSQL types ship with the SDK, so `@types/pg` is no longer needed for pool parameters.

### dvmctl and platform prerequisites

- Before upgrading the SDK, deploy dvmctl/platform report routes that accept a missing or null caller on credit deposits and expiry releases, including expiry reversals. No placeholder mapping is required on those routes after upgrading.

### Fix details

- Unsigned per-call payments, including development-mode calls, store and report a null caller instead of a placeholder public key. Credit rows, funding, draws, and expiry accounting remain intact. Rejected platform reports now emit `platform_report_rejected` with the report kind and HTTP status after becoming stale; retry rules are unchanged.

- `formatUsd` preserves fractional digits instead of rounding displayed prices, with at least two decimal places (`0.015` → `"$0.015"`, `0.1` → `"$0.10"`).

- Ship PostgreSQL types with the SDK so server pool parameters retain type checking without a separate `@types/pg` install, including when library checks are skipped.

- Oversized x402 route results now return `payload_in: "messages_endpoint"`, a mount-aware `messages_url`, and instructions to fetch with the returned `job_token`, instead of claiming absent inline messages. These retrievable completed results remain charged; fetching does not require another payment. Builders can import `INLINE_RESULT_MESSAGES_MAX_BYTES` from `@dvmkit/sdk` to budget the complete serialized messages array; the 1 MiB limit is unchanged. Clients must handle the new `payload_in` value when `messages` is absent. No database or configuration migration is required.

- Credit receipts keep the recorded draw's totals when another finalizer resolved it differently. If the job's piece totals disagree with the draw's hold or charge, `settlement.pieces` is empty rather than signing a contradictory breakdown. Receipt schema version 1, existing signatures, and write-once persistence are unchanged; no migration is required.

## [0.38.0](https://github.com/dvmkit/sdk/compare/v0.37.0...v0.38.0) (2026-11-14)


### Breaking API changes

- On servers advertising hosted card Checkout, unpaid Stripe top-ups from identified `dvm` clients older than `0.19.0` return `426 client_upgrade_required` with upgrade instructions instead of a Stripe Link challenge. Completed funding still replays, credential-bearing requests remain accepted, and callers with absent or invalid client headers keep the existing discovery response. See `protocol-fixtures/credit-fund-stripe-upgrade-v1.json`.
- `clientUpgradeRequired` accepts an optional fourth argument `{ display, hint }` for endpoint-specific upgrade instructions. Existing calls retain their default response text; this is an additive signature change. No public exports are added or removed.

### Migrations

- No database or configuration migration from `0.37.0`. Agents using `dvm` older than `0.19.0` must upgrade with `npm i -g @dvmkit/dvm-cli@latest` before retrying an unpaid card top-up on a Checkout-enabled server. The new client returns a payment link the human opens; no Stripe Link account is needed.

### Compatibility requirements

- Node.js 22 or newer, unchanged. No dependency floor changes from `0.37.0`. Servers without hosted Checkout and callers without a valid `dvm/<semver>` header retain their existing card-funding discovery behavior.

### dvmctl and platform prerequisites

- None added by this release. Existing hosted Checkout prerequisites from `0.36.0` still apply. Deploy this SDK in the DVM for the upgrade notice to reach callers.


### ⚠ BREAKING CHANGES

* **server:** guide older card clients to hosted checkout

### Bug Fixes

- Fix an SSRF bypass in `assertSafeUrl` and `createPinnedFetch`: NAT64, IPv4-mapped, IPv4-compatible, 6to4, and Teredo addresses now apply the IPv4 denylist and additional IPv4 policy to embedded addresses. Public IPv4 destinations in the well-known NAT64 prefix remain allowed; the local-use `64:ff9b:1::/48` prefix is refused because its translation layout depends on site configuration.

* **server:** block unsafe IPv4 destinations embedded in IPv6 ([e63a5b0](https://github.com/dvmkit/sdk/commit/e63a5b07527a49e6038b1f28312171b3f38b4de3))
* **server:** guide older card clients to hosted checkout ([ffe6816](https://github.com/dvmkit/sdk/commit/ffe681621e79993a720c5e4740723ec429bc0a13))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.37.0 ([#168](https://github.com/dvmkit/sdk/issues/168)) ([aeeae44](https://github.com/dvmkit/sdk/commit/aeeae440bb18924b60abf040012ac5c77c4ea9c3))

## [0.37.0](https://github.com/dvmkit/sdk/compare/v0.36.0...v0.37.0) (2026-11-13)


### ⚠ BREAKING CHANGES

* **server:** the hostingControl option, the DVMKIT_HOSTING_CONTROL_SECRET
* **server:** x402 claim reservations record the presented claim

### Bug Fixes

* **server:** initialize settlement-report history without hosting control ([475389e](https://github.com/dvmkit/sdk/commit/475389e0559fe13b7715bb84e1f52b68c9a322ea))


### Code Refactoring

* **server:** remove the hosting-control layer ([950571d](https://github.com/dvmkit/sdk/commit/950571dae4bffff0bca33337c4a1e7f177f39f8f))

### Breaking API changes

- Settlement-report history no longer requires hosting control. Any host or server boot with a PostgreSQL pool and a DVM ID now creates the history, obligation and reporting-identity tables before its financial stores. A server that delivers platform reports now reserves x402 batch and Tempo session reports before each effect without control, accepts a Tempo close only from the authenticated credit drain, and requires the original reservation for payout reports while history is complete. A session or batch rail that cannot reserve reports keeps its earlier reporting and marks history incomplete; without control, so does an x402 batch rail on a database whose history is already incomplete.
- Report ownership moves from the hosting-control row to the additive `sdk_hosted_settlement_report_identity` table, keyed by DVM and scope. An upgraded scope inherits its existing instance, and a boot without hosting control keeps the single scope that already owns the DVM's obligations; boot fails rather than guess when those obligations sit under several scopes or one scope names several instances. Existing databases keep an incomplete or missing history marker.
- `scope` is now optional in `retryHostedTempoCloseReport` and `writeOffHostedTempoCloseReport`, and the experimental server signatures that carry the report-obligation recorder change with it. See `docs/HOSTING.md`.
- A Tempo session close broadcast before the upgrade has no reservation, so recovery reports its payout once through the close intent, as a self-hosted close does. An x402 claim reservation now records the amount the claim presents, which trails the channel's stored charge until the deposit is spent, so a partly spent credit can be claimed under reservation.
- Remove the hosting-control layer. `@dvmkit/sdk/server` no longer exports `signHostingControl`, `signHostingClosure`, `HostingControlConfig`, `HostingControlCommand`, `HostingControlStatus`, `HostingClosureCommand` or `HostingClosureEvidence`. The `hostingControl` option of `createDVMHost` and `createDVMServer`, the `DVMKIT_HOSTING_CONTROL_SECRET` and `DVMKIT_HOSTING_CONTROL_SCOPE` variables (now ignored, with no boot error for a partial pair), the `/_hosting/control`, `/_hosting/status`, `/_hosting/closure` and `/_hosting/closure-certificate` routes, and the drain, lease, admission and closure-certificate behavior are gone. A caller that presented a payment artifact during drain is no longer recovered by artifact hash; ordinary request-id, replay and draw recovery are unchanged. Platform clients that managed hosting through those routes must stop calling them.
- Remove the cleanup fence from the credit ledger, Postgres job store, x402 channel and exact-settlement stores and the Tempo session and charge stores. The public `CreditLedgerLike` draw, grow, fund and funding-record arguments lose their `hosting*` fields, `useHostingCleanupFence` and the Tempo charge store's `reserveHostedCharge` and `completeHostedCharge` are removed, and a Tempo charge is no longer reserved before broadcast; mppx's own replay marker still guards it. A Postgres job store can delete a job and drop failed payment messages at terminal like any other. Payment-replay, request-idempotency, job-ownership, draw-recovery, refund and settlement-report checks are unchanged.
- Report reservations are engaged only for a server that delivers platform reports (a platform URL and token, without a custom `onJobCompleted`), and an x402 batch rail on a database whose history is already incomplete never reserves. Initialization no longer creates or reads `sdk_hosting_control`, `sdk_hosting_admissions`, `sdk_hosting_nonces` or `sdk_hosted_tempo_charge_intents`, nor the `credit_invoices` admission and database-time columns; existing databases keep them unused, and nothing is dropped. An upgraded scope inherits its reporting instance from its obligations alone. Before upgrading, confirm that no database reported under `default` and later ran hosting control under another scope: boot fails rather than choose between those scopes. See `docs/HOSTING.md`.

## [0.36.0](https://github.com/dvmkit/sdk/compare/v0.35.2...v0.36.0) (2026-11-12)


### Features

* **server:** fund card credit through a hosted Checkout page ([#164](https://github.com/dvmkit/sdk/issues/164)) ([44516ea](https://github.com/dvmkit/sdk/commit/44516ea43637ba086781d2a2631bbdae2024edc9))

- Add opt-in hosted Stripe Checkout for prepaid card credit. Set `DVMKIT_STRIPE_CHECKOUT_SUCCESS_URL` to an HTTPS success page and grant the restricted key Checkout Sessions: Write. The menu advertises `credit.stripe.checkout: true`; signed `fund { method: "stripe", via: "checkout", fund_id, amount_micro }` requests return a hosted URL with HTTP 202 and poll into normal funded credit. The token path is unchanged. See `protocol-fixtures/credit-fund-stripe-checkout-v1.json`.
- Initialize additive `stripe_checkout_sessions` and `stripe_checkout_store_identity` tables. Booking and the existing card accounting share one transaction; recovery refunds paid, unbooked sessions after 24 hours. Terminal `checkout_expired` prevents late booking once refund recovery has claimed a session. Upgrade every process sharing the Checkout store before enabling the new URL; keep Checkout-aware recovery running until all recorded sessions resolve before rolling back.
- Scope Checkout metadata and idempotency to the server's DVM identity and a durable random store namespace. Remove session adoption; an unshown create expires after 30 minutes without account-wide search or refund. Reject fund ids over 200 characters and return terminal causes for Stripe permission/request failures. Checkout uses the account's API version.
- Run Stripe outside database connections, reserving create/refund work with short leases and booking with a nonwaiting compare-and-set transaction. Busy polls return retryable errors. Recovery backs off per row and orders work by its next attempt time. Hosting closure now blocks unresolved Checkout sessions and releases terminal unbooked admissions.


### Breaking API changes

- Server declaration fingerprints add optional Checkout configuration, `fund.via`, and `credit.stripe.checkout`, plus the Postgres Checkout store factory and its transaction contract. Existing token-only rail implementations remain compatible. Custom Checkout stores must serialize session transitions and supply the same transaction used for booking, payment markers, and deposit outbox writes; the provided Postgres store implements this contract. Checkout stores now also require a durable namespace, lease/scheduling fields, and nonwaiting locks. Resolve sessions created by earlier experimental Checkout implementations before upgrading; their unscoped metadata cannot be safely adopted or booked. Upgrade all processes sharing the store together.


### Bug Fixes

* **server:** preserve accounting for partial x402 claims ([18311c2](https://github.com/dvmkit/sdk/commit/18311c25c83581cfc471bf96c160ddb7a702d1c9))
* skip excluded payment rail initialization ([1d1c12d](https://github.com/dvmkit/sdk/commit/1d1c12d3b0353e6c4a988bea5ab0d6eb40b6aa48))

- Retry internal Checkout bookkeeping on brief row contention without queueing client booking polls. A session-id save failure also releases its create lease when possible. Abandoned Checkout recovery uses dispute status: won refunds, lost retires the unbooked obligation with a durable reason and releases hosting closure, and open disputes back off. Session read 403/404 failures emit distinct catalogued operator diagnostics with the session id; unresolved obligations remain intact.


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.35.2 ([#159](https://github.com/dvmkit/sdk/issues/159)) ([9db3983](https://github.com/dvmkit/sdk/commit/9db3983183faa86303514491faa19d91ab89a1bb))

## [0.35.2](https://github.com/dvmkit/sdk/compare/v0.35.1...v0.35.2) (2026-11-11)


### Bug Fixes

* **server:** claim earned x402 vouchers during shutdown ([9b58776](https://github.com/dvmkit/sdk/commit/9b5877624ac787d99110de02bb48ef3f90c90275))

* Reusable x402 channels make one final earned-draw-capped claim during shutdown, without transferring the claimed funds. `DVMKIT_X402_SHUTDOWN_CLAIM_MS` bounds the attempt (default 3000 ms); an incomplete claim emits `x402_shutdown_claim_incomplete` and shutdown continues. A timeout does not establish whether an already submitted transaction landed.

## [0.35.1](https://github.com/dvmkit/sdk/compare/v0.35.0...v0.35.1) (2026-11-11)


### Behavior changes

- A server whose environment has no `DVMKIT_X402_PAY_TO` now starts without an x402 rail even when `DVMKIT_X402_BATCH_SETTLEMENT=true` and the rest of the batch-settlement settings are present; it used to refuse to start with `DVMKIT_X402_BATCH_SETTLEMENT requires DVMKIT_X402_PAY_TO.` A hosted platform turns x402 off by removing only the payout address, so the stored settings, private keys included, no longer stop the DVM. The server logs one `x402_env_ignored` warning naming the x402 variables it ignored, never their values, and behaves as any server without a rail: x402 capabilities answer 503 `x402_not_offered` after the `x402_rail_missing` warning, and `/v1/job` serves as usual. A present but malformed `DVMKIT_X402_PAY_TO` still refuses to start, as does a contradictory bundle such as `DVMKIT_X402_SELF_RELAY_KEY` without `DVMKIT_X402_BATCH_SETTLEMENT=true`.

### Bug Fixes

* **server:** start without x402 when the payout address is missing ([#153](https://github.com/dvmkit/sdk/issues/153)) ([b81d46d](https://github.com/dvmkit/sdk/commit/b81d46dbd426fb0d2a49f76c0e45f1066f2be364))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.35.0 ([#155](https://github.com/dvmkit/sdk/issues/155)) ([5d043ed](https://github.com/dvmkit/sdk/commit/5d043edeaf7b83523f411abbe54161c1e41be4e5))

## [0.35.0](https://github.com/dvmkit/sdk/compare/v0.34.0...v0.35.0) (2026-11-11)

### Breaking API changes

- `StreamableJobStore.getMessages` accepts an optional `limit` for pages in ascending sequence order after deduplication. This is additive: callers that omit it retain full-history reads, and existing custom stores remain compatible. Custom stores can honor the limit to stop durable reads early when an inline result exceeds the message byte cap.

### Behavior changes

- A server whose capabilities are offered on the x402 channel but which has no x402 rail (no `x402` option, and none from `createDVMHost`'s options, `DVMKIT_X402_PAY_TO` or the mounted DVM's `DVMConfig.x402`) now starts instead of refusing to. It logs one `x402_rail_missing` warning naming the affected capabilities, answers each `POST /v1/x402/<name>` with 503 `x402_not_offered` (`retryable: false`) and a hint that x402 is not configured for this DVM, never a 402, leaves those capabilities out of `/v1/info`'s `x402_capabilities`, and drops `x402` from the payment methods `/v1/info` and `/v1/quote` advertise even when `paymentMethods` lists it. Its `/v1/job` capabilities and other payment rails serve as usual, in production and `devMode` alike. The other x402 boot refusals still stop the server with or without a rail: a `paymentMethods` list that leaves out `"x402"`, a missing or invalid `DVMKIT_PUBLIC_URL` outside `devMode`, a pricing currency other than USD, and a deadline over `DVMKIT_X402_RESPONSE_LIMIT_MS` (counted with the default facilitator timeout when there is no rail). A descriptor's `DVMConfig.x402` that a direct `createDVMServer` call was not given still refuses to start, and the challenge-size check still runs once a rail is configured.


### Features

* **server:** start without x402 routes when no x402 rail is configured ([#151](https://github.com/dvmkit/sdk/issues/151)) ([f253be4](https://github.com/dvmkit/sdk/commit/f253be47f9e0da2dd3cf694832e587b40032f836))


### Bug Fixes

* **server:** bound inline result message reads ([2cc9acb](https://github.com/dvmkit/sdk/commit/2cc9acb43eb4d8eedfbf779689de4cb92684d4b8))


### Documentation

* **sdk:** describe the x402 deadline and env-configured rail accurately ([#150](https://github.com/dvmkit/sdk/issues/150)) ([ea97096](https://github.com/dvmkit/sdk/commit/ea9709683b0601b80e3c8edbf866138c8f443f4f))
* **server:** narrow the claim about a rail configured later ([#152](https://github.com/dvmkit/sdk/issues/152)) ([21bed78](https://github.com/dvmkit/sdk/commit/21bed7880f4e6f53911308f8435492b0c8f1223a))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.34.0 ([#147](https://github.com/dvmkit/sdk/issues/147)) ([58fe913](https://github.com/dvmkit/sdk/commit/58fe91365c127f74c2720063cd570e43b1da628c))

## [0.34.0](https://github.com/dvmkit/sdk/compare/v0.33.0...v0.34.0) (2026-11-10)


### ⚠ BREAKING CHANGES

* **server:** answer 422 on the x402 route when a handler marks a failure as the caller's ([#146](https://github.com/dvmkit/sdk/issues/146))

### Features

* **observability:** export the diagnostic catalogue and keep span routes, events, and codes it should admit ([#143](https://github.com/dvmkit/sdk/issues/143)) ([ebeba7f](https://github.com/dvmkit/sdk/commit/ebeba7fdd5f62a4fa1c7d04c7fbb6506eb21df8e))
* **server:** answer 422 on the x402 route when a handler marks a failure as the caller's ([#146](https://github.com/dvmkit/sdk/issues/146)) ([5d76564](https://github.com/dvmkit/sdk/commit/5d765647e27180ad481672a05bb919cf4cd4da99))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.33.0 ([#144](https://github.com/dvmkit/sdk/issues/144)) ([ac7110a](https://github.com/dvmkit/sdk/commit/ac7110a12bd378e58d991c27032285dcf13e79fd))

### Breaking change details

- `SDKJobContext.fail`'s options gain one optional field, `callerFault`, and `CancelContent` gains the optional `caller_fault: true`. Both are additive; no migration is needed, and a handler that does not pass `callerFault` behaves as before.

### Release notes

- `@dvmkit/sdk/internal` now exports `DIAGNOSTIC_CATALOGUE`, the deep-frozen diagnostic catalogue span projection reads, with its type `DiagnosticCatalogue`. It is the list-valued part of what projection admits (route templates, events, error codes and the other lists), so a platform can read those lists instead of keeping its own copy; code-defined rules, such as service names, event-scoped fields and pattern-checked fields, are not included. `DIAGNOSTIC_CATALOGUE_VERSION` still changes only with the catalogue's format; compare the lists to detect an addition.

- The diagnostic catalogue now admits the audit event `admin.withdrawal_finalize` and the error code `screenshot_unavailable`. Before, span projection stored the event under `diagnostic.unknown` and the error code as `unknown_error`.

- A `dvm.request` span from a DVM served under a host mount prefix now records `http.route` relative to the mount, so `/feed/v1/job/<id>` is stored as `/v1/job/:id` and a request for the mount itself as `/`. Before, the span carried the full path, which matched no route template, so every route of a mounted DVM was stored without one. A mounted DVM also now skips the span for `/health`, `/healthz` and internal `/_` paths under its mount, as a DVM served at the root does; before, those requests each produced a `dvm.request` span. A DVM served at the root records the same spans as before.

- A `dvm.request` span for the x402 route, `POST /v1/x402/<capability>`, now keeps its `http.route` as the template `/v1/x402/:capability` when the span is stored. Before, the diagnostic catalogue had no template for the route, so the projection dropped the attribute and stored x402 requests could not be counted by route.

- A handler can now mark a failure as the caller's with `ctx.fail(reason, { callerFault: true })`, for a request the service could not serve because of what it asked for, such as a URL the fetcher refuses or a page that does not exist. On the x402 route, `POST /v1/x402/<capability>`, such a failure answers 422 instead of 500, with the same body (`status: "failed"`, `reason`, `display`, `hint`, `charge_outcome: "not_charged"`) and no `PAYMENT-RESPONSE`, so the caller sees a 4xx instead of a 5xx. 422 rather than 400, because the x402 v2 HTTP transport reserves 400 for an invalid or malformed payment payload. The mark is stored on the job's final `cancel` message as `caller_fault: true`, so the route reads it from the job record on any machine and a `/v1/job` reader sees it in the messages. Without the mark nothing changes: a failed handler still answers 500, a runtime-bound failure 503, and `/v1/job` responses keep their status. The option moves no money on any rail. `{ refund: true }` was documented as a caller-fault annotation, but the server never read it; the documentation now says it has no effect on the job and is not recorded on it. The test context still exposes it as `refundRequested`. See `docs/PROTOCOL-NOTES.md#the-x402-channel-route` and the `callerFault` row of `protocol-fixtures/x402-route-v1.json`.

## [0.33.0](https://github.com/dvmkit/sdk/compare/v0.32.0...v0.33.0) (2026-11-10)


### ⚠ BREAKING CHANGES

* **server:** offer a refund_delay on the NUT-24 payment request ([#140](https://github.com/dvmkit/sdk/issues/140))

### Features

* **server:** offer a refund_delay on the NUT-24 payment request ([#140](https://github.com/dvmkit/sdk/issues/140)) ([cd9abe2](https://github.com/dvmkit/sdk/commit/cd9abe20869a8b7827eb4ce6c7b424cc900db9d7))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.32.0 ([#141](https://github.com/dvmkit/sdk/issues/141)) ([32ce136](https://github.com/dvmkit/sdk/commit/32ce136a1b5097e5449c92b0b901b35a475fa9f9))

### Breaking change details

- `CashuConfig` and `ResolvedCashuConfig` gain one optional field, `advertiseRefundDelay`, off by default. The type changes are additive; no migration is needed.

- For every DVM, with or without the option: a Cashu proof secret longer than 1024 characters is now refused as `lock_not_exclusive`, where it was `not_p2pk_locked`, and the `lock_not_exclusive` hint now names `refund_delay` among the allowed tags and the 1024-character limit. A client that matches on either should expect the new values.

### Release notes

- A NUT-24 payment request can now invite the wallet to add a refund path. With `cashu.advertiseRefundDelay: true`, the `X-Cashu` request on an unpaid 402 carries `["refund_delay", "<seconds>"]` in `nut10.t`, where `<seconds>` is the lock floor the DVM enforces on the paid retry plus 600 seconds for the round trip. A wallet that honours the tag can lock with a `locktime` that far ahead and a `refund` key of its own, so a payment the DVM never redeems returns to the payer. The option is off by default, and with it off the request is byte-for-byte unchanged. Independently of the option, a proof whose secret carries a copied `refund_delay` tag is now accepted and judged as if the tag were absent; any other tag outside NUT-11's list is still refused, as is a repeated tag. A proof secret longer than 1024 characters, the default limit a Nutshell mint redeems, is now refused as `lock_not_exclusive` with a message naming its length; before, the cashu-ts parser refused it as `not_p2pk_locked`. The `lock_not_exclusive` hint now names `refund_delay` among the allowed tags and the 1024-character limit. See `docs/PROTOCOL-NOTES.md#nut-24-payment-requests`.

## [0.32.0](https://github.com/dvmkit/sdk/compare/v0.31.1...v0.32.0) (2026-11-10)


### Features

* **server:** keep idle job-message LISTEN connections active with a heartbeat ([d64dd14](https://github.com/dvmkit/sdk/commit/d64dd141829006381d8984125eeb3647acffdc1d))


### Bug Fixes

* **server:** catch up job subscriptions after reconnect ([6d643a5](https://github.com/dvmkit/sdk/commit/6d643a5761424a9f0e352ed8c6a0f1fcc1cdcbe9))
* **server:** preserve mount paths in schema hints ([4124399](https://github.com/dvmkit/sdk/commit/4124399bafb2d2a779aa92efb024cb86d6311a07))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.31.1 ([#138](https://github.com/dvmkit/sdk/issues/138)) ([5e8d11a](https://github.com/dvmkit/sdk/commit/5e8d11a992d3bfe890a42657dc54fa9937656935))

### Release notes

- The Postgres job-message LISTEN connection now sends `SELECT 1` on itself every five minutes while idle, so a database proxy that closes connections after 30 minutes without queries no longer recycles it on a routine schedule. A failed heartbeat reconnects and catches up like any other lost connection; the heartbeat does not replace that catch-up, which still covers failovers, deploys and network interruptions. `ListenChannel` gains an opt-in `heartbeat` option (`true` for five minutes, or `{ intervalMs }`); callers that do not set it behave as before.

- Postgres job-message subscribers catch up after the LISTEN connection reconnects, and notification subscribers wake to recheck payments and cancellation. Reconnects log their downtime; connection-loss, failed-connect and pool-error diagnostics retain approved Postgres and socket error codes without logging error text or credentials.

## [0.31.1](https://github.com/dvmkit/sdk/compare/v0.31.0...v0.31.1) (2026-11-09)


### Bug Fixes

* **server:** allow host-supplied x402 rails for capability channels ([#133](https://github.com/dvmkit/sdk/issues/133)) ([165fb6b](https://github.com/dvmkit/sdk/commit/165fb6b45ddeb5c003f51be5c08e0244dc78b76d))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.31.0 ([#135](https://github.com/dvmkit/sdk/issues/135)) ([af5e69d](https://github.com/dvmkit/sdk/commit/af5e69d837f734933651d25c07a35de16b8d0f02))

### Release notes

- Builders can offer capabilities on the x402 channel without setting `DVMConfig.x402` when the host supplies the rail through its `x402` option or `DVMKIT_X402_PAY_TO` and related environment variables. The server still refuses to start without an x402 rail and checks the challenge size with its resolved configuration at boot.

## [0.31.0](https://github.com/dvmkit/sdk/compare/v0.30.0...v0.31.0) (2026-11-09)


### ⚠ BREAKING CHANGES

* **server:** LightningReceive gains ensureFresh(), and the railHealth option of LightningReceiveConfig gains an optional ensureFresh(). Both are additive; declarations that reference these types change signature with them.

### Bug Fixes

* **server:** keep Lightning in the credit funding menu after the DVM has been idle ([#130](https://github.com/dvmkit/sdk/issues/130)) ([56100d3](https://github.com/dvmkit/sdk/commit/56100d3bedbbd8775e54e542263d2c684f31bebc))

### Breaking change details

- `LightningReceive` (experimental, `@dvmkit/sdk/server`) gains `ensureFresh()`, which a custom host that builds its own funding menu can await before reading `available()`. The `railHealth` object accepted by `LightningReceiveConfig` gains an optional `ensureFresh()`, returning a promise to wait on or `undefined` when there is nothing to wait for; existing implementations without it keep working and are never waited on. Both are additive.

### Release notes

- Lightning no longer drops out of `credit.funding` on the first request after a DVM has been idle. Building a funding menu (`/v1/info`, `/v1/quote`, a 402's credit block and `/v1/credit`) now waits up to 2 seconds, shared by concurrent requests, for a refresh of Lightning health that would otherwise withhold the rail on old evidence: a platform rail-health observation past its staleness ceiling, a platform `routable: false` older than its 5-minute pull interval, or an unreachable receive wallet whose last probe is past its 60-second cache. A refresh that takes longer leaves the menu answering from the cached state, as before, and lands for the next request. A healthy receive wallet now stays listed through one failed background `get_info` probe, which logs `lightning_receive_probe_failed`; the next request sends a confirming probe, and a second consecutive transport failure marks the wallet unreachable. A transport failure while issuing or checking an invoice still marks it unreachable at once, and permission refusals are unchanged. A stale but healthy observation is still answered without waiting and revalidated in the background. Each platform rail-health pull attempt is now abandoned after 2 seconds, so a hung pull no longer stops later refreshes.

## [0.30.0](https://github.com/dvmkit/sdk/compare/v0.29.0...v0.30.0) (2026-11-09)


### ⚠ BREAKING CHANGES

* declare capability channels and x402 Bazaar listings
* **server:** a `name` or `channels` key on a capability entry, previously ignored, now takes effect, so it either changes the capability's published name or fails configuration with a message naming the field.
* **x402:** bound every caller-facing settle response and cap the x402 deadline at the gateway's limit
* **server:** processX402BatchResponseForWallet requires channelId, and processX402BatchResponse drops the answer's channel state when no channel was passed or recorded by createX402BatchPayment.

### Features

* declare capability channels and x402 Bazaar listings ([d62d1ee](https://github.com/dvmkit/sdk/commit/d62d1ee845db90dee0c1ceda52d7c0a53b0d7d7b))
* **server:** answer a paid x402 request at POST /v1/x402/&lt;capability&gt; in one response ([d62d1ee](https://github.com/dvmkit/sdk/commit/d62d1ee845db90dee0c1ceda52d7c0a53b0d7d7b))
* **server:** list x402 capabilities in discovery catalogs and own every facilitator payload ([d62d1ee](https://github.com/dvmkit/sdk/commit/d62d1ee845db90dee0c1ceda52d7c0a53b0d7d7b))


### Bug Fixes

* **server:** refuse interactive asks on deferred x402 jobs and reserve x402d credit ids ([d62d1ee](https://github.com/dvmkit/sdk/commit/d62d1ee845db90dee0c1ceda52d7c0a53b0d7d7b))
* **x402:** bound every caller-facing settle response and cap the x402 deadline at the gateway's limit ([d62d1ee](https://github.com/dvmkit/sdk/commit/d62d1ee845db90dee0c1ceda52d7c0a53b0d7d7b))


### Miscellaneous Chores

* **api:** record the job type's handler deadline in the declaration surface ([d62d1ee](https://github.com/dvmkit/sdk/commit/d62d1ee845db90dee0c1ceda52d7c0a53b0d7d7b))

### Breaking change details

- `processX402BatchResponseForWallet` (unstable `@dvmkit/sdk/internal` caller entry) now requires `channelId`, the pending funding's channel, and persists the answer's channel state only for that channel. `processX402BatchResponse` and the cooperative refund likewise drop a channel state they cannot bind to a known channel, and drop one whose amounts are not uint256 values, instead of storing it unchecked. Pass `channelId` from the journalled pending funding.

- A `name` or `channels` key on a capability entry now takes effect. JavaScript builders who left either key on an entry, where it was previously ignored, either change the capability's published name or fail configuration with a message naming the field.

### Release notes

- Every `PAYMENT-RESPONSE` and `X-PAYMENT-RESPONSE` the server sends now carries only `success`, `transaction`, `network`, `payer` and an `errorReason` of at most 128 characters from the facilitator's settle answer, as the x402 route's already did: upfront exact payment on `/v1/job`, a payment recovered from a stored settlement, prepaid-credit funding and the reusable-channel drain on `/v1/credit` previously sent the facilitator's whole answer, so its `errorMessage`, `extensions` or padding reached the caller and could push the header past what a proxy accepts. A reusable-channel answer on `/v1/credit` keeps `extra.channelState`, reduced to `channelId`, `balance`, `totalClaimed` and `chargedCumulativeAmount`, which the payer's client reads; one that names a channel other than the payment's voucher, carries an amount above the uint256 maximum, or is otherwise malformed is dropped and logged as `x402_settle_channel_state_dropped`, because the client keys its channel records by that id and would otherwise rewrite another channel's balance. `encodeSettleResponseHeader` applies the same projection; pass the voucher's `channelId` to keep the channel state. On the paying side, `processX402BatchResponse` and the cooperative refund persist an answer's channel state only for the channel the payment was for: the one `createX402BatchPayment` signed, or the `channelId` passed to `processX402BatchResponse` or (now required) `processX402BatchResponseForWallet`; with no known channel the answer's channel state is dropped. See `docs/PROTOCOL-NOTES.md#the-x402-channel-route`.

- New server variable `DVMKIT_X402_RESPONSE_LIMIT_MS`: the longest the gateway in front of the server waits for response headers, less any margin. When it is set, the server refuses to start if any x402 capability's `maxRuntimeSeconds` × 1000 plus its facilitator timeout exceeds it, because the gateway would answer 504 while the job could still finish and settle, leaving the caller charged without the result; `devMode` logs `x402_route_response_limit_exceeded` instead. A value that is not a positive whole number refuses to start. Unset, nothing changes. See [the x402 route](docs/OPERATING.md).

- An x402 listing's schema may not use `$ref` or `$id` as a property name, a dependency name, or a key inside `const` or `enum` data; the catalog's validator reads any such key as an external reference, so the server keeps refusing to start with such a listing. This is now documented.

- A capability offered on the x402 channel with a `listing` now declares it on its route's v2 `PAYMENT-REQUIRED`: a `resource` with the listing's description, `mimeType`, `serviceName`, `tags` and `iconUrl`, and an `extensions.bazaar` for a `POST` with a JSON body that upstream's discovery validation accepts. The resource URL is the route's own address, including the host's mount prefix, or `listing.resourceUrl` when set; payment stays bound to the route's own address. The v1 body carries no listing, and an unlisted capability declares none. Every payload the server forwards to a facilitator on verify or settle now carries the server's own `resource` and `extensions` in place of whatever the caller sent, because catalogs list from that payload: on the route, on `/v1/job` (deferred and upfront exact), on `/v1/credit` and mid-job top-ups, and on reusable-channel payments, whose recorded settlements now store and resend `resource.url` `/v1/credit` with no `extensions`. A settlement recorded before this release is read the same way, so the caller's identical retry still recovers it and every resend carries the server's values. A v1 payload carries neither field. The route's `PAYMENT-RESPONSE`, and the one `GET /v1/job/:id` repeats for a deferred x402 job, now carry only `success`, `transaction`, `network`, `payer` and an `errorReason` of at most 128 characters; a facilitator's `errorMessage`, `extensions`, `amount` and any other field stay server-side. The route's address drops one trailing slash from a mount prefix, matching where the route is served. A facilitator's `EXTENSION-RESPONSES` header is logged per extension as `x402_facilitator_extension_response`, every status including `processing`, with a rejection's reason, up to eight per answer and a count of the rest on `x402_facilitator_extension_responses_truncated`, and is never returned to callers. A facilitator refusal reported as `facilitator_status_<code>` also logs `x402_facilitator_request_refused` with the facilitator's `errorMessage`, capped at 256 printable characters and never sent to callers. `/v1/info` adds `x402_capabilities`, which lists each capability offered on x402 with its route `url` (including the mount prefix), its flat body schema and its price, apart from the unchanged `capabilities` map, so an x402 `fetch` is not mistaken for a `/v1/job` `fetch`. A host now tells each server its mount prefix at creation, so the route's resource, the listing's default `resourceUrl` and the boot-time `PAYMENT-REQUIRED` size check all include it. The server now refuses to start, or in `devMode` starts with a warning, when a capability is offered on x402 but no paid route request could succeed: no durable x402 settlement store (`x402_route_settlement_store_missing`), a pricing currency other than USD (`x402_route_currency_unsupported`), or `x402.dualServe: false` (`x402_route_dual_serve_off`). Diagnostics now attribute capabilities offered only on x402 by name, and request spans carry `channel` (`job` or `x402`). See `docs/PROTOCOL-NOTES.md#the-x402-channel-route`, `protocol-fixtures/x402-listing-v1.json` and `protocol-fixtures/x402-info-v1.json`.

- `POST /v1/x402/<capability>` now serves each capability offered on the x402 channel to stock x402 clients, which pay and get the result in one unsigned request. The body is the definition's input. An unpaid request gets a 402 quoted from its body; on a listed capability an empty or invalid unpaid body, such as the `{}` a discovery validator sends, is quoted from `listing.example` and runs nothing. A paid request with an invalid body, a body carrying `pubkey`, `signature`, `timestamp`, `nonce` or `auth_statement`, or a Cashu or Tempo payment answers 400 before anything is verified or run, and `ctx.auth` is never set on this channel. The 402's `resource` is `DVMKIT_PUBLIC_URL`'s origin, then the host's mount prefix, if any, then `/v1/x402/<capability>`, whatever query string or path spelling the request used. A paid request runs through the unsigned deferred-x402 path and answers once, within the capability's `maxRuntimeSeconds` plus `x402.facilitatorTimeoutMs` from its arrival; the handler is stopped once `maxRuntimeSeconds` from arrival has passed, so verification time counts against it, and a request whose verification used the whole bound runs nothing: 200 with the result, `charge_outcome: "charged"` and the settlement headers; 500 or 503 with `charge_outcome: "not_charged"` when the job failed, ran out of time, or finished with no time left to settle; 402 with a `PAYMENT-RESPONSE` of `success: false` when the payment did not go through; or 202 with the job token, `charge_outcome: "unknown"`, `Retry-After` and a hint not to pay again when the settlement outcome is still unknown. A settlement starts only while a full facilitator timeout remains: an authorization not yet sent by then is released unspent, while one already sent is retried by the next read of the job. Results up to 1 MiB of messages come inline. `x402_payer_busy` gains `Retry-After` and a hint. The route's CORS exposes `PAYMENT-REQUIRED`, `PAYMENT-RESPONSE`, `X-PAYMENT-RESPONSE` and `Retry-After`, and every response naming a job carries `DVM-Job-Identity-V1`. A name not offered on x402 answers 404, and `/v1/job` keeps refusing x402-only names. The server now refuses to start when its x402 route could not be served: no x402 configuration, a `paymentMethods` list (including a host-level override) without `"x402"`, a `PAYMENT-REQUIRED` header over 7 KiB at the real `DVMKIT_PUBLIC_URL`, or, outside `devMode`, no valid `DVMKIT_PUBLIC_URL`, since the caller's `Host` header would otherwise name the payment resource; `devMode` uses the request's origin and logs `x402_route_origin_from_request` once. Jobs record the channel they were created on, so an x402 `fetch` and a dvmkit-protocol `fetch` each run their own definition, including after a restart, and terminal, revenue, cost and paid-death reports carry `channel: "x402"` for x402 jobs. `JobRecord` gains an optional `channel`, and Postgres initialization adds the nullable `jobs.channel` column; existing rows read as dvmkit-protocol jobs. A custom `JobStore` must persist `channel`: one that drops it runs a restarted x402 job through the dvmkit-protocol definition of the same name, or fails it when there is none. Upgrade every instance that shares a database before any of them serves x402 channel jobs, because an older instance ignores `jobs.channel` when it reactivates a job and does the same. The `payment_authorization_too_short` message now repeats the authorization's `validBefore` only when it is at most 16 digits. See `docs/PROTOCOL-NOTES.md#the-x402-channel-route` and `protocol-fixtures/x402-route-v1.json`.

- `ctx.prompt` now rejects, and `ctx.sendMessage("prompt", ...)` and `ctx.sendMessage("payment-request", ...)` throw immediately on unsigned x402 jobs whose authorization settles only on success, matching the existing `ctx.requestPayment` guard. An uncaught error in `onJob` fails the job and releases the authorization without settlement; a throw in an event callback returns an error to that message request. Caller-chosen credit ids starting `x402d:` are refused like other reserved credit ids, so a prepaid draw cannot be mistaken for a deferred authorization. Signed jobs and unsigned Cashu jobs retain their interactive asks.

- Capabilities can now declare the channels they are offered on with `channels`. Leaving it unset keeps today's behaviour: the dvmkit protocol (`/v1/info`, `/v1/quote`, `/v1/job`) only. `channels: { job: false, x402: {} }` offers a definition only to stock x402 clients, which will pay and call it in one unsigned `POST /v1/x402/<name>`; `channels: { job: true, x402: {} }` offers one definition on both. Declaring `x402` requires `job` to be stated as `true` or `false`, so adding x402 never silently takes a capability off `/v1/job`. A capability on the x402 channel must set `maxRuntimeSeconds` and a fixed `price` or an `onQuote` (the 402 names its amount before the handler runs, so a free capability or one priced only by `rates` is refused), the DVM must configure `x402`, and an explicit `paymentMethods` list must include `"x402"`. A DVM may offer every capability on x402 alone, which leaves `DVMDescriptor.capabilities` empty. Names are unique within a channel, and a capability entry's new `name` field (default: its key) lets a dvmkit-protocol `fetch` and a separate, bounded x402-only `fetch` with its own input, handler and price coexist; configuration errors name the entry key when it differs from the published name. `channels.x402.listing` optionally publishes the capability in x402 Bazaar discovery catalogs, and is frozen at configuration. The listing's body schema is the capability's input converted to JSON Schema, or `listing.inputSchema` when set, which also stands in for an input Zod cannot convert; its local `$ref`s are moved onto the schema's nested location in the discovery extension so upstream validation resolves them. The server refuses to start when a listing's description exceeds 500 characters, its `serviceName`, `tags` or `iconUrl` exceed the facilitator's limits, its schema has any `$id`, a non-local `$ref`, or a `$ref` that names nothing, its example fails the input schema, or its encoded `PAYMENT-REQUIRED` header would exceed 7 KiB (8 KiB less 1 KiB for the paid retry's `PAYMENT-SIGNATURE` echo). x402 reserves the signed-request field names for unsigned callers, so the configuration-time signed-envelope check applies only to dvmkit-protocol definitions, an x402 definition may declare those fields only when it is also on `/v1/job` under `auth`, and there they must be optional or preserved as unknown fields. `DVMDescriptor.capabilities` lists only dvmkit-protocol definitions, and `DVMDescriptor.x402Capabilities` lists x402-channel ones. `@dvmkit/sdk` adds the `CapabilityChannels`, `X402ChannelConfig` and `X402Listing` types. Listings are not yet emitted on the route's 402.

## [0.29.0](https://github.com/dvmkit/sdk/compare/v0.28.0...v0.29.0) (2026-11-08)

### ⚠ BREAKING CHANGES

* **auth:** `configureDVM` now rejects, at configuration time, an authenticated capability whose object input schema omits the signed-envelope fields. A DVM with such a schema stops booting instead of answering callers with a signature error. Wrapped schemas that strip supplied fields return a builder-facing HTTP 500 `auth_error`.
* The public signature gate also flags these optional additions; existing code compiles unchanged: `lightning.allowSpend` on the Lightning receive configuration (default false, also read from `DVMKIT_NWC_RECEIVE_ALLOW_SPEND`) and the `LightningReceive.allowSpend` getter, which reach `DVMConfig`, `configureDVM`, `DVMDescriptor`, `isConfiguredDVMDescriptor`, `serve`, `createDVMHost`, `DVMHost`, `DVMHostOpts`, `JobManager`, `JobManagerOpts`, `handleCreditRequest`, `CreditRouteDeps`, `LightningReceive` and `LightningReceiveConfig`. The x402 settlement names the gate also lists (`createX402BatchSettlementServer`, `CreateX402BatchSettlementServerOpts`, `MemoryX402ExactSettlementStore`, `PostgresX402ExactSettlementStore`, `X402ExactSettlementAttempt`, `X402ExactSettlementEvidenceReader`, `X402ExactSettlementServer`, `X402ExactSettlementServerOpts`, `X402ExactSettlementStore` and `X402SettlementEvidenceReader`) carry the 0.28.0 changes disclosed there; 0.29.0 does not change them.

### Migrations

None. No schema change.

### Compatibility requirements

Unchanged: Node range and dependency floors are the same as 0.28.0.

### dvmctl and platform prerequisites

None. A spend-capable receive connection is refused at boot unless the builder sets `DVMKIT_NWC_RECEIVE_ALLOW_SPEND=true`.


### Features

* **server:** allow an opt-in spend-capable Lightning receive connection ([#127](https://github.com/dvmkit/sdk/issues/127)) ([6e23fc2](https://github.com/dvmkit/sdk/commit/6e23fc223f9c52cc656d32c96d28f9c2f7efb730))


### Bug Fixes

* **auth:** validate signed envelope preservation ([1cb4ab5](https://github.com/dvmkit/sdk/commit/1cb4ab552afa5fcac4c89535d620b5fcb0791b4c))

### Release notes

- Authenticated capabilities now reject object input schemas that omit signed-envelope fields at configuration time. Wrapped schemas that remove supplied fields return a builder-facing HTTP 500 `auth_error` instead of blaming the caller's signature. Declare `pubkey`, `signature`, `timestamp` and `nonce` or preserve unknown fields; genuine signature failures retain their HTTP 401 response. See `protocol-fixtures/auth-schema-invalid-v1.json`.

## [0.28.0](https://github.com/dvmkit/sdk/compare/v0.27.0...v0.28.0) (2026-11-07)

### ⚠ BREAKING CHANGES

* **x402:** `X402ExactSettlementAttempt["outcome"]` (`@dvmkit/sdk/server`) gains `"pending"`, recorded when a facilitator answers `settlement_pending`. Code that switches exhaustively over that union must handle the new value. No other public signature loses or narrows anything.
* The public signature gate also flags these optional additions; existing code compiles unchanged: `x402.facilitatorTimeoutMs` on the x402 configuration (default 10000), which reaches `DVMConfig`, `configureDVM`, `DVMDescriptor`, `isConfiguredDVMDescriptor`, `serve`, `createDVMHost`, `DVMHost`, `DVMHostOpts`, `JobManager`, `JobManagerOpts`, `handleCreditRequest`, `CreditRouteDeps` and the x402 settlement server options; optional `X402ExactSettlementStore.expireUnused`, implemented by `MemoryX402ExactSettlementStore` and `PostgresX402ExactSettlementStore`; optional `isExactAuthorizationUnused` on the x402 settlement evidence readers; and optional `getBlock` on the evidence client. A custom store or evidence reader without the new methods leaves an expired, unused authorization unresolved rather than ending it unpaid.

### Migrations

None. No schema change; the new `"pending"` outcome and the `rejected` status written by `expireUnused` use existing text columns.

### Compatibility requirements

Unchanged: Node range and dependency floors are the same as 0.27.0.

### dvmctl and platform prerequisites

None. The Fly keepalive is active only when `FLY_APP_NAME` and `FLY_MACHINE_ID` are set and needs a resolvable Flycast address for the app; elsewhere it does nothing.


### Features

* **server:** add Fly keepalive during handler execution ([beb637c](https://github.com/dvmkit/sdk/commit/beb637c4b87cf3bd94462dc455c9ec04dd07444d))


### Bug Fixes

* handle signed-request errors across SDK installations ([d599d5a](https://github.com/dvmkit/sdk/commit/d599d5ad849f69fbba4d94c5cd29386aaeec2609))
* **x402:** keep an unsigned job's settlement unknown until evidence resolves it ([7087478](https://github.com/dvmkit/sdk/commit/7087478eccb3909d998740cb04761ab833d2adf3))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.27.0 ([#120](https://github.com/dvmkit/sdk/issues/120)) ([9fdd561](https://github.com/dvmkit/sdk/commit/9fdd561a4b94cc042b43252c8a76d124312eae33))

### Release notes

- Fly deployments now send a pinned Flycast keepalive every 15 seconds while at least one handler invocation is running, stopping after the last invocation settles or the server closes. Requests are bounded, share one timer across mounts, and warn once on failure without changing job outcomes. This best-effort protection requires a resolvable Flycast address and applies only when the job's Machine is the only one awake; see `docs/OPERATING.md#fly-machine-autostop`.

## [0.27.0](https://github.com/dvmkit/sdk/compare/v0.26.1...v0.27.0) (2026-11-06)


### ⚠ BREAKING CHANGES

* **kv:** a directly constructed PostgresKVStore runs a sweep timer from init() and must be closed with close() before its pool ends; otherwise each later sweep logs kv_expiry_sweep_failed.

### Bug Fixes

* **kv:** delete expired rows from the Postgres KV store ([#119](https://github.com/dvmkit/sdk/issues/119)) ([414718c](https://github.com/dvmkit/sdk/commit/414718cb08a8ba1b2c68aa339a966daa9b1c5dcd))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.26.1 ([#117](https://github.com/dvmkit/sdk/issues/117)) ([d7f85ce](https://github.com/dvmkit/sdk/commit/d7f85ce2a1ea363090a10d11af7bea6cd2573de8))

### Breaking change details

- A directly constructed `PostgresKVStore` now runs an expiry sweep timer from `init()` and must be stopped with `close()` before its pool ends. A store whose pool ends without `close()` logs `kv_expiry_sweep_failed` every minute. Stores the host creates are closed on shutdown.

### Release notes

- KV TTLs now mean deletion. The Postgres KV store deletes expired `kv_store` rows within one minute of expiry while a host is running; a stopped or suspended service deletes them within one minute of its next start. It sweeps at startup and every minute in bounded batches of 1,000 rows, up to 100,000 rows per sweep, safely across hosts sharing a database. Previously expired rows were hidden from reads but kept forever. A failed sweep logs `kv_expiry_sweep_failed` and never fails a read or write. `PostgresKVStore` gains `close()`, `sweepExpired()` and an optional `PostgresKVStoreOpts` (`sweepIntervalMs`), and `PostgresKVStoreOpts` is a new export from `@dvmkit/sdk/server`; the host closes its own store on shutdown. The in-memory store also drops expired entries on a periodic write-triggered sweep. See [KV storage retention](docs/OPERATING.md#kv-storage-retention).

## [0.26.1](https://github.com/dvmkit/sdk/compare/v0.26.0...v0.26.1) (2026-11-05)


### Bug Fixes

* **pieces:** quote the lowered finished-piece charge in charged_if_declined_micro ([#114](https://github.com/dvmkit/sdk/issues/114)) ([3a2dcc4](https://github.com/dvmkit/sdk/commit/3a2dcc4831dd43e6f40d031b47793023e59eede6))


### Miscellaneous Chores

* **api:** advance the comparison baseline to v0.26.0 ([#116](https://github.com/dvmkit/sdk/issues/116)) ([5291567](https://github.com/dvmkit/sdk/commit/5291567aaeee9bbfc7f46693b2d323a804c0613b))

### Release notes

- A `payment-request`'s `charged_if_declined_micro` now quotes the finished pieces at their charge, including a piece the DVM lowered with `finishedChargeMicro`. It used to sum their full prices, so an ask that lowered the finishing piece told the caller a decline would cost more than the decline then settled. The quote now equals what a decline settles; jobs that lower no piece quote the same as before.

## [0.26.0](https://github.com/dvmkit/sdk/compare/v0.25.0...v0.26.0) (2026-11-05)


### ⚠ BREAKING CHANGES

* **sdk:** Test contexts cache successful step results by default. Use a fresh context and cache for independent executions, and reuse a cache only for replay of the same job.

### Features

* **api:** enforce public signature release disclosures ([c4b3ad6](https://github.com/dvmkit/sdk/commit/c4b3ad6866e735bf1a12939fb7d2bd7428e02266))
* **reports:** include paid-piece totals in terminal evidence ([28db581](https://github.com/dvmkit/sdk/commit/28db581817fcaa2e3e52c705cca34dd804215604))
* **sdk:** support handler replay tests and typed capabilities ([0aa92c7](https://github.com/dvmkit/sdk/commit/0aa92c7589975b9e64d5efbba96c1d3cd430e1b0))


### Bug Fixes

* **credit:** book revenue for a credit-backed job that ends without completing ([#113](https://github.com/dvmkit/sdk/issues/113)) ([a8ef404](https://github.com/dvmkit/sdk/commit/a8ef404362cf94d383b65ed2e16606b986db3ab5))
* **credit:** recover permanently refused card refunds ([7cb0319](https://github.com/dvmkit/sdk/commit/7cb0319813b761525310463d779b793fc09c294c))

### Breaking change details

- Test contexts now cache successful `ctx.step` results by exact step ID, including `undefined`, instead of rerunning every call. Tests that need independent executions must create a fresh context with a fresh cache; reuse `StepCache` only for replay of the same job. `TestContextOpts` also gains optional `auth` and `stepCache` fields, and the public capability declarations accept an optional quote-data type parameter.

### Release notes

- A credit-backed job that ended without completing, through idle expiry, a caller's cancel or decline, a handler throw, or the stale-job reaper, now books its settled draw as revenue. Those stored-terminal paths settled the finished pieces and sent the terminal and cost reports, but never handed the revenue report to `onJobCompleted`, so a metered job cancelled by idle timeout showed no revenue for the pieces it charged. Each terminal job that carries a draw and books nothing now logs why (`revenue_skipped_released_draw`, `revenue_skipped_unsettled_draw`, `revenue_skipped_no_rail`, `revenue_skipped_unbookable_draw`, `revenue_skipped_no_ledger`, `revenue_skipped_no_reporter`). With the Postgres job store, terminal-cost reconciliation also books draw-backed terminal jobs whose revenue never reached the outbox, including ones left by earlier versions, with a report identical to the in-line one; a booking that carried the job's cost marks that cost revision reported. Postgres initialization adds `jobs.revenue_report_enqueued`; existing completed jobs are marked, and existing failed and cancelled jobs with settled draws are booked once on upgrade.

- Handler tests can supply `auth` and replay completed `ctx.step` work with `createTestContext({ stepCache })` and `StepCache` from `@dvmkit/sdk/testing`. Each context now caches successful steps by default; reuse a cache for the same job across recreated contexts, supplying the next response or payment, to test re-entry. Cached steps replay their cost declarations, while failed steps run again. This simulates completed-step replay, not crash durability or exactly-once side effects.

- `defineCapability` and the `CapabilityConfig` type are now exported from `@dvmkit/sdk`. Wrap individual `capabilities` entries in `defineCapability({ input, onJob, onQuote, ... })` to infer each handler's input, state, and quote data from its own schemas. Existing capability maps remain supported; `CapabilityConfig` gains an optional third type parameter for quote data. Capability maps also accept whole-schema quote transforms that produce scalar data.

- Add a single compatibility policy, per-entry-point stability levels, and a public signature gate requiring breaking-change release notes. Root and testing exports are stable; server exports are experimental. The post-trigger deprecation window spans two minor-version increments.

- Terminal reports now include `heldMicro`, the original draw hold including paid mid-job pieces, and `finishedPieceCount`, which excludes a piece stopped by cancellation. Both fields are optional for compatibility with older reports; historical jobs without piece accounting omit the count. See `protocol-fixtures/piece-settlement-v1.json`.

- Terminally refused card refunds now enter `refund_blocked` and stop consuming sweep retry slots. Signed admin routes `close-card-drain` and `replan-card-drain` require a decision id and reason; closing records the unpaid remainder as `written_off`, while replanning retains successful refunds and immediately retries only the remainder. Unknown or processing refunds refuse recovery. Postgres adds nullable `credit_drains.card_recovery`; the financial export retains structured refund/write-off amounts without operator free text. Custom card ledgers must implement serialized recovery and honor the supplied query connection. Clients must handle the two new drain states; see `protocol-fixtures/credit-drain-stripe-v1.json`.

## [0.25.0](https://github.com/dvmkit/sdk/compare/v0.24.0...v0.25.0) (2026-11-03)

### Breaking API changes

Card top-ups now default to $5 instead of $0.50. Set `DVMKIT_STRIPE_MIN_USD` or `createStripeCreditRail({ minUsd: ... })` to choose a card-only minimum. Explicit settings must be at least $0.50 and no greater than `credit.max`; invalid settings fail boot. The effective minimum respects `credit.min` and Stripe's $0.50 floor, and the default is capped at `credit.max` so menus below $5 can still offer cards. Other rails and `credit.min` are unchanged. `CreditTerms.stripe` now preserves validated card terms when parsing a credit menu; no public export is removed or renamed.

### Migrations

To retain the previous card floor, set `DVMKIT_STRIPE_MIN_USD=0.50` before upgrading, or pass `minUsd: 0.50` to `createStripeCreditRail`. Otherwise existing card-enabled DVMs advertise the new $5 default, capped by their credit maximum. No database or wire-format migration is required.

### Compatibility requirements

Node.js 22 or newer. No dependency floor changes from 0.24.0.

### dvmctl and platform prerequisites

None. This release introduces no new minimum CLI version or platform capability requirement for the supported builder APIs.


### ⚠ BREAKING CHANGES

* **stripe:** default the card top-up minimum to $5 and let builders set it

### Features

* **stripe:** default the card top-up minimum to $5 and let builders set it ([d5ae56b](https://github.com/dvmkit/sdk/commit/d5ae56b54da732e3a1fc217df62977f9060108c5))


### Bug Fixes

* **credit:** preserve card terms in caller parsing ([f4e6507](https://github.com/dvmkit/sdk/commit/f4e650720e9893fd6029724b753756e2385b09e3))

### Breaking change details

- The card top-up minimum now defaults to $5 instead of $0.50, so an existing card DVM's `credit.stripe.min_micro` rises from 500000 to 5000000 on upgrade and smaller card top-ups return `400 below_rail_minimum`. Builders set another minimum for card alone with `DVMKIT_STRIPE_MIN_USD` or the `minUsd` option of `createStripeCreditRail` (at least `0.50`; set `0.50` to keep the old behaviour). It is raised to `credit.min` when that is higher and capped at `credit.max`, so card stays offered on a DVM whose credit maximum is under $5; a setting above `credit.max` fails boot. Other rails' minimums are unchanged. See `docs/OPERATING.md#card-top-up-minimum`.

### Release notes

- Caller-side credit parsing now preserves the card funding profile, minimum, and USD currency. Malformed `stripe` blocks reject the terms or menu, matching Tempo and x402 validation; unknown fields remain stripped. Operating guidance states Link's supported payer regions.

## [0.24.0](https://github.com/dvmkit/sdk/compare/v0.23.0...v0.24.0) (2026-11-03)


### Features

* **stripe:** attribute card-credit charges to the server identity ([355ae40](https://github.com/dvmkit/sdk/commit/355ae40f1009908eb3afcb02609703bc64a5f787))


### Bug Fixes

* **nwc:** survive a relay that never completes the WebSocket handshake ([#102](https://github.com/dvmkit/sdk/issues/102)) ([177f182](https://github.com/dvmkit/sdk/commit/177f1828fb4e232f8e3f84f495ac7bc58aee402c))

### Release notes

- Card-credit PaymentIntents now include server-owned Stripe metadata `dvmkit_dvm_id` from the server's canonical identity (falling back to its DVM id), including declined confirmations. Environment-created and explicit rails share this behavior; standalone servers without identity omit the field. `StripeCreditRail.charge` accepts optional server-side `canonicalDvmId`. A Stripe parameter mismatch triggers one retry without the new metadata under the same idempotency key, preserving recovery of pre-upgrade charges; existing PaymentIntents keep their original metadata. MPP challenge and idempotency formats are unchanged; no storage migration is required. See `protocol-fixtures/credit-fund-stripe-v1.json`.

- A DVM no longer crashes at startup when one of its NWC relays accepts the TCP connection but never completes the WebSocket handshake. The connection timeout used to close the still-connecting socket after its error listener had been removed, so the socket's error went unhandled and terminated the process. The relay now counts as unreachable, and the other relays carry the request.

## [0.23.0](https://github.com/dvmkit/sdk/compare/v0.22.0...v0.23.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* **credit:** a caller's cancel charges the paid pieces including the one in progress, and an ask is never covered by the upfront payment. CreditLedgerLike.resolveDraw is required. StreamableJobStore.appendOutgoing refuses an ask on a terminal job with JobEndedError and finishes the running piece on a payment-request; verifyAndCredit appends PaymentCreditDelta.piece; terminal writes freeze JobRecord.settlement, which the built-in stores own after insert. Postgres initialization adds jobs.pieces and jobs.settlement. A second open ask rejects with ask_already_open, and receipt credit.amount is the charged amount.
* **payment:** StreamableJobStore.verifyAndCredit takes landing options and may report creditRefused; job_messages gains the balance row status; custom job stores must implement payment intents.

### Features

* **credit:** charge mid-job work by the piece ([#100](https://github.com/dvmkit/sdk/issues/100)) ([9dd3d63](https://github.com/dvmkit/sdk/commit/9dd3d63eed096fd0872059139f7111379af222e1))
* **credit:** settle part of a credit draw ([#95](https://github.com/dvmkit/sdk/issues/95)) ([d468aac](https://github.com/dvmkit/sdk/commit/d468aacbc2eff035d7712769a1c937618478c139))


### Bug Fixes

* **credit:** release a draw held on a closed x402 channel in both ledgers ([#97](https://github.com/dvmkit/sdk/issues/97)) ([221c338](https://github.com/dvmkit/sdk/commit/221c338f80171410da9428f5be903c0031e5de65))
* **payment:** decide what a mid-job payment pays for when it arrives ([#99](https://github.com/dvmkit/sdk/issues/99)) ([f16cb02](https://github.com/dvmkit/sdk/commit/f16cb02780221977a84aafcb17e906454a6d3be2))
* **x402:** withhold an unsigned job's output until its payment settles ([1a0e693](https://github.com/dvmkit/sdk/commit/1a0e69341ecfb1ab33cc1141b043fa686c43a509))

### Breaking change details

- Mid-job work is charged by the piece. Each payment buys the next piece of work: the upfront payment the first, each paid `ctx.requestPayment` ask the one after it, and a piece finishes when the DVM sends its next ask or completes. Every ending charges the finished pieces and releases the piece in progress, except a caller's cancel, which stops the work as before and now charges the piece in progress too; a failure no longer gives back the upfront payment for work already delivered. Every ask is new money: the upfront payment never covers an ask, so a handler that relied on that now suspends for a payment. One payment request may be open at a time (`ask_already_open`), and `ctx.complete` with one open withdraws it. `ctx.requestPayment` and `ctx.complete` take `finishedChargeMicro` to charge the finishing piece less than its price. Callers can end a job at an open ask or prompt with a new `decline` message (HTTP 409 `no_open_ask` when nothing is open). A `payment-request` carries `charged_if_declined_micro`; receipts stay `v: 1` and gain an optional `settlement` block, and `credit.amount` is now the charged amount, `0` on a draw released whole. The terminal report gains `chargedMicro`, `currency` and `stoppedPiece`. `CreditLedgerLike.resolveDraw` is required; `StreamableJobStore.appendOutgoing` refuses an ask on a terminal job with `JobEndedError`, which `@dvmkit/sdk/server` exports with the `JobPiece`, `JobSettlement`, `PieceEnding`, `PieceState` and `DeclineOutcome` types. A custom job store that saves snapshots as given settles from the settlement the SDK freezes on the terminal snapshot. Postgres initialization adds `jobs.pieces` and `jobs.settlement`; a job in flight at upgrade settles as one piece. Unsigned x402 jobs remain one piece settled only on completion. See `docs/PROTOCOL-NOTES.md#charging-by-the-piece` and `protocol-fixtures/piece-settlement-v1.json`.

### Security fixes

- An unsigned x402 job's output is now withheld until its payment settles. Previously a caller could read the summary, artifacts and streamed messages, then cancel the authorization or move the funds before the settlement ran, and keep the result unpaid. Reads now show `content_available: false` with `content_withheld` until the facilitator settles, a refused settlement reads as `failed` with no content, and mid-run streaming is unavailable on these jobs. A settled-as-unpaid job's receipt reports nothing paid and `onJobTerminal` reports `paid: false`. A payer is limited to one outstanding authorization (HTTP 429 `x402_payer_busy`), and `X402ExactSettlementStore.claim` takes an optional `maxOutstandingPerPayer`; Postgres adds the index `idx_x402_exact_settlement_payer`. See `docs/PROTOCOL-NOTES.md#unsigned-x402-payments`.

### Release notes

- An ask that withheld x402 because the job's credit holds another rail used to clear the job's x402 binding, so an x402 payment sent anyway settled and landed as balance. The job now keeps a nonce nobody was shown and the payment is refused before it settles. On hosts without a database, an x402 payment bound to another job's nonce is now refused before the facilitator is called, rather than after it settled.

- `applyReceiptCredit` now checks a receipt whose `settlement.charged` is positive on every ending, not only completions, against the caller's prior balance plus verified draw funding.

## [0.22.0](https://github.com/dvmkit/sdk/compare/v0.21.2...v0.22.0) (2026-11-02)


### Features

* **credit:** fund prepaid credit by card through Stripe shared payment tokens ([#92](https://github.com/dvmkit/sdk/issues/92)) ([e3f9ae0](https://github.com/dvmkit/sdk/commit/e3f9ae0541f57b5dc3f00cf4775311fbdf1a9024))
* **credit:** refund card-funded credit to the card ([#94](https://github.com/dvmkit/sdk/issues/94)) ([e3259ac](https://github.com/dvmkit/sdk/commit/e3259ac26088183b6af4ac74af9b5611ab38ddaf))

### Release notes

- Prepaid credit can be funded with a card. A DVM with `DVMKIT_STRIPE_SECRET_KEY` and `DVMKIT_STRIPE_NETWORK_ID` (or `stripeCredit: createStripeCreditRail(...)`) lists `stripe` in `credit.funding` with `credit.stripe: { network_id, min_micro, currency }` on a USD menu. A signed `fund` with `method: "stripe"` gets an MPP `method="stripe"` charge challenge; a credential built from a Stripe Shared Payment Token is charged once and booked as a funding lot keyed by the PaymentIntent id. Top-ups start at $0.50. Declines, unusable tokens, commitment mismatches and replays book nothing, and refusals carry Stripe's error codes but never its message text. When Stripe's answer is lost or the booking fails after a charge, the DVM returns a retryable 503; resending the same credential within five minutes books that charge instead of charging again. Card credit requires `DVMKIT_TEMPO_SECRET_KEY` as the MPP challenge-binding secret and honours its previous-key rotation window. Card-funded credit drains only back to the card, and the expiry sweep leaves expired card credit unreleased, so it is never reported as builder revenue. `/v1/job` never offers card payment. No storage migration: card lots reuse `credit_funding_lots` with `rail = "stripe"`. Receipts and the deposit report may now carry `rail: "stripe"` for card-funded draws and deposits. See `protocol-fixtures/credit-fund-stripe-v1.json`.

- Unused card credit is refunded to the card. A drain with `method: "stripe"` (no payout) refunds the balance as partial refunds of the funding PaymentIntents, oldest first, and returns `refund_ids` plus a `card_refund` block. The caller bears Stripe's fee in proportion to what is refunded: per PaymentIntent, refund = gross − round(fee × gross ÷ charged), so a $2.00 top-up with $0.30 used refunds $1.39 and keeps $0.31 of Stripe's $0.36 fee. The fee share is not builder revenue; the platform drain report carries the whole drained balance. Card credit drained by any other method, and `stripe` on non-card credit, are refused. A card refund sweep on the expiry cadence refunds expired card credit (the credit closes with the new status `refunded`), freezes credit whose funding payment is disputed (new status `disputed`), retries pending refunds without refunding twice, and refunds in full a charge that never reached a credit. Closed and frozen credits, and top-ups of expired card credit, answer `409 credit_closed`. A won dispute unfreezes the credit once Stripe shows no open or lost dispute on any of its top-ups; a lost one keeps it frozen. One card refund runs per credit at a time (`409 drain_conflict` with `blocking_drain_id`), and `stripe` drain ids are capped at 128 characters with the `expiry-` prefix reserved. Each sweep step fails on its own without stopping the pass. `docs/OPERATING.md` lists the Stripe permissions a restricted key needs. `mark-drain-sent` on a `stripe` drain retries the refund instead of recording an operator payout, and `pending-drains` shows each refund's state. Postgres gains `credit_drains.card_refund` (JSONB) and the `card_charge_attempts` journal, both created on init. Stripe is called over plain HTTPS, with no new dependency. See `protocol-fixtures/credit-drain-stripe-v1.json`.

## [0.21.2](https://github.com/dvmkit/sdk/compare/v0.21.1...v0.21.2) (2026-11-02)


### Bug Fixes

* **auth:** distinguish missing request signatures ([ca3ba0a](https://github.com/dvmkit/sdk/commit/ca3ba0ae72b8f5a1f6aa12c70302826eb5e77b15))

### Release notes

- Requests with no signing envelope now receive HTTP 401 `auth_error` with `signature_required` and instructions for signing through the CLI or protocol. Malformed envelopes and wrong signatures retain `signature_invalid`; eligible unsigned paid calls retain their 402 challenge. Clients that enumerate auth sub-reasons must accept the new value. See `protocol-fixtures/signature-required-v1.json`.

## [0.21.1](https://github.com/dvmkit/sdk/compare/v0.21.0...v0.21.1) (2026-11-02)


### Bug Fixes

* park JIT refunds without enabling Cashu receiving ([238bf6a](https://github.com/dvmkit/sdk/commit/238bf6a828664cb1803fc54f7d67a0095c3a970e))

## [0.21.0](https://github.com/dvmkit/sdk/compare/v0.20.0...v0.21.0) (2026-11-01)


### Features

* inline artifact messages on paid NUT-24 retries ([#87](https://github.com/dvmkit/sdk/issues/87)) ([64cd56a](https://github.com/dvmkit/sdk/commit/64cd56acf3c5c768090854e94be9abccc5a1556a))

## [0.20.0](https://github.com/dvmkit/sdk/compare/v0.19.1...v0.20.0) (2026-11-01)


### Features

* return short NUT-24 job results inline ([a125413](https://github.com/dvmkit/sdk/commit/a125413eb1c3ef9f41bd8ee3248f7d2f4807e11f))

## [0.19.1](https://github.com/dvmkit/sdk/compare/v0.19.0...v0.19.1) (2026-11-01)


### Bug Fixes

* contain closed NWC relay publish failures ([16e43de](https://github.com/dvmkit/sdk/commit/16e43dee923a45b61caa87cffc1c82ccd269b50c))
* persist terminal output before settling credit ([4b9f7c6](https://github.com/dvmkit/sdk/commit/4b9f7c67daf0de3a37bdc60137e4b7741045ff98))

### Terminal result durability

- Retry failed outgoing appends and terminal snapshots for up to 30 seconds before settling a completed credit draw. Exhausted completion retries fail the job with `terminal_persistence_failed` and release its draw when storage is reachable; refusal receipts retain their own reason after failed step writes.

- Deduplicate outgoing append retries across lost acknowledgements, including payment counters and terminal log cleanup. Postgres initialization adds `job_outgoing_appends`; custom streaming stores must honor stable `appendId` values. Existing receipt bytes remain write-once.

- Receipt persistence may lag settlement after the full result is durable. Terminal responses with receipt support expose `receipt_pending: true` until a signed receipt is stored. Later reads after restart rebuild missing receipts from the stored result and resolved draw, reuse the receipt sequence, and do not settle an already settled draw again. Historical missing output is not reconstructed.

### Release notes

- NWC requests now return a transport error when a relay socket closes between connection and publication, instead of leaving an unhandled rejection that can terminate the process. The pinned `nostr-tools` dependency is updated to 2.25.4, whose publish path handles send failures; Lightning invoice funding returns its existing unavailable response.

## [0.19.0](https://github.com/dvmkit/sdk/compare/v0.18.0...v0.19.0) (2026-10-30)


### Features

* settle unsigned x402 payments only after the job succeeds ([8d03541](https://github.com/dvmkit/sdk/commit/8d03541e0b33bc80dda051a87465f7331077cca1))


### Bug Fixes

* align terminal job reads with durable receipts ([1b6ffd2](https://github.com/dvmkit/sdk/commit/1b6ffd2201cd8af17a1870153fda9a8f018f88ed))
* enable browser wallet access on public routes ([d660b17](https://github.com/dvmkit/sdk/commit/d660b17695a88075e333b46adc41cef0232e776c))
* return retryable errors for temporary job-read outages ([c76edf8](https://github.com/dvmkit/sdk/commit/c76edf8e814be12fd6310ab04d6e67160196f792))

### Release notes

- Unsigned callers can pay a capability with x402 when it sets the new `maxRuntimeSeconds` (1 to 600) on a DVM with `allowUnsignedPaid` and Postgres. The authorization is verified before the job and settled only if the job succeeds; a failed, cancelled or timed-out job is never settled, and a replayed authorization neither runs a job nor settles twice. Authorizations that would lapse before the job's bound are refused with `payment_authorization_too_short` before verification, and the 402 advertises a longer `maxTimeoutSeconds`. Exact settlement intents gain a `released` status (no DDL; the status column is unconstrained text). Tempo stays signed-only. See `docs/PROTOCOL-NOTES.md#unsigned-x402-payments`.

## [0.18.0](https://github.com/dvmkit/sdk/compare/v0.17.1...v0.18.0) (2026-10-29)


### Features

* let builders set the Cashu refund-locktime floor ([#71](https://github.com/dvmkit/sdk/issues/71)) ([5f09f3d](https://github.com/dvmkit/sdk/commit/5f09f3db9b8d8ed40cb6d53b9b64e1a965270f72))


### Bug Fixes

* recover stale Postgres pools on ordinary requests ([40922e6](https://github.com/dvmkit/sdk/commit/40922e6c69b89c1759af3036a6c1fb03421c2932))

### Release notes

- Shared Postgres pools now recover through a full pool of stale idle connections after suspend/resume, including admin, job, and credit queries. Direct checkouts pass a bounded read-only probe before callers receive them, evicting detected stale connections before transaction or advisory-lock work. Recovery limits attempts by pool size and stops starting retries when the connection-timeout window expires; request-specific recovery deadlines remain supported. No API or storage migration is required.

## [0.17.1](https://github.com/dvmkit/sdk/compare/v0.17.0...v0.17.1) (2026-10-29)


### Bug Fixes

* book a Cashu payment after a paid ask as credit balance ([#68](https://github.com/dvmkit/sdk/issues/68)) ([ec16aeb](https://github.com/dvmkit/sdk/commit/ec16aebec75bc4f4e5b401fdb3cd60e70d3982c4))

## [0.17.0](https://github.com/dvmkit/sdk/compare/v0.16.2...v0.17.0) (2026-10-29)


### Features

* advertise Cashu payment as a NUT-24 payment request and accept NUT-24 payments ([#66](https://github.com/dvmkit/sdk/issues/66)) ([f3a5982](https://github.com/dvmkit/sdk/commit/f3a5982dd4fea16091e9965e851072b62bc81cad))
* serve unsigned paid per-call jobs behind secp256k1Auth({ allowUnsignedPaid: true }) ([#62](https://github.com/dvmkit/sdk/issues/62)) ([25b0076](https://github.com/dvmkit/sdk/commit/25b0076636e0dcde0ee1c4c89a0ab2ee4841cf4c))


### Bug Fixes

* accept unsigned paid calls on Cashu only ([#64](https://github.com/dvmkit/sdk/issues/64)) ([58904ba](https://github.com/dvmkit/sdk/commit/58904bab938e4447d2287fcd9e3ee6041d5b1a0f))
* honor explicit payment methods in discovery and credit menus ([3cd47c6](https://github.com/dvmkit/sdk/commit/3cd47c66d2dd10718ce530fa1c703af56d2b8f6e))
* recover a replayed Cashu job only under the request id its proofs were accepted with ([#65](https://github.com/dvmkit/sdk/issues/65)) ([ef7394e](https://github.com/dvmkit/sdk/commit/ef7394e9c80bd9e9def02ac452c40b6a2a4def4a))

### Release notes

- Explicit `paymentMethods` overrides now suppress excluded x402 and Tempo discovery blocks and prepaid-credit funding terms, including x402 batch funding. Omitted overrides retain derived defaults, and Lightning funding stays independent. A `cashu_not_advertised` boot warning identifies why configured mints do not result in a Cashu payment method. No storage migration is required; see `protocol-fixtures/payment-method-discovery-v1.json`.

## [0.16.2](https://github.com/dvmkit/sdk/compare/v0.16.1...v0.16.2) (2026-10-28)


### Bug Fixes

* accept only Cashu locks the DVM alone can spend and melt ([#60](https://github.com/dvmkit/sdk/issues/60)) ([b8a62b8](https://github.com/dvmkit/sdk/commit/b8a62b839dac1062e03c71322c1c56dd907bf60b))

## [0.16.1](https://github.com/dvmkit/sdk/compare/v0.16.0...v0.16.1) (2026-10-26)


### Bug Fixes

* **deps:** move Hono, Undici, and Zod to patched releases ([#59](https://github.com/dvmkit/sdk/issues/59)) ([6532767](https://github.com/dvmkit/sdk/commit/653276767dadb1a60b3f33782d2153a11738d09c))

## [0.16.0](https://github.com/dvmkit/sdk/compare/v0.15.0...v0.16.0) (2026-10-25)


### Features

* add trusted no-DVM span resolution marks ([5e0b7cf](https://github.com/dvmkit/sdk/commit/5e0b7cfd9ce290930f3a6074f9544923923149cd))

## [0.15.0](https://github.com/dvmkit/sdk/compare/v0.14.2...v0.15.0) (2026-10-23)


### Features

* expose accepted upfront payments on job responses ([5eee6e4](https://github.com/dvmkit/sdk/commit/5eee6e4d47cad4ea0d56a15e9033580ef117dc82))


### Bug Fixes

* publish payment history only after acceptance ([d818fb8](https://github.com/dvmkit/sdk/commit/d818fb8de06f82d610fd632e19e78c7809f8c28d))

### Release notes

- Accepted job responses and request recovery now expose optional `upfront_payment` metadata with the original credit hold or rail payment, exact recorded amounts and credit/draw correlation. The snapshot survives later payments, draw growth and exchange-rate changes; historical jobs remain unknown and explicit zero stays distinct. Job stores gain an optional, insert-only `upfrontPayment` fact backed by a nullable Postgres column. See `protocol-fixtures/upfront-payment-v1.json`.

## [0.14.2](https://github.com/dvmkit/sdk/compare/v0.14.1...v0.14.2) (2026-10-22)


### Bug Fixes

* limit idle timeouts to caller response windows ([2474705](https://github.com/dvmkit/sdk/commit/2474705f48215dd5eef9e61d0656e49b81965924))
* persist completed steps before returning to handlers ([8ae1591](https://github.com/dvmkit/sdk/commit/8ae1591c3c54906df522322b62e5e2a2f2eee288))
* preserve locally running jobs during stale sweeps ([297aa66](https://github.com/dvmkit/sdk/commit/297aa66b0f42e71ebcb43d2dcecfdbedd0671197))


### Continuous Integration

* upgrade artifact downloads to Node 24 ([#49](https://github.com/dvmkit/sdk/issues/49)) ([518e2c7](https://github.com/dvmkit/sdk/commit/518e2c7b1d7d81eb0f1c4a0b3a71c7c8dbb27732))

### Release notes

- `idleTimeout` now limits only outstanding caller prompts and payment requests, starting at emission rather than job creation or the last caller message. Each request carries optional `expires_at_ms` in Unix milliseconds; unrelated messages do not extend it, and recovery preserves the original deadline. Processing uses the existing liveness watchdog. Configuration now rejects timeout values outside integer seconds 1–604800; the default remains 3600. See `protocol-fixtures/caller-deadline-v1.json`.

## [0.14.1](https://github.com/dvmkit/sdk/compare/v0.14.0...v0.14.1) (2026-10-22)


### Bug Fixes

* bound streamed upload memory in pinned fetch ([7a2a213](https://github.com/dvmkit/sdk/commit/7a2a2135d451624e9b5a1d23eb92fead46159a1b))


### Documentation

* clarify message acknowledgement cursor semantics ([d4a1241](https://github.com/dvmkit/sdk/commit/d4a124157b9fb51b139248fdf35513ad4dee43b4))


### Continuous Integration

* upgrade artifact uploads to Node 24 ([#46](https://github.com/dvmkit/sdk/issues/46)) ([92c0f88](https://github.com/dvmkit/sdk/commit/92c0f88551988440cf8396eed681e21f2f3f578f))

## [0.14.0](https://github.com/dvmkit/sdk/compare/v0.13.0...v0.14.0) (2026-10-21)


### Features

* sign mid-job funding evidence and reconcile funded draws ([d1aed67](https://github.com/dvmkit/sdk/commit/d1aed6734f0956197f5221c5ed0437a4f8a2221b))


### Bug Fixes

* ignore older receipt replay under the credit lock ([755d35a](https://github.com/dvmkit/sdk/commit/755d35a3ae7de8bd6734f47c5087f8671b790352))
* keep pending prompts awaiting input after duplicate rail payments ([f632c62](https://github.com/dvmkit/sdk/commit/f632c62f254ddfa9baaf0307100df8362223ee8f))
* preserve pending prompts during development payments ([35cd6ad](https://github.com/dvmkit/sdk/commit/35cd6ad537bfc830f8878728faa06863b75d8a51))

### Release notes

- Mid-job rail payments that fund a job's credit against its pending draw now leave signed evidence. The server fixes a `credit_fundings` row (with new nullable `job_id`, `draw_id`, `payment_seq` columns) inside the rail transaction and issues a `credit_draw_funding` receipt from it: returned as `draw_funding_receipt` on the payment `201`, on the `503` snapshot-failure and `500` unapplied bodies, on a `409 replay_rejected` for the same payment, and as `draw_funding_receipts` on every authenticated job read, including after a restart. The caller credit store admits verified evidence with `recordDrawFunding` (or inline on `applyReceiptCredit`) and compares a completed draw as prior remaining plus eligible funding minus the draw, so a self-funded grown draw no longer raises a false balance warning while a contradictory terminal balance still does. `CreditLedgerLike` gains optional `listDrawFundings` and optional `recordFunding` bindings; `FundingRecord.receipt` and `saveFundingReceipt` now carry `CreditFundingEvidence`, the union of opening and draw funding receipts discriminated by `kind`. The portable contract is `protocol-fixtures/credit-draw-funding-v1.json`.

- Replaying an older job receipt no longer changes a newer stored credit projection. The comparison now happens inside the credit-store lock that applies the receipt, so last price, receipt attribution, flags, and update time stay with the newest settled draw, including when another process settles it mid-recovery.

## [0.13.0](https://github.com/dvmkit/sdk/compare/v0.12.0...v0.13.0) (2026-10-20)


### ⚠ BREAKING CHANGES

* Default prepaid and implicit credit lifetimes increase from 30 to 90 days. Set credit.ttl to 2592000 seconds to retain 30 days.

### Features

* extend default prepaid credit lifetime to 90 days ([312e7ae](https://github.com/dvmkit/sdk/commit/312e7ae2df30351bd5e7666f88b2b95a30afcb9a))

### Breaking change details

- Prepaid and implicit per-call credits now default to 90 days instead of 30 days. Builders hold unspent balances longer before expiry release. Existing credits retain their stored expiry until their next top-up; funding extends expiry to the later of its current value and funding time plus the configured TTL. Set `credit: { ttl: 2_592_000 }` to keep a 30-day lifetime. Explicit TTL overrides remain supported; no database migration is required.

## [0.12.0](https://github.com/dvmkit/sdk/compare/v0.12.0-rc.1...v0.12.0) (2026-10-20)


### Documentation

* document stable release graduation ([1a9460b](https://github.com/dvmkit/sdk/commit/1a9460be9dd700f09b5f46b6ee48156136725827))

## [0.12.0-rc.1](https://github.com/dvmkit/sdk/compare/v0.11.0-rc.1...v0.12.0-rc.1) (2026-10-20)


### Features

* pay mid-job requests from prepaid balance ([768178f](https://github.com/dvmkit/sdk/commit/768178f13297e5145b730f3d4f3fcf3fc3e4fb88))

## [0.11.0-rc.1](https://github.com/dvmkit/sdk/compare/v0.10.1...v0.11.0-rc.1) (2026-10-19)


### ⚠ BREAKING CHANGES

* Custom CreditLedgerLike stores must implement transactional refundDraw accounting and report enqueueing.

### Features

* add operator decisions for held Tempo drains ([c0e1841](https://github.com/dvmkit/sdk/commit/c0e18418df914c13633a485c8abe01621c15a3b8))
* support completed credit draw refunds ([ffd3334](https://github.com/dvmkit/sdk/commit/ffd3334101a1b9f9792a87b0b29b251906f987bd))


### Bug Fixes

* classify finalized Tempo backing loss from close evidence ([c5b17f3](https://github.com/dvmkit/sdk/commit/c5b17f3fb2ba27dc6ab62ee9b050f8082482460d))
* keep pre-1.0 releases on the development line ([aa0d33d](https://github.com/dvmkit/sdk/commit/aa0d33df14a3fdbcf70b8516a168df0e2dd2eb85))

## [1.0.0-rc.1](https://github.com/dvmkit/sdk/compare/v0.10.1...v1.0.0-rc.1) (2026-10-19) — withdrawn, unpublished

This candidate was withdrawn before the publish step ran and was never published to npm. Its immutable signed tag is retained as history. These notes retain the candidate's feature and breaking-change information; they do not describe a published package or GitHub release.

### ⚠ BREAKING CHANGES

* Custom CreditLedgerLike stores must implement transactional refundDraw accounting and report enqueueing.

### Features

* add operator decisions for held Tempo drains ([c0e1841](https://github.com/dvmkit/sdk/commit/c0e18418df914c13633a485c8abe01621c15a3b8))
* support completed credit draw refunds ([ffd3334](https://github.com/dvmkit/sdk/commit/ffd3334101a1b9f9792a87b0b29b251906f987bd))


### Bug Fixes

* classify finalized Tempo backing loss from close evidence ([c5b17f3](https://github.com/dvmkit/sdk/commit/c5b17f3fb2ba27dc6ab62ee9b050f8082482460d))

## [0.10.1](https://github.com/dvmkit/sdk/compare/v0.10.0...v0.10.1) (2026-10-18)


### Bug Fixes

* make concurrent job snapshots safe ([92a17a1](https://github.com/dvmkit/sdk/commit/92a17a1ce25fa801aa315beb90c41acd0e69c0d2))


### Continuous Integration

* validate workflows on Ubuntu 26.04 ([#19](https://github.com/dvmkit/sdk/issues/19)) ([d29a8db](https://github.com/dvmkit/sdk/commit/d29a8db95d125bebbd129e1f9ff3f5cc5039ad0d))


### Miscellaneous Chores

* **claude:** block Claude attribution in commits and PRs ([#22](https://github.com/dvmkit/sdk/issues/22)) ([cd58d28](https://github.com/dvmkit/sdk/commit/cd58d2813a96c7d176af05a538f23c7a80df6001))

## [0.10.0](https://github.com/dvmkit/sdk/compare/v0.9.0...v0.10.0) (2026-10-18)


### Features

* add admin routes for hosted Tempo close reports ([#16](https://github.com/dvmkit/sdk/issues/16)) ([a86a85d](https://github.com/dvmkit/sdk/commit/a86a85d6e2ac2d4474629d021bd05d6b88e750de))
* summarize pending implicit credit draws ([4edeae0](https://github.com/dvmkit/sdk/commit/4edeae05bacd047d0cf624882cef6db112d0ef90))


### Bug Fixes

* prevent duplicate Tempo settlements from stale reads ([12bbbe1](https://github.com/dvmkit/sdk/commit/12bbbe191306139d3b8534560973fed89a8b0995))
* recommend latest caller release in credential hint ([a3d3b0a](https://github.com/dvmkit/sdk/commit/a3d3b0a6fa9f3498236e1ed56c9ed55a35d3490d))
* require Tempo drain proof and share close searches ([#18](https://github.com/dvmkit/sdk/issues/18)) ([cb8df3e](https://github.com/dvmkit/sdk/commit/cb8df3e9eabb50d68c99419867ecc6bc86a7c5e5))
* **tempo:** honour proven charges when replay marking fails ([02292e5](https://github.com/dvmkit/sdk/commit/02292e5df9d26467f17685a7d726f8a47ba64804))

## [0.9.0](https://github.com/dvmkit/sdk/compare/v0.8.1...v0.9.0) (2026-10-16)


### Features

* terminalize hosted Tempo close obligations ([#9](https://github.com/dvmkit/sdk/issues/9)) ([3f306d4](https://github.com/dvmkit/sdk/commit/3f306d46f7a9adb378c577f6efb911de96dcc386))

## [0.8.1](https://github.com/dvmkit/sdk/compare/v0.8.0...v0.8.1) (2026-10-15)


### Bug Fixes

* bring every hosted Tempo close obligation to a terminal state ([#7](https://github.com/dvmkit/sdk/issues/7)) ([8fc12f9](https://github.com/dvmkit/sdk/commit/8fc12f9f8d10621eaeaab68a29aabc416a52d16b))

## [0.8.0](https://github.com/dvmkit/sdk/releases/tag/v0.8.0) (2026-10-13)

This is the first stable-channel release of `@dvmkit/sdk`, based on `0.7.0-rc.10`. It carries the prerelease runtime and supported API into `0.8.0`; the capabilities below are a summary of what this snapshot ships, not a claim that they were all added after rc.10. This remains pre-1.0 alpha software: pin exact versions and review future release notes before upgrading.

### Breaking API changes

None relative to `0.7.0-rc.10`. The three supported entry points (`@dvmkit/sdk`, `@dvmkit/sdk/server`, and `@dvmkit/sdk/testing`) retain the same 285 declaration names and API baseline.

### Migrations

None required when upgrading from `0.7.0-rc.10`: this stable preparation adds no configuration, database schema, stored-data, or wire-contract migration. Upgrading from older prereleases still requires the migrations documented in their historical entries. In particular, Bitcoin liability consumers must use currency-grouped balances, diagnostic consumers must use retained structured fields, and hosting controllers must understand finite admission leases and the terminal `closed` state. Upgrading cannot recreate credit recovery descriptors already lost by an older version.

### Compatibility requirements

Node.js 22 or later is required (`engines.node: >=22`). Dependency versions are unchanged from rc.10, including Hono 4.13.5 and the optional `pg` 8.20.0 and `viem` 2.55.11 packages. There are no declared peer dependencies. The default production stores and hosted control require PostgreSQL; a free standalone development server can run without it. Development mode verifies every configured payment rail rather than accepting unusable configured rails as synthetic payments.

### dvmctl and platform prerequisites

Standalone SDK use requires neither `dvmctl` nor a platform account. No new minimum CLI version or platform requirement is introduced relative to rc.10. The documented scaffold route targets the planned stable pairing with `@dvmkit/dvmctl@0.8.0` and its `build-dvm` skill. No older CLI compatibility minimum is specified here.

Opt-in hosted control requires durable PostgreSQL storage, a dedicated management secret of at least 32 bytes, a shared deployment scope, and a controller that signs version-two resumes with finite `leaseExpiresAtMs` and `deadlineMs`. Admission starts closed until resumed; draining refuses new jobs before payment. Active jobs without scoped ownership need explicit migration before shutdown. Deadline cancellation does not roll back external effects from a handler that ignores abort.

Hosted terminal reporting is enabled when platform URL, token, DVM identity, and durable database are configured. Deploy the platform's `/_internal/job-terminal` endpoint before enabling those report-emitting servers: a 404 is a permanent 4xx failure, not a retried delivery. Unmanaged servers do not need hosting control or that report endpoint.

### Included in the first stable snapshot

- Capability rate cards are published as builder-declared `pricing.rates` in `/v1/info`. Clients that do not read them are unaffected; server validation limits are documented in `protocol-fixtures/capability-rates.json`.
- Shared caller credit storage retains unresolved drain descriptors and recovery credentials, including those on replaced credits, until explicit terminal retirement. Existing stored formats remain compatible. Same-origin credit receipts must match the authenticated live DVM identity and builder key before increasing credit caps or authorizing automatic opens; offline fallback and matching history across hostnames remain supported.
- Diagnostic spans, SDK logger output, and runtime diagnostics use catalogue version 1 before stdout or transport delivery. Unapproved prose, errors, stacks, attributes, and event names are removed or normalized. Routes retain registered templates; validated DNS origins omit credentials, ports, paths, queries, and fragments, while localhost and IP origins are omitted. Capability fields require a configured definition and are omitted from direct logger rows. Consumers should read retained structured fields rather than parse prose.
- Opt-in hosted control provides durable scoped admission, bounded drain, resume, and terminal closure. Closed admission rejects direct submissions before payment; scoped jobs remain readable and reclaimable. Unfinished scoped jobs are cancelled as provider initiated at the deadline, with no guarantee of rolling back external handler effects.
- Bitcoin liability reads preserve uncovered and basisless balances by ledger currency. `/admin/credit/bitcoin-liability` uses `uncovered_by_currency` and `unbacked_by_currency`; ledger consumers use the corresponding `ByCurrency` arrays. Each entry contains `currency`, `micro`, and `credits`. Exact satoshi totals and aggregate gap counts retain their meanings; display or price each currency separately.
- Hono 4.13.5 includes the query-parsing fix that prevents URL fragment text from changing query parameters.
- Schema-version-1 job receipts support optional signed lifecycle timing and SDK-derived failure/cancellation attribution. Existing receipts remain valid, and published compatible verifiers accept the optional fields.
- Configured hosted servers report every terminal job through the durable outbox without caller identity, payment references, amounts, input, or output. Deploy `/_internal/job-terminal` first; transport/5xx failures retry under the existing policy, while 4xx responses become permanently stale.

## 0.7.0-rc.10 (2026-10-12)


### Bug Fixes

* **tempo:** complete hosted session closes and report their payout


### Miscellaneous Chores

* merge reviewed changes

## 0.7.0-rc.9 (2026-10-11)


### Bug Fixes

* **observability:** keep router identity and funded hosting fields

## 0.7.0-rc.8 (2026-10-10)


### Features

* **jobs:** state job identity in a response-head field


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes

## 0.7.0-rc.7 (2026-10-10)


### Features

* **pricing:** let a capability publish its rate card in /v1/info


### Miscellaneous Chores

* merge reviewed changes

## 0.7.0-rc.6 (2026-10-07)


### Bug Fixes

* **x402:** report only earned, unclaimed channel value as pending

## 0.7.0-rc.5 (2026-10-07)


### Features

* **observability:** keep sanctions refusal details in diagnostics


### Miscellaneous Chores

* merge reviewed changes

## 0.7.0-rc.4 (2026-10-04)


### Features

* **pricing:** expose safe exchange-rate failure observations

## 0.7.0-rc.3 (2026-10-04)


### Features

* **x402:** allow shorter testnet withdrawal delays

## 0.7.0-rc.2 (2026-10-03)

This release candidate preserves the supported builder API and shared payment, storage, signing, and recovery contracts. Builders using the supported exports can upgrade from 0.7.0-rc.1 without application changes. Provider-bound credit recovery, credit history retention, and safe diagnostics remain supported. Upgrading cannot restore records already lost by an older version.

### Breaking API changes

None. The supported `@dvmkit/sdk`, `@dvmkit/sdk/server`, and `@dvmkit/sdk/testing` exports are unchanged.

### Migrations

None. No configuration, database schema, stored data format, or wire contract migration or reset is required.

### Compatibility requirements

Node.js >=22 remains required. Dependency versions are unchanged, including optional `pg` 8.20.0 and `viem` 2.55.11. No peer dependencies are declared.

### dvmctl and platform prerequisites

None. This candidate introduces no new minimum dvmctl version or platform capability requirement for the supported builder APIs.


### Bug Fixes

* **release:** bound npm processing and consumer waits


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes


### Code Refactoring

* **internal:** remove caller workflows from shared runtime

## 0.7.0-rc.1 (2026-10-02)

This release candidate preserves the supported builder API. Builders can upgrade from 0.6.0-rc.1 without application changes. Caller credit storage now keeps separate credits and pending recovery records for distinct authenticated providers even when their caller and credit IDs match. Authenticated provider aliases and compatible legacy identity upgrades remain supported. Upgrading cannot restore records already lost by an older version.

### Breaking API changes

None. The supported `@dvmkit/sdk`, `@dvmkit/sdk/server`, and `@dvmkit/sdk/testing` exports are unchanged.

### Migrations

None. Configuration, database schemas, stored data formats, and wire contracts are unchanged.

### Compatibility requirements

Node.js >=22 remains required. Dependency versions are unchanged.

### dvmctl and platform prerequisites

None. This candidate introduces no new minimum dvmctl version or platform capability requirement.


### Features

* **internal:** expose existing migration bindings
* **internal:** expose shared channel refusal contracts

## 0.6.0-rc.1 (2026-10-02)


### Features

* **server:** retain job content with scoped admin holds


### Bug Fixes

* **observability:** advertise 730-day diagnostic retention

## 0.5.0-rc.1 (2026-10-02)


### Features

* preserve completed credit history


### Bug Fixes

* preserve caller spending history

## 0.4.0-rc.1 (2026-10-01)


### ⚠ BREAKING CHANGES

* HostingControlStatus.state now includes "closed". Consumers with exhaustive state handling must accept the terminal value.

### Features

* preserve hosted obligations through terminal cleanup

## 0.3.4-rc.10 (2026-10-01)


### Bug Fixes

* **observability:** expose trusted span authority


### Miscellaneous Chores

* merge reviewed changes

## 0.3.3-rc.10 (2026-10-01)


### Bug Fixes

* **observability:** preserve safe route and origin metadata

## 0.3.2-rc.10 (2026-10-01)


### Bug Fixes

* **observability:** project safe diagnostic fields at every sink


### Miscellaneous Chores

* merge reviewed changes

## 0.3.1-rc.10 (2026-09-29)


### Bug Fixes

* **deps:** patch undici security advisories


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.3.0-rc.10 (2026-09-29)

Configured hosting control starts closed and requires a version-two signed, finite admission lease on every resume. Existing unleased accepting scopes close on upgrade while retaining pending payment and job recovery; unmanaged servers are unchanged. Management clients must send `leaseExpiresAtMs` and `deadlineMs` and reserve the completion window before resuming. The exported `HostingControlCommand` gains optional `version` and `leaseExpiresAtMs`, while `HostingControlStatus` gains a required `leaseExpiresAtMs`; update typed status values and management clients. A legacy unbounded resume returns HTTP 409.


### Bug Fixes

* require expiring hosted admission leases

## 0.3.0-rc.9 (2026-09-28)


### Features

* add durable hosting admission and draining

## 0.2.1-rc.9 (2026-09-27)


### Bug Fixes

* resolve release pull requests by tag ancestry
* update Hono query parsing


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.2.0-rc.9 (2026-09-26)


### Features

* add signed terminal timing and hosted reports


### Bug Fixes

* isolate host configuration and strengthen verification


### Documentation

* clarify comments and test guidance


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.1.5-rc.9 (2026-09-22)

- Tempo challenges for USD-priced jobs now charge the builder's exact six-decimal price instead of converting the rounded millisatoshi quote back through BTC/USD. Legacy millisatoshi and non-USD pricing keep their existing conversion behavior.


### Bug Fixes

* preserve exact USD Tempo prices

## 0.1.5-rc.8 (2026-09-22)

- Tempo Moderato servers now verify returned payment credentials against the same testnet route binding advertised in their HTTP 402 challenge. Unsupported Tempo chain IDs now fail at boot before the server can issue an unpayable challenge; explicit mainnet and Moderato selection and token overrides remain supported.


### Bug Fixes

* bind Tempo verification to the selected network

## 0.1.5-rc.7 (2026-09-21)

- Development hosts now verify every configured Cashu, x402, and Tempo rail, expose their effective payment mode, and can report settled paid completions.
- Cashu accumulator acceptance now requires valid mint-provided NUT-12 DLEQ evidence on every proof for both memory and PostgreSQL storage. Tokens from callers or mints that omit DLEQ are rejected and must be replaced with fresh compatible tokens.
- Development Cashu can use a typed, process-local atomic backend with known test or loopback mints; its identity and state are discarded on restart.


### Features

* verify local test payments across all rails


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.1.4-rc.7 (2026-09-17)


### Dependencies

* upgrade cashu-ts for keyset rotation


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.1.3-rc.7 (2026-09-15)


### Bug Fixes

* **release:** retry registry propagation


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.1.2-rc.7 (2026-09-12)


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.1.1-rc.7 (2026-09-10)


### Miscellaneous Chores

* merge reviewed changes
* merge reviewed changes
* merge reviewed changes

## 0.1.0-rc.7 (2026-09-08)


### Bug Fixes

* update Hono CORS parser

## 0.1.0-rc.6 (2026-09-05)


### Features

* export the caller's shared modules through the internal entry point

## 0.1.0-rc.5 (2026-09-05)


### Features

* export the caller credit store through the internal entry point

## 0.1.0-rc.4 (2026-09-05)


### Features

* export the remaining platform-shared symbols through the internal entry point

## 0.1.0-rc.3 (2026-09-05)


### Features

* expose the platform-shared modules through an internal entry point

## 0.1.0-rc.2 (2026-09-04)


### Features

* **server:** report payouts, sweep expired credits and keep emptied x402 channels refillable

## 0.1.0-rc.1 (2026-09-02)


### Documentation

* establish the licence and contribution policy


### Continuous Integration

* allow the published contact addresses in the public-safety scan
* verify and release the package from hosted runners


### Miscellaneous Chores

* initialize dvmkit SDK
* prepare the first release candidate
