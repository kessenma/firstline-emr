// apps/web/components/demo/intakeSampleValues.ts
//
// One made-up person (lib/demo/intakeSamples.ts) as the values the patient
// form holds, in the form's own words for its choices: the country list and
// the doctor choices are translated lists, and a date of birth is kept the
// way the date field writes it.

import type { IntakeSample, IntakeSampleLanguage } from "@/lib/demo/intakeSamples";
import { SAMPLE_DOCTOR_CHOICES } from "@/lib/demo/intakeSamples";
import {
  getCountryOptions,
  translations,
} from "@/components/telegram-patient/container/intake-form/patient-form-translations";

/** What the allergies field stores for its "No allergies" choice, in every language. */
export const NO_ALLERGIES_VALUE = "No allergies";

export interface IntakeSampleFormValues {
  firstName: string;
  lastName: string;
  dob: string;
  city: string;
  phone: { countryCode: string; phoneNumber: string };
  country: string;
  genderPreference: string;
  chiefComplaint: string;
  currentMeds: string;
  allergies: string;
  preferredLanguage: string;
  isPatientFields: { isPatient: boolean; patientRelation: string };
}

/** "1988-03-14" as the start of that day here, the way the date field stores a pick. */
export function sampleDobValue(dob: string): string {
  const [year, month, day] = dob.split("-").map(Number);
  return new Date(year, month - 1, day).toISOString();
}

export function intakeSampleFormValues(
  sample: IntakeSample,
  language: IntakeSampleLanguage,
): IntakeSampleFormValues {
  const countries = getCountryOptions(language);
  const countryAt = getCountryOptions("English").indexOf(sample.country);
  const doctors = translations.genderPreference.options[language];
  return {
    firstName: sample.firstName,
    lastName: sample.lastName,
    dob: sampleDobValue(sample.dob),
    city: sample.city,
    phone: { ...sample.phone },
    country: countries[countryAt] ?? countries[0],
    genderPreference: doctors[SAMPLE_DOCTOR_CHOICES.indexOf(sample.doctor)] ?? doctors[0],
    chiefComplaint: sample.chiefComplaint,
    currentMeds: sample.currentMeds,
    allergies: sample.noAllergies ? NO_ALLERGIES_VALUE : sample.allergies,
    preferredLanguage: language,
    isPatientFields: {
      isPatient: sample.isPatient,
      patientRelation: sample.isPatient ? "" : sample.patientRelation,
    },
  };
}
