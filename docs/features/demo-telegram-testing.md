# Demo, the patient's side: testing checklist

Kept next to [the plan](./demo-telegram-plan.md). Each phase appends to it in its docs commit.

## Baseline before any change (15 Dec 2026, `main` at 4a8347d4)

| Check | Result |
| --- | --- |
| `pnpm check-types` in `apps/web` | 1 error, already there (`scripts/migrate-license-keys.ts`) |
| `pnpm test` in `apps/web` | 425 pass, 0 fail, 45 files |
| `pnpm test` in `packages/shared` | 47 pass, 0 fail, 6 files |

## Phase 2B: the patient form (15 Dec 2026, branch `feat/demo-intake-form`)

Built on two small changes to the form's own route (branch `fix-intake-form`): the route answers
with the four fields the page reads, and a form that was sent answers `409` to a second send.

### Checked automatically

| What | How | Result |
| --- | --- | --- |
| Types | `pnpm check-types` in `apps/web` | 1 error, the one from the baseline |
| Unit tests, web | `pnpm test` in `apps/web` | 483 pass, 0 fail, 53 files (425 before; 6 for the form's route, 52 for this phase) |
| Unit tests, shared | `pnpm test` in `packages/shared` | 47 pass, 0 fail |
| Schema | `pnpm db:baseline:check` | No schema change in this phase |
| The limits (D15) | `lib/demo/limits.test.ts`, with the test's own clock | 6 pass: 5 starts per 10 minutes per address, the sixth refused, free again after 10 minutes, a refused try is not counted |
| The made-up chat id, the tidy-up, the order of work | `lib/demo/intakeRules.test.ts`, against stand-ins | 14 pass: not a number however it is read; 404 off a demo before anything is looked at; the sixth start makes nothing; with 20 unfinished the oldest goes first; a failure half way takes the patient back |
| The made-up id is never contacted | Same file: `callTelegramBotApi` on a demo with that id, with and without a bot token | No request leaves; `lib/telegramBoundary.test.ts` still 4 pass |
| The demo's own routes answer 404 off a demo first | `lib/demo/demoOnlyRoutes.test.ts` walks `app/api/demo` | 8 pass: 3 routes, each listed in `DEMO_ONLY_ROUTES`, each handler starting with the demo check; the new route asks for a session before any work and marks the write after it |
| Sample people | `lib/demo/intakeSamples.test.ts` reads the form's own field list | 13 pass: 3 people in each of 8 languages; all 12 fields filled; country and doctor choices are the form's own words; phone numbers in the 555-01xx range; the form has no file or photo field |
| The form's demo lines | Same file | Every line in all 8 languages, none left in English, the English is the plan's wording |
| Nothing on an organization's server | `components/demo/DemoIntakeForm.test.ts`, `DemoPatientSideCard.test.ts` | 11 pass: every piece renders nothing without `demo` in the profile; boxes start ticked only after the sample button |

### Checked in a browser and by request (local demo, scratch database, no bot token)

| What | Result |
| --- | --- |
| The plan's "Done when" | From the card: **Open the patient form**, then three clicks (**Fill with sample data**, **Submit New Patient**, **Submit** in the agreement window). The thank-you screen came 0.7 s after the third click. The dashboard tab showed the new row with its details without a reload (a marker set on `window` before opening the form was still there; one navigation entry; no dashboard request in the server log in between), the bell count rose by one and the notice "New patient registration: Alex Sample via Telegram" was shown |
| Filling by hand | Typed every field; the agreement's boxes were not ticked and **Submit** stayed off until all four were; sent; same result |
| A second tap on the sample button | The next person (Maya Example), form still ready to send |
| Sending twice | The link shows the thank-you screen again, without a form; a second send by request: `409` |
| Sending an empty form | The page's **Submit** is off; by request: `400` "Please agree to the registration terms." |
| The limit | Six starts from one address: five `200`, then `429`; the card shows "Too many tries. Wait a few minutes." |
| Two visitors at once | Two starts at the same moment from two addresses: two different patients and links |
| 20 unfinished | 23 started from different addresses: 20 left, the three oldest gone with their chat rows and links; a sent one stays |
| Without a session | `401` |
| The write mark | `demo_state.last_write_at` moved past `last_reset_at` after one start |
| Reset | 21 form-only patients, their chats, links, notices and agreements present; `POST /api/demo/reset`: `reset: true`; none left; patients, chats, links, notices, users and missions identical to the state after the reset before (counts and a hash over ids and names); a further reset: `clean` |
| Nothing left the Mac | No bot token set; the server log has no failed or outgoing Telegram call; the thank-you for a form-only patient went through the demo's stand-in |
| Light and dark, 1280 and 390 wide | Card, empty form, filled form, agreement window, thank-you, dashboard row, bell: read on screenshots; no overflow in the new pieces |
| Right to left | Arabic at 390: note, button, agreement note and after-sending line right to left; sample person in Arabic |
| An ordinary server (same seed, `DEMO_MODE` unset) | `POST /api/demo/intake`: `404` signed in and signed out; no card in the dashboard, no note or button on the form. Text and element structure of the form (empty, filled by hand, agreement window) and of the dashboard compared with `main`'s files in place: identical, apart from the product's own notice pop-up showing in one of the two dashboard loads |

### Only a person can check

- [ ] The seven translations of the form's demo lines and of the sample people (Arabic, Farsi,
      Pashto, Turkish, Urdu, Spanish, French) were written by machine: a speaker reads them
      (`apps/web/lib/demo/intakeTexts.ts`, `apps/web/lib/demo/intakeSamples.ts`)
- [ ] On the deployed demo: the card, three clicks, the patient arrives and the bell rings
      (the run above was a dev server; no production build was tried)
- [ ] On the deployed demo, behind its proxy: a sixth start within 10 minutes is refused for one
      visitor and not for another (the address comes from `x-forwarded-for`)
- [ ] A real phone browser: the form opens in a new tab from the card and the keyboard does not
      cover the sample button
- [ ] Safari and Firefox: the new tab opens (it is opened inside the click, before the server
      answers, so that pop-up blocking leaves it alone)
- [ ] The nightly reset on the demo server removes a patient made through the card

### Found along the way

- Unfinished form-only patients sit at the top of everyone's dashboard as rows without a name
  (F9), up to 20 of them (D15). That is the plan's choice; it is the first thing a second visitor
  sees.
- The product's notice says "via Telegram" for a form-only patient too. It is the product's own
  text and was left alone.
- After a restart of the dev server, the first run reloaded both tabs once (each page shows
  twice in the server log, right after its first compile). The run after it did not. Not seen as
  a fault of this phase, but only a deployed build settles it (see the list above).
- The notifications page is 23 px wider than a 390 px screen (its row of tabs). Not part of this
  phase.
- `GET` on any route under `/api/demo` answers `405` on every server, demo or not, because the
  routes only have `POST`. So the address can be told apart from one that does not exist. The two
  older routes behave the same.
