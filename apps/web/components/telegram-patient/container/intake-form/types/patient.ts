// apps/web/components/telegram-patient/container/intake-form/types/patient.ts
export interface PartialPatientFormData {
  id?: string;
  firstName?: string;
  lastName?: string;
  dob?: string;
  city?: string;
  phone?: { countryCode: string; phoneNumber: string };
  country?: string;
  genderPreference?: string;
  chiefComplaint?: string;
  medicationAnswer?: "" | "yes" | "no";
  medicationItems?: string[];
  allergyAnswer?: "" | "yes" | "none";
  allergyItems?: string[];
  createdAt?: Date;
  isPatientFields?: {
    isPatient: boolean;
    patientRelation?: string;
  };
  hasSubmittedInfo?: boolean;
  preferredLanguage?: string;
  telegramChatId?: string;
  /** The month names on the patient's record, from the form's GET (PR-Q25). */
  monthNames?: import("@firstline/shared/patient-utils").MonthNameSet | null;
  [key: string]: any;
}
