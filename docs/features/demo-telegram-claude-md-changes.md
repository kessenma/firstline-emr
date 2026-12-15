# Demo, the patient's side: proposed changes to the agent guides

Agents do not edit `CLAUDE.md` files. The text below is for Kyle to paste, or to drop. Each entry
names the file, the place, and why. Kept next to [the plan](./demo-telegram-plan.md).

## After Phase 2B (the patient form)

### 1. `CLAUDE.md` (repo root), section "Demo server"

Add two bullets at the end of the list:

```markdown
- The demo's own routes live under `apps/web/app/api/demo/`. Each is listed in `DEMO_ONLY_ROUTES` (`apps/web/lib/demo/policy.ts`) and its handler starts with `if (!(await isDemo())) notFound();` (`demoOnlyRoutes.test.ts` fails otherwise). The proxy does not count them as a change, so one that writes calls `noteDemoWrite()` itself.
- A visitor can make a patient without Telegram: the card on the patient dashboard calls `POST /api/demo/intake` and opens the product's own form (`apps/web/lib/demo/intake.ts`; contract section 9). Such a patient's chat id starts with `demo-form-` and is not a number: never parse a chat id as a number, and never send to one that `isDemoFormChatId()` accepts. The demo's limits are in `apps/web/lib/demo/limits.ts`.
```

Why: both rules are enforced by tests, but an agent adding a demo route or touching chat ids
meets them only when a test fails.

### 2. `CLAUDE.md` (repo root), section "Telegram Bot & Patient Messaging", "Patient Intake Flow"

Add one line under the token table line:

```markdown
The form's route answers with four patient fields only (`intakeFormPatientView` in `apps/web/lib/intakeFormView.ts`) and a form is sent once: a second `POST` answers 409 (`intakeFormAlreadySent`). `formAnswers.test.ts` fails when an answer leaves the route without going through the view.
```

Why: the next change to the form's route should keep both.

### 3. `apps/web/components/patient-dashboard/CLAUDE.md`, section "Key Sub-views"

Add one line:

```markdown
- `components/demo/DemoPatientSideCard.tsx` — demo only ("Try the patient's side"); mounted once in `DashboardView.tsx`, renders nothing unless `useDemo()` says this is a demo
```

Why: the card sits in the dashboard's view but belongs to the demo.
