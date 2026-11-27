<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Eko-Kazanım Merkezi — project rules

Sources of truth: Functional Analysis (FA) v2.0 and Architecture Decision Proposal (AD-01 – AD-23), approved.
Requirement and rule IDs (FR-*, BR-*, AC-*, AD-*) refer to those documents.

## Stack
Modular monolith (AD-01). Next.js App Router + Server Actions, TypeScript strict, PostgreSQL 18 + Drizzle,
Better Auth, pg-boss worker, Vitest against a real PostgreSQL. Versions are pinned by `pnpm-lock.yaml`.

## Non-negotiable rules
1. **Ledgers are append-only.** Point, eco and audit tables accept INSERT only; a trigger rejects UPDATE/DELETE.
   Corrections are delta rows. Each row copies the student's class at that moment (BR-010).
   The school eco total sums only BRINGER rows, so each item counts once (BR-009).
2. **Delivery is one transaction.** Lock the student row `FOR UPDATE`, count the weekly quota, then
   `UPDATE ... WHERE status = 'IN_CENTER'`; abort unless exactly one row changed. The week boundary
   (Monday 00:00 Europe/Istanbul) is computed in the query; there is no week-rollover job.
   The student who brought an item cannot receive that same item.
3. **Every write form carries a one-time request id** with a unique constraint. A repeated id returns the
   first result instead of creating a new record (NFR-REL-01).
4. **Authorization lives only in the policy module** (`src/lib/policy`). No authorization decisions in
   middleware. A module never writes another module's tables; it calls that module's service.
5. **A label stays in the pending list until staff confirm "Printed".** Browsers do not report print results.
6. **Personal data does not leak to devices or screens.** The service worker caches no pages or API
   responses; the public screen is masked server-side; photo EXIF is stripped.

## Conventions
- Modules live in `src/modules/<name>` and are created when first needed.
- Tests are named after the BR/AC id they protect, e.g. `test("BR-009 ...")`.
- UI text is Turkish; code, comments and commits are English.
