// apps/web/components/anesthesia-drugs/neededList.ts
//
// "Print or save the list" on a mission's drugs sheet (phase DR4): the rows ticked as needed,
// for whoever packs, as the lines of a page and as a CSV file. Pure: no state, no request.
//
// Every number in it was typed by a person and is written as its own digits. The one figure
// the app works out is "short by", and it is asked of the shared `shortBy` (D13): this file
// does no arithmetic of its own. Nothing is added up, over rows or anywhere, and the rows keep
// the order the server sent (by name). A number and its unit are in columns of their own.
// The list names no patient, no case and no author of a record: a name beside a value is the
// account that typed that value on this sheet.
//
// The file goes through the shared CSV writer, so a name that starts with "=", "+", "-" or "@"
// is never read as a formula by a spreadsheet. Its column titles and its word for "on site" are
// English in every language, as in the app's other CSV files: a file is data that is kept and
// opened elsewhere, and translated words are for what is drawn. The page itself is translated.
import { shortBy, type DrugSheetRowView, type OnSite } from "@firstline/shared/anesthesia";
import { toCsv, type CsvValue } from "@firstline/shared/csv";

/** The rows of the list: the ones a person ticked as needed, in the sheet's own order. */
export function neededRows<R extends Pick<DrugSheetRowView, "needed">>(rows: readonly R[]): R[] {
  return rows.filter((row) => row.needed);
}

/** The columns of the file, in order. */
export const NEEDED_CSV_HEADER = [
  "Drug",
  "Strength",
  "Count unit",
  "Needed number",
  "Needed note",
  "Needed typed by",
  "Needed typed at (UTC)",
  "On site",
  "On site number",
  "On site note",
  "On site typed by",
  "On site typed at (UTC)",
  "Short by",
  "Note",
] as const;

/** What was said about "on site", as the file writes it. */
const ON_SITE_IN_FILE: Record<OnSite, string> = { yes: "Yes", no: "No", not_known: "Not known" };

/** One needed row as a record of the file: what was typed, each number in a column of its own. */
export function neededCsvRecord(row: DrugSheetRowView): CsvValue[] {
  return [
    row.name,
    row.strength,
    row.amountUnit,
    row.neededAmount,
    row.neededNote,
    row.neededByName,
    row.neededAt,
    ON_SITE_IN_FILE[row.onSite],
    row.amount,
    row.amountNote,
    row.onSiteByName,
    row.onSiteAt,
    // The one figure the app works out, from the shared function. Empty where it gives nothing.
    shortBy(row),
    row.note,
  ];
}

/** The file: a header and one record per needed row. No line of totals. */
export function neededCsv(rows: readonly DrugSheetRowView[]): string {
  return toCsv([NEEDED_CSV_HEADER, ...neededRows(rows).map(neededCsvRecord)]);
}

/** A file name from the mission's name: letters and digits only, so nothing typed reaches the file system as it is. */
export function neededCsvFileName(missionName: string): string {
  const slug = missionName
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .toLowerCase();
  return `needed-drugs${slug ? `-${slug}` : ""}.csv`;
}
