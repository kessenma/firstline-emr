// Form values for the web create-patient form when a saved draft is reopened.
import { dobToDateOnly, parsePatientPhone } from "@firstline/shared/patient-utils";

export interface DraftFormValues {
  firstName: string;
  lastName: string;
  dob: string; // YYYY-MM-DD (calendar date) or ""
  language: string;
  chiefComplaint: string;
  currentMeds: string;
  allergies: string;
  city: string;
  phone: { countryCode: string; phoneNumber: string };
  country: string;
  specialty: string;
  status: string;
  missionId: string;
  hospital: string;
}

export function draftToFormValues(draft: Record<string, any>, defaultSpecialty: string): DraftFormValues {
  return {
    firstName: draft.firstName || "",
    lastName: draft.lastName || "",
    // The draft API returns a timestamp ("1985-03-14T05:00:00.000Z"); the date field wants the
    // calendar date, taken without shifting the day in any time zone.
    dob: dobToDateOnly(draft.dob) ?? "",
    language: draft.language || "English",
    chiefComplaint: draft.chiefComplaint || "",
    currentMeds: draft.currentMeds || "",
    allergies: draft.allergies || "",
    city: draft.city || "",
    phone: parsePatientPhone(draft.phone) ?? { countryCode: "+972", phoneNumber: "" },
    country: draft.country || "",
    specialty: draft.specialties?.[0] || defaultSpecialty,
    status: draft.status || "Pre-Op / Not Cleared",
    missionId: draft.missionId || "",
    hospital: draft.hospital || "",
  };
}
