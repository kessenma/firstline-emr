# Reviewing a translation file

For the person who reads a file, and for whoever sends it and takes it back in.
The rules behind it: `docs/features/languages/contract.md` → The review file.

## For the reviewer

You get one file, `firstline-ar.csv` (Arabic) or `firstline-de.csv` (German). Open it in
Excel, Numbers, LibreOffice or Google Sheets. One row is one text of the app.

| Column | What to do |
|---|---|
| `english` | The text in the app. Read it. Do not change it. |
| `translation` | Read it, and correct it if it is wrong. This is your column. |
| `status` | Type `reviewed` when the translation is right. Type `question` when you are unsure. |
| `reviewer` | Your initials, or a name you are happy to see in a public place. |
| `reviewed_on` | The date. May stay empty. |
| `note` | What the text is for. If you are unsure, write why at the end, after `//`. |
| `where` | The screen the text is on, and the texts next to it. |
| `form` | Only for texts with a number: which numbers this row is for. |
| `previous` | An older translation of nearly the same text. A suggestion only. |
| `id`, `audience`, `safety` | Leave as they are. |

Please keep:

- `{name}`, `{count}` and other words in curly brackets, spelled exactly as in the English.
  The app puts a value there. You may move them inside the sentence.
- `#` in texts with a number. The app prints the number there.
- `<0>` and `</0>` around the same words as in the English.
- `\n`. It is a line break.
- Units, drug names and product names as written (`mg`, `Ketamine`, `Telegram`). The note
  lists them for each row.
- Numbers written with 0-9.

You may sort the sheet, hide columns, or delete rows you do not want to read. Rows you
leave alone stay as they are. Save the file as CSV when you are done:

- Excel: "CSV UTF-8 (Comma delimited)". Not plain "CSV": that loses Arabic letters.
- Numbers: File → Export To → CSV, text encoding "Unicode (UTF-8)".
- Google Sheets: File → Download → Comma-separated values.

## For whoever sends and takes back

```
node packages/shared/i18n-tools/cli.cjs export ar --only patient,safety --out ~/Desktop/firstline-ar.csv
node packages/shared/i18n-tools/cli.cjs import ar ~/Downloads/firstline-ar.csv --reviewer "A. B."
node packages/shared/i18n-tools/cli.cjs check
```

- `--only patient,safety` is the first file to send: what patients read, and texts where a
  wrong word can hurt (doses, orders, allergies, anesthesia, consent, sign-in, deleting).
- `import` prints what it took and what it did not, with the reason for each row. Rows it
  did not take are written next to the file as `…not-imported.csv`; nothing about them
  changes in the repository. Fix them with the reviewer and import that file again.
- `import --dry-run` shows the same report and writes nothing.
- Commit what `import` wrote: the review file, the catalog, `status.json`.
- Never edit `ar.csv`, `de.csv` or a catalog by hand. `check` fails when their shape is not
  the tool's.

## What happens to a returned file

| The spreadsheet or the reviewer did | The tool |
|---|---|
| Quoted every cell, changed line ends, kept or dropped the byte order mark, saved UTF-16 | Reads it the same |
| Used `;` or a tab between cells | Reads it the same |
| Added empty columns or empty lines | Ignores them |
| Added a column of their own | Leaves it out and says how many cells it held |
| Sorted the sheet, moved columns | Finds rows by `id`, columns by name |
| Deleted rows, or columns other than `id`, `translation`, `status` | Rows not in the file stay as they are |
| Pasted a row twice | Takes it once if both are the same; takes neither if they differ |
| Typed curly quotes, „…“, –, … in a translation | Keeps them as typed |
| Typed `Reviewed`, `OK`, `done`, `✓` in `status` | Reads them as `reviewed`; `?` as `question` |
| Typed another word in `status` | Does not take the row, and says so |
| Rewrote the date (`23.12.2026`, `12/23/2026`) | Reads it; a date with two readings becomes the day of the import |
| Pressed Enter inside a cell | Reads it as `\n` |
| Changed the `english` cell | Ignores the change (the `id` decides) and reports it |
| Changed or lost an `id` | Does not take the row |
| Dropped or misspelled `{name}`, broke a plural form, translated `mg` or `Telegram` | Does not take the row |
| Marked `reviewed` with an empty translation, or without a name | Does not take the row (`--reviewer` gives a name) |
| Edited a translation without marking it | Takes the text as a draft and counts it |
| Left an old draft where the repository has a reviewed text | Keeps the reviewed text and says so |
| Saved as plain "CSV" in an old code page | Refuses the whole file |
| A cell turned into `#NAME?` | Does not take the row |
| Sent the Arabic file to be imported as German | Takes nothing |

## Files in this folder

- `ar.csv`, `de.csv`: every row, written by the tool. The source of truth for translations.
- `ar.gone.csv`, `de.gone.csv` (only when needed): rows whose English text left the apps
  while they held a translation. If the text comes back, so does the row.
- `status.json`: counts per language and audience, and `draft` for each language.
