# Demo: testing checklist

Kept next to [the plan](./demo-mode-plan.md). Each phase appends to it in its docs commit.

## Baseline before any change (15 Dec 2026, `main` at 72f3303)

| Check | Result |
| --- | --- |
| `pnpm check-types` in `apps/web` | 1 error, already there (`scripts/migrate-license-keys.ts`) |
| `pnpm test` in `apps/web` | 119 pass, 0 fail |
| `pnpm test` in `packages/shared` | 42 pass, 0 fail |

## Checked automatically

(each phase adds a table: what, how, result)

## For a person to check

(only what an agent can't: a real third-party account, wording, how it feels)

## Found along the way (not fixed)

(one line each, with the path)
