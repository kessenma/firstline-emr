// apps/web/components/patient-chart/patient-dashboard/PatientInfoViewModel.tsx
import { Patient } from '@/db/schema/patients';
import { getAnonymizedName } from '@firstline/shared/patient-utils';
import { formatMrn } from '@firstline/shared/clinical';

export class PatientInfoViewModel {
    patient: Patient | null = null;

    constructor(patientData: Patient) {
        this.patient = patientData;
    }

    getPrimaryDetails() {
        return {
            patientName: getAnonymizedName(this.patient?.firstName, this.patient?.lastName),
            patientID: this.patient?.id,
            /** Padded record number ("000123"), or "" when the patient has none yet. */
            recordNumber: formatMrn(this.patient?.mrn),
        };
    }

    // History, allergies and medicines are not here: they are list rows, shown and edited by
    // the clinical-lists sections (the old text columns are server-kept summaries).
    getExpandedDetails() {
        return {
            gender: this.patient?.gender ?? undefined,
            genderPreference: this.patient?.genderPreference,
            firstName: this.patient?.firstName,
            lastName: this.patient?.lastName,
            telegramChatId: this.patient?.telegramChatId || "",
            bmi: this.patient?.bmi,
            // Typed height and weight, as entered with their unit (Q74).
            heightValue: this.patient?.heightValue ?? null,
            heightUnit: this.patient?.heightUnit ?? null,
            weightValue: this.patient?.weightValue ?? null,
            weightUnit: this.patient?.weightUnit ?? null,
            dob: this.patient?.dob || null,
            patientID: this.patient?.id,
            phone: this.patient?.phone,
            country: this.patient?.country,
            city: this.patient?.city,
            language: this.patient?.language,
            // The patient's month names in date fields (PR-Q25); null = the form's default.
            monthNames: this.patient?.monthNames ?? null,
            email: this.patient?.email,
            occupation: this.patient?.occupation,
            drinkCount: this.patient?.drinkCount,
            smokeCount: this.patient?.smokeCount,
            otherDrugs: this.patient?.otherDrugs,
            missionId: this.patient?.missionId || null,
            hospital: this.patient?.hospital || null,
        };
    }
}
