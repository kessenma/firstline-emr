// packages/shared/src/patient-dashboard/list-fields.ts
//
// The patient list: what every staff member sees about every patient, so they can find a
// patient and join the care team. Contact details (phone, email, Telegram id), date of birth
// and the clinical record (diagnosis, history, allergies, medicines) are not on it: they show
// only inside a chart the person may open (the chart rule, care-team/chart-access.ts).
//
// One set for every list: the web list routes and server-rendered dashboard, the patient
// search, and the phone's list queries. Change it here and nowhere else.

/** Patient fields on the list, as the API names them (camelCase). */
export const PATIENT_LIST_FIELDS = [
  'id',
  'firstName',
  'lastName',
  'status',
  'priority',
  'hospital',
  'specialties',
  'missionId',
  'careTeam',
  'dashboardNotes',
  'chiefComplaint',
  'triagedBy',
  'hasSpecialtyWithoutDoctors',
  'coordinatorId',
  'city',
  'country',
  'language',
  'genderPreference',
  'createdAt',
  'updatedAt',
] as const;

export type PatientListField = (typeof PATIENT_LIST_FIELDS)[number];

/**
 * Computed list fields: `hasTelegram` says whether the patient has a Telegram chat
 * (the chat itself, and its id, open with the chart).
 */
export const PATIENT_LIST_COMPUTED_FIELDS = ['hasTelegram'] as const;

export type PatientListComputedField = (typeof PATIENT_LIST_COMPUTED_FIELDS)[number];

/** Every key a list row carries. */
export const PATIENT_LIST_KEYS: readonly (PatientListField | PatientListComputedField)[] = [
  ...PATIENT_LIST_FIELDS,
  ...PATIENT_LIST_COMPUTED_FIELDS,
];

/**
 * The column of each list field, as the phone's local queries name it. They are the
 * database's columns and the sync rules' too, but for `specialties`: since the cutover a
 * patient's specialties are rows (`patient_specialties`), and the phone's queries give
 * the names under this key by a local join (patientSpecialtiesLocalSql below).
 */
export const PATIENT_LIST_COLUMNS: Readonly<Record<PatientListField, string>> = {
  id: 'id',
  firstName: 'first_name',
  lastName: 'last_name',
  status: 'status',
  priority: 'priority',
  hospital: 'hospital',
  specialties: 'specialties',
  missionId: 'mission_id',
  careTeam: 'care_team',
  dashboardNotes: 'dashboard_notes',
  chiefComplaint: 'chief_complaint',
  triagedBy: 'triaged_by',
  hasSpecialtyWithoutDoctors: 'has_specialty_without_clinicians',
  coordinatorId: 'coordinator_id',
  city: 'city',
  country: 'country',
  language: 'language',
  genderPreference: 'gender_preference',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
};

/**
 * The phone's local column that holds a pick of specialties made on that phone until it
 * is sent (JSON array text of names). The server never sends it: the row as the server
 * holds it replaces the phone's once the pick has been sent, and the column is empty
 * again. It is sent as the request field `specialties`.
 */
export const PATIENT_SPECIALTIES_PICK_COLUMN = 'specialties_pick';

/**
 * On the phone: a patient's specialties as JSON array text of names, or NULL for none,
 * for a row of `table` (`patients` or `patient_list`). A pick made on this phone and not
 * sent yet wins; else the names of the patient's rows, in their order.
 */
export function patientSpecialtiesLocalSql(table: 'patients' | 'patient_list'): string {
  return (
    `COALESCE(NULLIF(${table}.${PATIENT_SPECIALTIES_PICK_COLUMN}, ''), ` +
    `(SELECT CASE WHEN count(*) = 0 THEN NULL ELSE json_group_array(held.name) END FROM (` +
    `SELECT s.name AS name FROM patient_specialties h JOIN specialties s ON s.id = h.specialty_id ` +
    `WHERE h.patient_id = ${table}.id ORDER BY h.position, s.name) held))`
  );
}

/**
 * A SQL select list of the list columns, each prefixed with `alias.` when given, plus
 * `has_telegram` (1/0). For the phone's local queries over patientListRowsSql().
 */
export function patientListSelectSql(alias?: string): string {
  const p = alias ? `${alias}.` : '';
  const columns = PATIENT_LIST_FIELDS.map((field) => `${p}${PATIENT_LIST_COLUMNS[field]}`);
  columns.push(`${p}has_telegram`);
  return columns.join(', ');
}

/**
 * The phone's patient list as a table expression (use it as `FROM ${patientListRowsSql()} p`):
 * one row per patient with the list columns and `has_telegram`.
 *
 * A phone holds full chart rows (`patients`) only for the charts its person may open, and the
 * slim list row (`patient_list`, sync rule `org_reference`) of every patient. A held chart's
 * row wins: it carries edits made on this phone that haven't come back from the server yet.
 */
export function patientListRowsSql(): string {
  const columns = (table: 'patients' | 'patient_list') =>
    PATIENT_LIST_FIELDS.map((field) =>
      field === 'specialties'
        ? `${patientSpecialtiesLocalSql(table)} AS ${PATIENT_LIST_COLUMNS[field]}`
        : PATIENT_LIST_COLUMNS[field],
    ).join(', ');
  return (
    `(SELECT ${columns('patients')}, ` +
    `CASE WHEN telegram_chat_id IS NULL OR telegram_chat_id = '' THEN 0 ELSE 1 END AS has_telegram ` +
    `FROM patients ` +
    `UNION ALL ` +
    `SELECT ${columns('patient_list')}, has_telegram FROM patient_list ` +
    `WHERE id NOT IN (SELECT id FROM patients))`
  );
}

/** A list row: the list fields of a patient record, and nothing else. */
export function toPatientListRow<T extends Record<string, unknown>>(
  patient: T,
): Partial<Record<PatientListField | PatientListComputedField, unknown>> {
  const row: Partial<Record<PatientListField | PatientListComputedField, unknown>> = {};
  for (const field of PATIENT_LIST_FIELDS) {
    if (field in patient) row[field] = patient[field];
  }
  if ('hasTelegram' in patient) {
    row.hasTelegram = !!patient.hasTelegram;
  } else if ('telegramChatId' in patient) {
    row.hasTelegram = !!patient.telegramChatId;
  }
  return row;
}
