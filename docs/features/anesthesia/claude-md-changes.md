# Proposed wording for the agent guides (not applied)

Workers on the anesthesia record may not edit `CLAUDE.md` or `AGENTS.md`. These are the lines
they asked for. Kyle decides whether each goes in, and where.

| Guide | Proposed line | From |
| --- | --- | --- |
| Phone UI guide (`apps/mobile/src/components/ui/CLAUDE.md`) | A React Native `Modal` needs its own `SafeAreaProvider`. Do not use `DialogTitle` or `DialogDescription` until their line height is fixed (a multiplier is used as points, so text clips). | Prototype package |
| PowerSync guide | A table may be in the sync rules before the phone declares it only while it is listed in `SYNCED_AHEAD_OF_THE_PHONE` in `apps/mobile/src/services/powersync/__tests__/uploadRoutes.test.ts`. | Server package |
| Admin dashboard guide | A new section needs `AdminSectionId` and `ADMIN_SECTIONS` in shared, `sectionRegistry.ts`, a rule per route in `lib/demo/policy.ts`, and `lib/demo/adminSections.ts` if the demo blocks it. | Server package |
| Backups guide | Server-only tables go in `lib/backup/tables.ts`. `org_feature_flags` is never backed up. | Server package |
| Docs guide (`apps/docs/CLAUDE.md`) | Add `components/beta.tsx` to the layout table. A feature marked Beta in the app opens its pages with `<BetaNote />`, ends sidebar titles in "(beta)", and explains Beta only on `/admin/beta-features/`. | Docs package |
