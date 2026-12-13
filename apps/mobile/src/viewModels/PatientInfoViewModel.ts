// apps/mobile/src/viewModels/PatientInfoViewModel.ts
import type { LegacyHistoryText, Patient } from '../types/patient';
import { getAnonymizedName } from '@firstline/shared/patient-utils';

export class PatientInfoViewModel {
    patient: Patient | null = null;

    constructor(patientData: Patient) {
        this.patient = patientData;
    }

    getPrimaryDetails() {
        return {
            patientName: getAnonymizedName(this.patient?.firstName, this.patient?.lastName),
            patientID: this.patient?.id,
        };
    }

    /**
     * The chart's patient fields. History, allergy and medicine lists are not here: they are rows
     * in patient_list_items. The return type still lists the old text fields (always undefined)
     * only until the Info tab's Phase 5 rewrite (P5-B); drop `& LegacyHistoryText` then.
     */
    getExpandedDetails() {
        const details = {
            gender: this.patient?.gender,
            genderPreference: this.patient?.gender,
            firstName: this.patient?.firstName,
            lastName: this.patient?.lastName,
            telegramChatId: this.patient?.telegramChatId || "",
            dob: this.patient?.dob || null,
            patientID: this.patient?.id,
            country: this.patient?.country,
            city: this.patient?.city,
            language: this.patient?.language,
            status: this.patient?.status,
            priority: this.patient?.priority,
            chiefComplaint: this.patient?.chiefComplaint,
            bmi: this.patient?.bmi,
            occupation: this.patient?.occupation,
            drinkCount: this.patient?.drinkCount,
            smokeCount: this.patient?.smokeCount,
            otherDrugs: this.patient?.otherDrugs,
            missionId: this.patient?.missionId || null,
        };
        return details as typeof details & LegacyHistoryText;
    }
}
