# Patient portal: handoff log

Newest at the bottom. Format: `agents.md` → "`log.md` entries".

## 2026-12-23 · plan and work order · plan worker (thread 8377)
Did:        Wrote this folder from the spike, Kyle's round-1 answers and recon of `main` fe64de1e:
            README (F1-F30, D1-D29), contract, agents, docs plan (55 Telegram pages classified),
            phases 0-13, questions (round 2: 13 questions, R2-Q1 and R2-Q2 block the first wave),
            testing. Round-2 board file written to the survey repo, not published.
State:      branch `patient-portal`, docs only, no app code; nothing running.
Next:       lead publishes board `patient-portal-round2`, then dispatches the first wave
            (`pp-p0-seam`, `pp-p1-contract`, `pp-p3-bot`; `pp-p8-change-record` after Phase 1).
Watch out:  `/portal` must not be a bare prefix in `proxy.ts` (it would open `/portal-prototype`);
            send-photo always calls Telegram's own address (record it in-process, Phase 0);
            6-digit pairing codes can look like link codes (D23).

## 2026-12-23 · phase 1 contract · worker (thread 8377)
Did:        Eleven tables, migration 0094 (+ `patient_portal.sql`: trigger, settings row), baseline,
            `@firstline/shared/patient-portal`, `channelForPatient`, reset and backup lists. Applied
            on a main-built seeded copy: every existing row's xmin, ctid, hash, updated_at equal.
State:      branch `pp-p1-contract`, pushed; nothing running (scratch Postgres 5522 stopped).
Next:       lead merges alone, reruns every check on `patient-portal`, dispatches wave 2.
Watch out:  restore matches rows on `id`, so the three tables keyed by mission, patient or scope
            got an `id` primary key; `actor_user_id` set null on account removal is an UPDATE the
            append-only trigger lets through; 5 of 16 seeded patients have no chat (`none`).
