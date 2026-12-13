# Testing checklist

One place for everything Kyle checks at the end. Agents append in each phase's write-up; nothing
here is removed.

Each phase adds three parts:

1. **Checked automatically**: command, pass counts, date.
2. **For a person**: `- [ ]` items only a human can check (a real phone, a real OpenEMR, wording
   in a language the agent can't read, how a screen feels).
3. **Found along the way (not fixed)**: things outside the phase's scope.

## Environments

| What | Why | How |
|---|---|---|
| Scratch Postgres + web dev server | Every phase | Local, on spare ports; never the shared dev database |
| Test OpenEMR 8.6.0 | Phases 0, 2, 3, 4, 6 | `scripts/openemr-test/` (Docker, this Mac). Made-up patients only |
| Second FHIR checker | Phases 0, 2, 7 | `scripts/fhir-validate/` |
| The test install on Kyle's test server | Every phase check | `agents.md` → Where to test; runbook from P0-F |
| iOS simulator and the plugged-in Pixel | Phases 1, 4, 5 (and the old `main` build against the new server in Phase 1) | See the mobile guides |
| TestFlight build | Phase 5 release | Kyle |
| A real organization's OpenEMR | Before telling anyone it works | Only with their say-so; not part of any automatic run |

## How to rerun everything

```
scripts/openemr-test/up.sh
bun scripts/openemr-test/e2e/phase-1.ts     # and phase-2.ts, phase-3.ts, …
scripts/openemr-test/down.sh
```

(Filled in properly by Phase 0 once the scripts exist.)

## Phase 0

_Not started._
