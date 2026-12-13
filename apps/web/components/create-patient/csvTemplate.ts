// The web CSV upload's template and the structural part of reading a file (header check,
// cells per row). Pure, so it can be tested; BulkPatientUploadCSV.tsx validates the values.
// The list columns and their rules come from @firstline/shared/clinical (formLists.ts), shared
// with the phone's CSV upload (apps/mobile/src/utils/csvParser.ts).

import { CSV_LIST_COLUMNS, CSV_OPTIONAL_LIST_COLUMNS } from "@firstline/shared/clinical";

/** Every column the template has, in its order. */
export const CSV_TEMPLATE_COLUMNS = [
  "firstName",
  "lastName",
  "dob",
  "gender",
  "language",
  "chiefComplaint",
  ...CSV_LIST_COLUMNS,
  "city",
  "country",
  "phoneCountryCode",
  "phoneNumber",
  "specialty",
] as const;

/**
 * Columns a file must have. The problems, surgeries and family history columns are optional,
 * so files made from the older template still load.
 */
export const CSV_HEADERS: readonly string[] = CSV_TEMPLATE_COLUMNS.filter(
  (c) => !(CSV_OPTIONAL_LIST_COLUMNS as readonly string[]).includes(c),
);

// Template with example data showing correct formats:
// - dob: YYYY-MM-DD format (ISO date)
// - gender: Male or Female
// - phoneCountryCode: include the + prefix (e.g., +1, +972)
// - phoneNumber: digits only, no spaces or dashes
// - country, language, specialty must match allowed enum values
// - problems, surgeries, familyHistory, currentMeds, allergies: several items in one cell
//   separated by ";" (each becomes one list row); empty for none; "No allergies" for no known
//   allergies; "None" for no medicines
export const TEMPLATE_DATA = `${CSV_TEMPLATE_COLUMNS.join(",")}
Ahmad,Hassan,1990-01-15,Male,Arabic,Knee pain after injury,Asthma,Appendectomy,Diabetes (father); Hypertension (mother),Ibuprofen; Paracetamol,Penicillin,Gaza City,Palestine - Gaza,+970,591234567,Orthopedic Trauma
Fatima,Ali,1985-06-20,Female,English,Chronic back pain,,,,None,No allergies,Ramallah,Palestine - West Bank,+970,598765432,Spine`;

/** One line's cells; commas inside double quotes stay in the cell. */
export function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * A file's rows as header → cell records, with their line number (header = 1). Throws with a
 * sentence for the person uploading when the header lacks a required column or a row has the
 * wrong number of cells.
 */
export function readCsvRecords(text: string): Array<{ rowNum: number; row: Record<string, string> }> {
  const lines = text.trim().split("\n");
  if (lines.length < 2) {
    throw new Error("CSV must have a header row and at least one data row");
  }

  const headers = lines[0].split(",").map((h) => h.trim());
  const missingHeaders = CSV_HEADERS.filter((h) => !headers.includes(h));
  if (missingHeaders.length > 0) {
    throw new Error(`Missing required columns: ${missingHeaders.join(", ")}`);
  }

  const records: Array<{ rowNum: number; row: Record<string, string> }> = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const values = parseCSVLine(line);
    if (values.length !== headers.length) {
      throw new Error(`Row ${i + 1} has ${values.length} columns, expected ${headers.length}`);
    }
    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = values[index];
    });
    records.push({ rowNum: i + 1, row });
  }
  return records;
}
