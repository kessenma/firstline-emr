// apps/web/components/patient-chart/chartPatientInfo.ts
//
// The chart's patient object (PatientInfo in PatientViewModelContext), built from the patient
// row the API returned. Pure, so it can be tested without the chart.
import { dobToLocalDate, parsePatientPhone } from "@firstline/shared/patient-utils";
import type { Patient } from "@/db/schema/patients";
import type { PatientInfo } from "./PatientViewModelContext";

export function chartPatientInfo(patientData: Patient, id: string): PatientInfo {
  return {
    patientName: `${patientData.firstName} ${patientData.lastName}`,
    city: patientData.city || "",
    country: patientData.country || "",
    language: patientData.language || "",
    gender: patientData.gender || "",
    // Local midnight of the stored calendar date: new Date(dob) is the day before west of UTC.
    // No date of birth (or one that cannot be read) stays null: never a made-up date.
    dob: dobToLocalDate(patientData.dob),
    phone: {
      countryCode: parsePatientPhone(patientData.phone)?.countryCode || "",
      phoneNumber: parsePatientPhone(patientData.phone)?.phoneNumber || "",
    },
    patientID: id,
    telegramChatId: patientData.telegramChatId || "",
    doctorEmail: patientData.careTeam?.find(m => m.isLead && m.role === "surgeon")?.email,
    missionId: patientData.missionId || undefined,
    leadSurgeon: (() => {
      const lead = patientData.careTeam?.find(m => m.isLead && m.role === "surgeon");
      return lead ? { userId: lead.userId, firstName: lead.firstName, lastName: lead.lastName, email: lead.email } : null;
    })(),
  };
}
