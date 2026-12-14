// apps/web/components/patient-chart/export/exportOptions.ts
// Sections and fields the PDF export can include. One list, used by the export dialog, the
// chart (defaults) and the printed view.
//
// History, allergies and medicines print from the list rows (their own sections), not from
// the old text fields on the patient row.

export const EXPORT_SECTION_KEYS = [
  'patient',
  'problems',
  'surgeries',
  'familyHistory',
  'allergies',
  'medicines',
  'specialties',
  'visits',
  'notes',
  'medOrders',
  'rxOrders',
  'telegram',
  'additional',
] as const;
export type ExportSectionKey = (typeof EXPORT_SECTION_KEYS)[number];

export const EXPORT_SECTION_LABELS: Record<ExportSectionKey, string> = {
  patient: 'Patient Details',
  problems: 'Problems',
  surgeries: 'Surgeries',
  familyHistory: 'Family History',
  allergies: 'Allergies',
  medicines: 'Medicines',
  specialties: 'Specialties',
  visits: 'Visits, Vitals & Labs',
  notes: 'Notes',
  medOrders: 'Medication Orders',
  rxOrders: 'Prescriptions',
  telegram: 'Telegram Messages',
  additional: 'Additional Details',
};

export const PATIENT_DETAIL_FIELD_KEYS = [
  'name', 'dob', 'phone', 'city', 'country', 'language', 'hospital', 'priority', 'status',
  'chiefComplaint', 'diagnosis', 'icd10', 'email',
] as const;

export const ADDITIONAL_FIELD_KEYS = [
  'genderPreference', 'previouslyRegistered', 'baselineAmbu', 'occupation', 'smokeCount',
  'drinkCount', 'otherDrugs', 'coordinatorId', 'triagedBy', 'careTeam',
] as const;

export const DEFAULT_EXPORT_SECTIONS: string[] = [...EXPORT_SECTION_KEYS];
export const DEFAULT_EXPORT_FIELDS: string[] = [...PATIENT_DETAIL_FIELD_KEYS, ...ADDITIONAL_FIELD_KEYS];

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  dob: 'DOB',
  phone: 'Phone',
  city: 'City',
  country: 'Country',
  language: 'Language',
  hospital: 'Hospital',
  priority: 'Priority',
  status: 'Status',
  chiefComplaint: 'Chief Complaint',
  diagnosis: 'Diagnosis',
  icd10: 'ICD10',
  email: 'Email',
  genderPreference: 'Gender Preference',
  previouslyRegistered: 'Previously Registered',
  baselineAmbu: 'Baseline Ambulatory',
  occupation: 'Occupation',
  smokeCount: 'Smoke Count',
  drinkCount: 'Drink Count',
  otherDrugs: 'Other Drugs',
  coordinatorId: 'Coordinator',
  triagedBy: 'Triaged By',
  careTeam: 'Care Team',
};

export const labelForExportField = (key: string) => FIELD_LABELS[key] || key;
