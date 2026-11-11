# Check 103C-R2 — Integration candidate (STAGING / REVIEW ONLY)

Source: `festive-spin(2).zip` from Google AI Studio. UI/typography/celebration layouts retained.

## Changes made

- Explicit **Vital Fortune Staging** endpoint configuration; no implicit switch to original Lucky Draw Apps project.
- Express `/api` staging boundary intercepts legacy APIs before their original in-memory handlers.
- `/api/state`: verified JWT, strict `authorized_users` identity, employee-own record only; Admin gets prize units and all draw records from database RPCs.
- `/api/draw`: employee-only JWT, calls `atomic_draw_prize_v1` once. No local winner or fire-and-forget synchronization.
- `/api/auth/acknowledge-tnc`: verified JWT and T&C RPC.
- `/api/auth/users`: verified Admin reads Supabase; Admin mutations `add_authorization`, `set_role`, `set_category`, `set_status` mapped to transactional RPC; legacy deletion blocked.
- React App uses Bearer authorization; timeout/unknown-result path queries its own persisted state and **does not resubmit** a draw.
- Employee sees only their draw and generic animation names, not inventory or other winners; Admin can access Draw but cannot draw.
- Staging Admin view shows actual database items/records as **read-only**. Stage View is **read-only preview**; no stage awards or reset allowed yet.
- Frontend login authorization checks strict Supabase UID/email match; no local JSON fallback.
- Server forbids other legacy `/api` routes in staging, including demo/seed/reset/unsafe prize operations.

## Not yet completed (BLOCKING)

- **Not production ready**. No real Supabase integration call was run from this environment.
- TypeScript type-check / Vite build cannot run here because npm dependency installation is unavailable. Syntax transpilation succeeded.
- Stage Wheel awards must be adapted to `assign_stage_prize_award_v1` and confirmed DB responses; currently preview only.
- Admin prize edit/import/top-prize configuration RPC and UI still pending. Staging Admin read-only intentionally replaces legacy writer UI.
- Actual browser UAT, authenticated API requests, T&C and Atomic Draw regression after permissions changed, and data field verification pending.
- The pre-existing non-staging application code paths remain in the project for comparison; **do not disable Staging mode and deploy as a secure production build**.
- Do not upload this ZIP to original AI Studio project or deploy Cloud Run before tests.

## Local review checklist (no keys in ZIP)

1. Clone/unzip to a separate directory, preserving original AI Studio source.
2. Copy `.env.example` to `.env`, fill ONLY the *Staging* publishable/anon key; never a service_role key.
3. Ensure BOTH `STAGING_INTEGRATION_ENABLED=1` and `VITE_STAGING_INTEGRATION=1` and expected project URL `https://fjtkaiarenvcbbmslrof.supabase.co`.
4. Install dependencies, run `npm run lint`, `npm run build`; resolve errors before any API integration tests.
5. Start on local staging-only environment and verify regular/overseas/admin permissions and draw persistence.
6. Verify SQL `get_participant_draw_state_v1` field names and Atomic Draw V4 result structure in actual responses.

No SQL executed, no remote deployment performed.
