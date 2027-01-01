// apps/web/lib/i18n/labels.ts
//
// Words for stored values, and for labels that live in lists of constants which the build-time
// marker does not reach (docs/features/languages/contract.md → How a string is marked).
//
// The stored value never changes: a status is saved, sent and compared as "Pre-Op / Cleared",
// a visit class as "AMB". These functions only choose the word that is drawn. The lists
// themselves (many are shared with the phone) stay plain English text.
//
// Every English text is marked here with `msg()`, so the list of texts has a row for it.
// `labels.test.ts` fails when one of the lists gains a word that is not marked here.
// A text that is not marked (a lab test's own name, a value from another server) is drawn as
// it is, and never read as a message.
import { getLanguage, msg, t, type MessageDescriptor } from "@firstline/shared/i18n";
import { KIND_COPY, type KindCopy, type ListItemKind } from "@firstline/shared/clinical";

/** Contexts tell apart the same English word with another meaning ("Home" a place of a visit, "Active" patients). */
export const LIST_CONTEXT = "patient list";
export const CHART_LIST_CONTEXT = "chart list";
export const SEVERITY_CONTEXT = "severity";
export const VISIT_CONTEXT = "visit";
export const MISSION_CONTEXT = "mission";

const MARKED: readonly MessageDescriptor[] = [
  // account types as people read them (accountTypeWord)
  msg("Clinician"),
  msg("Triage"),
  msg("Admin"),
  msg("Nurse"),
  msg("Coordinator"),
  // patient status and priority (stored values)
  msg("Pre-Op / Not Cleared"),
  msg("Pre-Op / Cleared"),
  msg("Peri-Op / In Surgery"),
  msg("Post-Op / In-Patient"),
  msg("Post-Op / Discharged"),
  msg("Not Selected"),
  msg("Routine"),
  msg("Moderate"),
  msg("Urgent"),
  msg("Emergency"),
  // patient list: which patients, whose cases
  msg("Active", { context: "patient list" }),
  msg("Discharged", { context: "patient list" }),
  msg("All Patients", { context: "patient list" }),
  msg("My Cases", { context: "patient list" }),
  msg("I'm Lead", { context: "patient list" }),
  msg("All", { context: "patient list" }),
  // chart lists (KIND_COPY)
  msg("Problems", { context: "chart list" }),
  msg("problem", { context: "chart list" }),
  msg("Problem", { context: "chart list" }),
  msg("e.g. Type 2 diabetes", { context: "chart list" }),
  msg("No problems recorded.", { context: "chart list" }),
  msg("Resolved", { context: "chart list" }),
  msg("Mark resolved", { context: "chart list" }),
  msg("Mark active", { context: "chart list" }),
  msg("Onset", { context: "chart list" }),
  msg("Surgeries", { context: "chart list" }),
  msg("surgery", { context: "chart list" }),
  msg("Surgery", { context: "chart list" }),
  msg("e.g. Appendectomy", { context: "chart list" }),
  msg("No surgeries recorded.", { context: "chart list" }),
  msg("Inactive", { context: "chart list" }),
  msg("Mark inactive", { context: "chart list" }),
  msg("Date", { context: "chart list" }),
  msg("Family history", { context: "chart list" }),
  msg("family history", { context: "chart list" }),
  msg("Condition", { context: "chart list" }),
  msg("e.g. Heart disease", { context: "chart list" }),
  msg("No family history recorded.", { context: "chart list" }),
  msg("Allergies", { context: "chart list" }),
  msg("allergy", { context: "chart list" }),
  msg("Allergy", { context: "chart list" }),
  msg("e.g. Penicillin", { context: "chart list" }),
  msg("No allergies recorded. Ask the patient and record the answer.", { context: "chart list" }),
  msg("Medicines", { context: "chart list" }),
  msg("medicine", { context: "chart list" }),
  msg("Medicine", { context: "chart list" }),
  msg("e.g. Metformin", { context: "chart list" }),
  msg("No current medicines recorded.", { context: "chart list" }),
  msg("Previous medicines", { context: "chart list" }),
  msg("Mark stopped", { context: "chart list" }),
  msg("Mark current", { context: "chart list" }),
  msg("Started", { context: "chart list" }),
  msg("Stopped", { context: "chart list" }),
  // allergy severity, and where a list row came from
  msg("Mild", { context: "severity" }),
  msg("Moderate", { context: "severity" }),
  msg("Severe", { context: "severity" }),
  msg("From old record"),
  msg("From patient"),
  msg("Imported"),
  // visits: where, and how far along
  msg("In person", { context: "visit" }),
  msg("Video", { context: "visit" }),
  msg("Home", { context: "visit" }),
  msg("Field", { context: "visit" }),
  msg("Planned", { context: "visit" }),
  msg("In progress", { context: "visit" }),
  msg("Finished", { context: "visit" }),
  msg("Cancelled", { context: "visit" }),
  msg("Removed", { context: "visit" }),
  // vital signs by their stored name
  msg("Temperature"),
  msg("Pulse"),
  msg("Respiration"),
  msg("Blood pressure"),
  msg("Height"),
  msg("Weight"),
  // vital signs, short, on a visit's line; the two parts of a blood pressure
  msg("Temp"),
  msg("Resp"),
  msg("BP"),
  msg("Systolic"),
  msg("Diastolic"),
  // the built-in lab tests whose name is a word (PRE_OP_LABS); abbreviations stay as they are
  msg("Albumin"),
  msg("Total protein"),
  msg("Hemoglobin"),
  msg("Hematocrit"),
  msg("Platelets"),
  msg("Alk phos"),
  msg("Type and screen"),
  msg("Urinalysis"),
  msg("COVID-19 test"),
  // the export box's warning (ExportChartDialog)
  msg("The file holds patient data. Keep it as safe as a paper chart, share it only with people caring for this patient, and delete it when you are done."),
  // what a FHIR export leaves out (lib/fhir/export/leavesOut.ts)
  msg("The file leaves out photos and other media, Telegram messages, video calls, staff chat and draft notes."),
  // the language a patient speaks, by its stored name (ALL_PATIENT_LANGUAGES)
  msg("English"),
  msg("Arabic"),
  msg("Farsi"),
  msg("Pashto"),
  msg("Turkish"),
  msg("Urdu"),
  msg("Spanish"),
  msg("French"),
  msg("German"),
  // the parts and fields of a chart export: the export box and the printed chart's headings
  // (components/patient-chart/export/exportOptions.ts)
  msg("Patient Details"),
  msg("Problems"),
  msg("Surgeries"),
  msg("Family History"),
  msg("Allergies"),
  msg("Medicines"),
  msg("Specialties"),
  msg("Visits, Vitals & Labs"),
  msg("Notes"),
  msg("Medication Orders"),
  msg("Prescriptions"),
  msg("Telegram Messages"),
  msg("Additional Details"),
  msg("Name"),
  msg("DOB"),
  msg("Phone"),
  msg("City"),
  msg("Country"),
  msg("Language"),
  msg("Hospital"),
  msg("Priority"),
  msg("Status"),
  msg("Chief Complaint"),
  msg("Diagnosis"),
  msg("ICD10"),
  msg("Email"),
  msg("Gender Preference"),
  msg("Previously Registered"),
  msg("Baseline Ambulatory"),
  msg("Occupation"),
  msg("Smoke Count"),
  msg("Drink Count"),
  msg("Other Drugs"),
  msg("Triaged By"),
  msg("Care Team"),
  // a finished note on the printed chart: its title, its headings and the transcript's first
  // line (lib/fhir/notes/renderText.ts). The text a FHIR file carries stays English.
  msg("Procedure note"),
  msg("SOAP note"),
  msg("Brief note"),
  msg("Triage note"),
  msg("Patient call transcript"),
  msg("Note"),
  msg("Procedure"),
  msg("Attending physician"),
  msg("ICD-10 codes"),
  msg("CPT codes"),
  msg("Plan"),
  msg("Subjective"),
  msg("Objective"),
  msg("Assessment"),
  msg("Triage details"),
  msg("Warning"),
  msg("Call"),
  msg("Clinician's summary"),
  msg("Transcript"),
  msg("Machine transcript of a video call. Not reviewed by a clinician."),
  // the admin dashboard: its groups (shared/admin, ADMIN_CATEGORY_LABELS) and the titles of
  // its sections (components/adminDashboard/sectionRegistry.ts)
  msg("User Management"),
  msg("Notifications"),
  msg("Clinical Operations"),
  msg("Patient Intake"),
  msg("Organization"),
  msg("Missions"),
  msg("Analytics & Statistics"),
  msg("System Tools"),
  msg("Feedback"),
  msg("New Signups"),
  msg("Existing Clinicians & Triage"),
  msg("Denied Clinicians & Triage"),
  msg("Profile Update Requests"),
  msg("Admin Management"),
  msg("Password Reset"),
  msg("Staff Telegram Bot"),
  msg("Medical Orders"),
  msg("Care Team Conflicts"),
  msg("Chart Access Record"),
  msg("Telegram Bot Settings"),
  msg("Organization Profile"),
  msg("Privacy Settings"),
  msg("Legal Documents"),
  msg("Beta Features"),
  msg("Missions Management"),
  msg("Mission Join Requests"),
  msg("Statistics"),
  msg("Analytics Dashboard"),
  msg("Server Setup"),
  msg("PowerSync Service"),
  msg("Translation Service"),
  msg("Media Storage"),
  msg("Clear Test Data"),
  msg("Database Backups"),
  msg("Data Exchange"),
  msg("Verify Auth Migration"),
  msg("User Feedback"),
  // an account type's short name and what it does (shared/theme/role-icons.ts, ROLE_THEMES)
  msg("Evacuation"),
  msg("Staff"),
  msg("Medical consultation and diagnosis"),
  msg("Patient intake and prioritization"),
  msg("System administration and user management"),
  msg("Patient care and vitals"),
  msg("Care coordination and scheduling"),
  msg("Emergency evacuation coordination"),
  msg("Firstline user"),
  // how far along a mission is (stored in small letters)
  msg("planned", { context: "mission" }),
  msg("active", { context: "mission" }),
  msg("completed", { context: "mission" }),
  // the create-patient page (app/create-patient/page.jsx, a file the text tool does not
  // read) and the two extra fields of its history lists (CreatePatientForm, HISTORY_LISTS)
  msg("Create New Patient"),
  msg("Single Patient"),
  msg("Bulk Upload"),
  msg("Drafts"),
  msg("Date (optional)"),
  msg("Relation (optional)"),
  msg("Relation, e.g. Mother"),
  // the button of a setup checklist step, as the server names it (lib/admin/setupChecklist.ts)
  msg("How to"),
  msg("Open"),
  msg("Check"),
  msg("Set up"),
  msg("Choose"),
  // the mark of a beta feature, and the anesthesia record's own mark and sentence (shared/beta-features)
  msg("Beta"),
  msg("In review"),
  msg("Built from research. Not yet reviewed by an anesthesiologist."),
  // my cases: a person's place on a case and what a case still needs
  // (components/my-cases/caseListView.ts, ROLE_WORDS and GAP_WORDS; "Nurse" is above)
  msg("Surgeon"),
  msg("Assistant"),
  msg("Anesthesia"),
  msg("Anesthesia supervisor"),
  msg("a surgeon"),
  msg("an assistant"),
  msg("anesthesia"),
];

const keyOf = (text: string, context?: string) => (context ? `${context}\u241f${text}` : text);
const MARKED_KEYS: ReadonlySet<string> = new Set(MARKED.map((m) => keyOf(m.message, m.context)));

/** True when the text (in that context) is one of the marked labels. For the test. */
export function isMarkedLabel(text: string, context?: string): boolean {
  return MARKED_KEYS.has(keyOf(text, context));
}

/**
 * A label from one of the lists, in the reader's language. Anything else comes back as given:
 * data is never looked up as a message.
 */
export function shown(text: string, context?: string): string;
export function shown(text: string | null | undefined, context?: string): string | null;
export function shown(text: string | null | undefined, context?: string): string | null {
  if (text === null || text === undefined) return null;
  if (!MARKED_KEYS.has(keyOf(text, context))) return text;
  return t(text, undefined, context ? { context } : undefined);
}

/** A stored patient status ("Pre-Op / Cleared") as the reader's words. */
export const patientStatusLabel = (stored: string): string => shown(stored);

/** A stored patient priority ("Urgent", "Not Selected") as the reader's words. */
export const priorityLabel = (stored: string): string => shown(stored);

/**
 * The language a patient speaks ("Arabic") as the reader's word. The stored name is what the
 * patient pages and the bot read: it is never changed. A name outside the list (typed by
 * hand, imported) is drawn as it is.
 */
export const patientLanguageLabel = (stored: string | null | undefined): string | null => shown(stored);

/** A mission's stored status ("planned", "active", "completed") as the reader's word. */
export const missionStatusLabel = (stored: string): string => shown(stored, MISSION_CONTEXT);

/** A stored account type as the reader's word; pass what `accountTypeWord()` gave. */
export const accountTypeLabel = (word: string): string => shown(word);

/**
 * "Remove this allergy?": one whole sentence for each kind of chart list. German needs the
 * article with the noun and Arabic its gender, so the noun is not put into a shared sentence.
 * labels.test.ts holds each to `Remove this ${KIND_COPY[kind].noun}?`.
 */
export const REMOVE_ITEM_TITLES: Record<ListItemKind, MessageDescriptor> = {
  problem: msg("Remove this problem?"),
  surgery: msg("Remove this surgery?"),
  family_history: msg("Remove this family history?"),
  allergy: msg("Remove this allergy?"),
  medication: msg("Remove this medicine?"),
};

/** The title of the box that asks before a chart list entry is removed. */
export function removeItemTitle(kind: ListItemKind): string {
  return t(REMOVE_ITEM_TITLES[kind]);
}

/** "Add another problem": one whole sentence per kind, so that each language can agree its words. */
export const ADD_ANOTHER_LABELS: Record<ListItemKind, MessageDescriptor> = {
  problem: msg("Add another problem"),
  surgery: msg("Add another surgery"),
  family_history: msg("Add another family history"),
  allergy: msg("Add another allergy"),
  medication: msg("Add another medicine"),
};

export function addAnotherLabel(kind: ListItemKind): string {
  return t(ADD_ANOTHER_LABELS[kind]);
}

const kindCopies = new Map<string, KindCopy>();

/**
 * The words of one chart list (KIND_COPY) in the reader's language. One object per language
 * and kind, so a component that keeps it in a dependency list sees the same object again.
 */
export function shownKindCopy(kind: ListItemKind): KindCopy {
  const lang = getLanguage();
  if (lang === "en") return KIND_COPY[kind];
  const key = `${lang}:${kind}`;
  let copy = kindCopies.get(key);
  if (!copy) {
    const source = KIND_COPY[kind];
    const word = (text: string) => shown(text, CHART_LIST_CONTEXT);
    copy = {
      title: word(source.title),
      noun: word(source.noun),
      textLabel: word(source.textLabel),
      textPlaceholder: word(source.textPlaceholder),
      empty: word(source.empty),
      inactiveTitle: word(source.inactiveTitle),
      markInactive: word(source.markInactive),
      markActive: word(source.markActive),
      startDateLabel: source.startDateLabel === null ? null : word(source.startDateLabel),
      endDateLabel: source.endDateLabel === null ? null : word(source.endDateLabel),
    };
    kindCopies.set(key, copy);
  }
  return copy;
}
