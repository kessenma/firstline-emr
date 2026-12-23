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
