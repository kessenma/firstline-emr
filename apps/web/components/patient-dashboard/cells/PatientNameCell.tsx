// apps/web/components/patient-dashboard/cells/PatientNameCell.tsx
"use client"

import type React from "react"
import { getAnonymizedName } from "@firstline/shared/patient-utils"
import { LookFirstMark } from "@/components/medgemma/LookFirstMark"

interface PatientNameCellProps {
    firstName?: string
    lastName?: string
    /** With an id, MedGemma's "look first" mark (Beta) shows under the name when it applies. */
    patientId?: string
}

export const PatientNameCell: React.FC<PatientNameCellProps> = ({ firstName, lastName, patientId }) => {
    return (
        <span className="flex flex-col items-start gap-1">
            <span>{getAnonymizedName(firstName, lastName)}</span>
            <LookFirstMark patientId={patientId} />
        </span>
    )
}
