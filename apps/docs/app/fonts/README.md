Copies of `packages/shared/assets/fonts` (roles in `font-roles.json` there), placed by
`pnpm --filter @firstline/shared sync:fonts`. This app has no workspace dependency, so the
copy is how it gets them. Don't add or edit font files here: the sync deletes files no role
names, and `fontSync.test.ts` fails when a copy differs.
Kept in the repo so builds never download fonts. All are under the SIL Open Font License 1.1
(https://openfontlicense.org); each licence text sits next to its file.
