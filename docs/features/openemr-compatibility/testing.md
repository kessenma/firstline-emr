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

Details: `scripts/openemr-test/README.md` (local stack, test install, OpenEMR on the test server)
and `scripts/fhir-validate/README.md`.

## Phase 0

### Checked automatically · 2026-12-13

- Baseline before any change (`origin/main` 72f3303): web types 1 error (old
  `scripts/migrate-license-keys.ts`); web tests 119 pass / 0 fail (with the local sharp darwin
  binaries; 110/1 without); shared 42/0; mobile types 0; mobile jest 207 pass / 4 fail (App,
  SharedComponents, AdminContext, adminApi: old mocks); docs code-refs 109 refs ok.
- After Phase 0 (`openemr` 0bfaa2f): web types 1 (same); web tests 191 pass / 0 fail; shared 42/0;
  mobile types 0; code-refs 109 ok; `db:check`, `db:baseline:check` ok; commitlint ok.
- Test OpenEMR 8.6.0 (`up.sh && register-clients.ts && seed.ts && verify.ts`): from reset 18/18
  checks answered, 0 not as expected; second run without reset the same (clients reused, seed
  skipped 10). V8 on 7.0.0 (`v8-old-image.sh`) exit 0. Results: `fhir-mapping.md` → V1–V18.
- The same on the test server over HTTPS (`remote-up.sh`, `remote-run.sh`): `/fhir/metadata`
  200 with a valid certificate, 35 resources; verify 18/18 twice; stopped and removed after.
- Test install t2 deployed at 5c05340 (`SOURCE_COMMIT` matched), seeded (16 patients, 10 staff);
  sign-in page loads; web sign-in as the demo admin works; iOS simulator signed in (1.0.133).
- Pixel 9a against t2 (APK from `openemr-android-build`, unlocked with `hermes-android`): server
  address accepted, organization confirmed, signed in as the demo admin ("Welcome back, Amira!",
  Triage + Administrator); 0 patients, as t2 has no sync service (Q23). On Google's "save
  password" prompt the agent tapped "Never", which puts the app on the never-save list of the
  phone's Google Password Manager (later runs press Back instead). App uninstalled after; package list identical (361); screen timeout back to
  30 s, stay-on 0, phone relocked.
  Later Phase 0 merges changed only scripts and docs.

### Second FHIR checker (P0-D) · 2026-12-13

- `scripts/fhir-validate/validate.sh` (HL7 validator_cli 7.0.10 in eclipse-temurin:21-jre,
  `-version 4.0.1`, `-tx n/a`, example.org URLs allowed) on P0-C's six fixture outputs
  (`bun lib/fhir/scripts/dump-fixtures.ts <dir>`): Patient, Patient-empty, Organization,
  Location, Practitioner, Bundle → 0 errors, 14 warnings, exit 0. Cold cache 23 s; rerun
  6 s offline (`--network none`).
- Warnings: 10 × dom-6 (no narrative `text`; best practice) and 4 × BCP-47 language code not
  checked (terminology off). With `--tx` (tx.fhir.org): 0 errors, 7 warnings (dom-6 only).
- Against US Core 8.0.0 `us-core-patient`: Patient passes; Patient-empty lacks `identifier`
  and `name` (expected; the readiness check O3 blocks sending such a patient).
- OpenEMR 8.6.0 export, for comparison: with `-ig hl7.fhir.us.core#8.0.0` the Condition line
  is clean; every Patient line has `us-core-sex` valueCoding.system "DataAbsentReason" (not an
  absolute URI). Without the IG every US Core extension is "unknown" (90 errors on 30 lines).

### For a person

- [ ] Look over the docs page `/openemr/` at phone width (checked at 1280 px only).

### Found along the way (not fixed)

- The web date picker (`components/form/DatePickerFormField.tsx`) takes local `startOfDay` and
  sends `toISOString().split("T")[0]`; east of UTC that stores the day before. Export can't
  correct it.
- Android builds from `main` fail (Q22); fixes are on `openemr-android-build`.
- Firstline FHIR output has no narrative `text` (dom-6 warning). Optional; Phase 2 decides.
- Import must tolerate OpenEMR's non-URI `Coding.system` in `us-core-sex`.
- OpenEMR's allergy list via its own API showed "Penicillin ()": the reaction may not be stored.
