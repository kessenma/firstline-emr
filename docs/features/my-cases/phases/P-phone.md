# Package P: phone

Branch `feat/my-cases-phone` off `feat/my-cases` (after S merges). Read the plan README (Decisions,
D1 to D18, Screens, Phones and offline, Edge cases) and `contract.md`.

## Screens and behaviour

- **My cases** screen (a tab or the first entry on the dashboard, following the app's navigation
  patterns): Day (today, tomorrow), Week, Mission views; filters; "moved" lines; Done fold; **To
  confirm** marks; reads the synced case-list bucket (works offline).
- **Theatre list** for everyone on the mission; planners edit: Draft banner and the large Publish
  button in a bar that stays in view, reorder (drag or move up/down; whichever the app's lists
  already support), people pickers with the local staff list, standby, cancel, confirm, Ask who can
  take this; the draft bucket keeps drafts offline; Publish uploads draft and publish together and
  shows the conflict the server returns.
- **5-minute reminder** (D10): when the app goes to the background with unpublished changes, a
  Notifee trigger notification in 5 minutes; cancelled on return or Publish. Deep link to the
  Theatre list.
- **Patient chart**: the patient's cases; Plan a case / Ask / Put me on by style.
- **Start screen** setting (D14) honoured at launch; **Case list notifications** switch.
- D7: the dashboard's take-case path no longer writes **Peri-Op / In Surgery**
  (`usePatientDashboardViewModel.ts`); a case start does.
- Push notices of kind case list open the right screen (follow the existing deep-link handling).

## Docs pages (same branch)

`clinicians/mobile-app/index.mdx`, `leadership/offline.mdx` is package D's (list what it needs).
`<Shot>` blocks for the phone screens with `where="phone"`.

## Checks

mobile `check-types` and `jest` (baseline first; known failing suites listed in the env file);
unit tests for the reminder scheduling and the view models; one iOS simulator pass against a local
stack with its own PowerSync and S's demo seed: plan offline (network off), publish after
reconnecting, the right charts arrive on a second signed-in simulator or the same one as another
account, the local reminder fires. Screenshots of each screen, looked at.

## Done when

The simulator pass above works and is shown in screenshots; tests green against the baseline.
Update this package's Tracking row.
