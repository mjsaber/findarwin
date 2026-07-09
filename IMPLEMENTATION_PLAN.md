# Implementation Plan — Deferred Items

Near-term backlog of items consciously deferred during the P0 correctness pass
(branch `fix/p0-correctness-and-tests`). Each stage is test-first: write the
failing test, make it pass, keep the suite green. The strategic year view lives
in `docs/ROADMAP_2026.md`; this file is the executable next-step list.

Ordering rationale: finish the sync-integrity story (data correctness) → make CI
enforce quality (lint/coverage) → then the AI hardening and money representation
that Q2's balance-sheet work depends on.

---

## Stage 1: Sync write-atomicity & accurate failure reporting
**Why deferred**: the unique constraint + upsert + in-process lock already stop
duplicate accounts (the severe bug); these are the remaining medium items.
**Goal**: a sync that fails mid-loop neither leaves partial state misreported nor
loses counters.
**Success criteria**:
- Per-account persistence (account upsert + balance history + transactions) runs
  in a `prisma.$transaction`, so an account either fully applies or not.
- On mid-loop failure the result reports work actually done + the error, and
  SyncLog matches reality (no more `success:false, count:0` after real writes).
**Tests**: `simplefin.service.test.ts` — mock a failure on the Nth account;
assert earlier accounts intact, result counts accurate, SyncLog consistent.
**Status**: Not Started

## Stage 2: Per-account backfill on first sync of a new account
**Why deferred**: cold-start is currently a global `transaction.count()===0`, so
an account linked months later only backfills the 7-day incremental window.
**Goal**: a newly-seen `simpleFinId` fetches the full backfill window (60d), not 7.
**Success criteria**: syncing when known accounts exist but a *new* account
appears pulls that account's older transactions (up to the cold-start window).
**Tests**: seed one existing account with history; add a second account in the
mocked SimpleFIN response dated >7d ago; assert its older txns are imported.
**Notes**: also revisit the 23h history threshold (can skip a day if sync time
creeps earlier) and stamp BalanceHistory with the balance's `balance-date`
rather than sync time.
**Status**: Not Started

## Stage 3: Make client lint clean and CI-blocking
**Why deferred**: the eslint flat config was fully broken (fixed this pass), which
masked ~11 pre-existing `any`/unused-var violations; fixing unrelated files was
out of scope for P0.
**Goal**: `npm run lint` passes with zero errors; flip the CI lint step back to
blocking (`continue-on-error` removed in `.github/workflows/ci.yml`).
**Success criteria**: type the Chart.js callback params (Property/Transactions/
Earnings) instead of `any`; remove unused imports/vars; lint exits 0.
**Tests**: CI lint job green as a required check.
**Status**: Not Started

## Stage 4: Coverage gates
**Why deferred**: codex advised not to hard-gate coverage during P0.
**Goal**: `@vitest/coverage-v8` on server + client with thresholds set at the
current measured level, ratcheting up; fail CI on regression.
**Success criteria**: coverage reported in CI; a PR that drops coverage fails.
**Status**: Not Started

## Stage 5: AI recurring/suspicious hardening
**Why deferred**: P0 fixed the load-bearing AI parsing/caching/sign/projection
bugs; these are quality/cost items.
**Goal**:
- Bound `detect-recurring` fan-out (add a `take` like categorize/suspicious).
- Improve merchant normalization (reduce split false-negatives and 30-char-prefix
  collisions) and add a gap-variance check to rule-based recurring.
- Rewrite `detect-suspicious` to deterministic/statistical rules (stop flagging
  every once-seen merchant and every same-amount/same-day pair); use AI only to
  *explain*, not decide.
- Add light prompt-injection hardening / PII note for descriptions sent to Gemini.
**Tests**: unit tests for normalization + recurring gap logic; suspicious-rule
tests with realistic data (no flood of false positives). All via the fake
provider seam.
**Status**: Not Started

## Stage 6: Money as integer minor units
**Why deferred**: today the amounts are display-only aggregation; codex placed
this at Q1 — do it before Q2's balance-sheet math bakes floats into new tables.
**Goal**: store money as integer cents (+ explicit currency) behind one money
util; migrate existing Float columns with a reversible migration + repair.
**Success criteria**: no `Float` money columns; a single format/parse util;
existing totals reconcile before/after (like the property-id repair pattern).
**Tests**: money util unit tests; migration reconciliation test on seeded data.
**Status**: Not Started

---

## CLI — AI-native (status)

**Shipped and codex-converged** (verdict: "converged for this scope, no
must-fix"): read-only `fin` CLI (`health`/`networth`/`tx search`/`ask`) with a
typed tool registry, versioned JSON envelope, provenance-backed + number-verified
`fin ask`, HTTP retries, Commander exit discipline; `fin mcp` stdio MCP server
(read-only structurally enforced); server-side transaction filtering + DB-aggregate
summary; strict server date validation; optional bearer-token auth; fixed the dead
default Gemini model.

**Legitimate future milestones** (codex agreed these are future, not blockers):

- **Native Gemini function-calling** — replace the two-phase text-JSON plan/answer
  with the SDK's tool-calling API (retries already done).
- **Mutating commands** — `fin sync`, `fin label set`, with dry-run + confirm +
  audit log; enforce the (already-built) token auth.
- **Finance timezone** — resolve relative dates in a configured local finance
  timezone rather than UTC.
- **Full API output-schema validation** — zod-validate every API response at the
  tool boundary so schema drift fails loudly.
- **Embeddings / semantic search** — only if structured aggregation proves
  insufficient (codex: not first).

**Standing caveat:** enable `FINDARWIN_TOKEN` before exposing beyond a trusted LAN.

## Product: Balance Sheet v1 — SHIPPED & codex-converged

The #1 product gap (net worth was only synced account balances) is closed:
manual **Holdings** (assets & liabilities, valuation history from day one) →
real net worth = synced accounts + manual assets − manual liabilities, with
freshness/`asOf` badges, an archive/include-in-net-worth control, and the same
truth reachable from the web UI, `fin networth`, `fin ask`, and MCP. Codex
verdict: "converged — stop feature work."

**Ranked future product features** (codex agreed these are lower-priority future
work, not must-do-now — resume when real household friction picks one):

1. **Net-worth history endpoint + chart** — best next feature; align the
   dashboard trend with real net worth incl. manual valuations.
2. **Stale / sync-failure alerts** — matters most if the tool runs unattended.
3. **CSV export** — useful escape hatch, not core daily workflow.
4. **Weekly family report** — packaging over existing data.
5. **Budgets / goals** — largest scope shift (observability → planning).

## Handoff notes
- All P0 work is committed on `fix/p0-correctness-and-tests` (10 commits); prod
  was migrated + repaired and reconciled (83 REAL ids → 0, 0 rows lost).
- Test seams to reuse: `__setAiProviderForTests` (deterministic AI),
  `test/factories.ts`, `test/resetDb.ts`, and the e2e seed/fake-AI stack.
- Delete this file when these stages are complete; promote anything larger into
  `docs/ROADMAP_2026.md` (Q1–Q4).
