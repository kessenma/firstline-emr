// data/patientStatus.enum.ts
// The web's names for the stored status values. Which of them a patient may take is the
// patient's status set (@firstline/shared/patient statusSetFor; org-modules D5): surgical while
// the organization has surgery on, telehealth otherwise (usePatientStatusSet on the web).
import { ALL_PATIENT_STATUSES } from '@firstline/shared/patient';

export enum PatientStatusList {
    PRE_OP_NOT_CLEARED = 'Pre-Op / Not Cleared',
    PRE_OP_CLEARED = 'Pre-Op / Cleared',
    PERI_OP_IN_SURGERY = 'Peri-Op / In Surgery',
    POST_OP_IN_PATIENT = 'Post-Op / In-Patient',
    POST_OP_DISCHARGED = 'Post-Op / Discharged',
    NEW = 'New',
    IN_CARE = 'In care',
    FOLLOW_UP = 'Follow-up',
    CLOSED = 'Closed',
}

/** Every stored value, both sets. Pickers and filters offer the patient's set instead. */
export const PatientStatuses = ALL_PATIENT_STATUSES;
