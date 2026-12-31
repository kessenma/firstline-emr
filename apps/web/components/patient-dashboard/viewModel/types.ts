// apps/web/components/patient-dashboard/viewModel/types.tsx
import type { Patient } from "@/db/schema/patients";
import type { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum";
import type { PatientListField } from "@firstline/shared/patient-dashboard";

/**
 * A patient as the list shows it: the shared list fields only
 * (PATIENT_LIST_FIELDS). Contact details, date of birth and the clinical record
 * open with the chart.
 */
export type PatientListPatient = Pick<Patient, PatientListField> & {
  /** Whether the patient has a Telegram chat. */
  hasTelegram: boolean;
};

// Common types used across the view model
export type PatientWithMessages = PatientListPatient & {
  unreadMessages: number;
};

export type ArchiveFilterType =
  | "active"
  | "discharged"
  | "both"
  | "followups"
  | "unassigned";

export type LoadingStates = Record<string, string | boolean>;

export interface SpecialtyChangeParams {
  patientId: string;
  /** One name, or the patient's whole list (the narrow-screen drawer's Done). */
  specialty: DoctorSpecialtyList | DoctorSpecialtyList[];
}

export interface StatusChangeParams {
  id: string;
  data: any;
}
