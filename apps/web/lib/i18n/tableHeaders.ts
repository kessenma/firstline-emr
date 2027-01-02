// apps/web/lib/i18n/tableHeaders.ts
//
// The headers of the web's tables in the reader's language.
//
// A table's columns are a list of constants (`{ key: "email", header: "Email" }`) that the
// build-time marker does not reach, so every header text is marked here with `msg()` and the
// two places that draw a header (components/ui/Table) ask shownHeader(). The column keeps its
// English header: a CSV export, a column's key and the short form of a folded column read it.
// `tableHeaders.test.ts` reads the code and fails when a table gains a header that is not
// marked here. A header that is not marked is drawn as it is.
import { msg, t, type MessageDescriptor } from "@firstline/shared/i18n";

const MARKED: readonly MessageDescriptor[] = [
  msg("Account Type"),
  msg("Actions"),
  msg("Active Intake"),
  msg("Allergies"),
  msg("App Section"),
  msg("App Version"),
  msg("Approval Date"),
  msg("Attempts"),
  msg("Category"),
  msg("Changes"),
  msg("City"),
  msg("Clinician Specialty"),
  msg("Code"),
  msg("Confirmation Message"),
  msg("Conflicting Clinicians"),
  msg("Country"),
  msg("Created"),
  msg("Created At"),
  msg("Created By"),
  msg("Created Date"),
  msg("Current Value"),
  msg("D&T"),
  msg("Date"),
  msg("Denial Date"),
  msg("Detected"),
  msg("Device"),
  msg("Diagnosis"),
  msg("DOB"),
  msg("Dosage"),
  msg("Dr"),
  msg("Dr. ID"),
  msg("Email"),
  msg("Email Sent"),
  msg("End Date"),
  msg("Environment"),
  msg("Field"),
  msg("First Name"),
  msg("Follow-up Emails"),
  msg("Follow-Up Sent At"),
  msg("Frequency"),
  msg("Gender"),
  msg("Hospital"),
  msg("Intake Message"),
  msg("Language"),
  msg("Last Name"),
  msg("Medical License"),
  msg("Medicine Name"),
  msg("Members"),
  msg("Message"),
  msg("Method"),
  msg("Mission"),
  msg("Mission Name"),
  msg("Mode"),
  msg("Name"),
  msg("Notification Type"),
  msg("On this mission's sheet"),
  msg("Operation"),
  msg("P. ID"),
  msg("P. Phone"),
  msg("Patient"),
  msg("Phone"),
  msg("Phone #"),
  msg("Platform"),
  msg("Quantity"),
  msg("Queued"),
  msg("Read"),
  msg("Recipients"),
  msg("Record ID"),
  msg("Requested"),
  msg("Requested Value"),
  msg("Source"),
  msg("Specialty"),
  msg("Start Date"),
  msg("Status"),
  msg("Synced"),
  msg("Table"),
  msg("Telegram Chat ID"),
  msg("Title"),
  msg("Type"),
  msg("Updated At"),
  msg("Updated By"),
  msg("User"),
  msg("User ID"),
  msg("User Type"),
  msg("Version"),
  // came with main 4ad3adcf (med orders CSV and table, notifications table)
  msg("Medication"),
  msg("Order date"),
  msg("Patient ID"),
  msg("Patient phone"),
  msg("Clinician ID"),
  msg("Clinician"),
  msg("Recipient"),
];

const MARKED_HEADERS: ReadonlySet<string> = new Set(MARKED.map((m) => m.message));

/** True when the text is one of the marked headers. For the test. */
export function isMarkedHeader(text: string): boolean {
  return MARKED_HEADERS.has(text);
}

/** A column header in the reader's language; anything that is not a marked header as given. */
export function shownHeader(text: string): string {
  return MARKED_HEADERS.has(text) ? t(text) : text;
}
