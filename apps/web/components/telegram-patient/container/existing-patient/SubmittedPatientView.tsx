// apps/web/components/telegram-patient/container/existing-patient/SubmittedPatientView.tsx
"use client"

import { CopyButton } from "@/components/ui/CopyButton"
import { Clinical } from "@firstline/shared/i18n/react"
import { type LanguageString, translations } from "./../intake-form/patient-form-translations"

type SubmittedPatientViewProps = {
    telegramChatId: string
    patientId: string
    patientData: {
        firstName?: string
        lastName?: string
    }
    language: LanguageString
}

export function SubmittedPatientView({ patientId, patientData, language }: SubmittedPatientViewProps) {
    return (
        <>
            <p className="text-center text-lg">{translations.submittedMessage[language]}</p>

            {/* Patient ID Section with Copy Button. The label is English in every language, so
                the line is held left to right whole; the record id is a code. */}
            <div className="flex items-center justify-center space-x-2 mt-2" dir="ltr">
                <p className="text-lg font-semibold text-muted-foreground">
                    Patient ID: <span className="text-foreground"><Clinical>{patientId}</Clinical></span>
                </p>
                <CopyButton 
                    textToCopy={patientId}
                    label="Patient ID"
                    variant="ghost"
                    size="sm"
                    className="p-1 hover:text-accent"
                />
            </div>

            {/* Show Patient Name if available. English label, line held left to right. The
                name stays a plain value of the sentence: the staff-language marker reads
                "Name: {firstName} {lastName}" as one text. */}
            {patientData?.firstName && patientData?.lastName && (
                <p className="text-center text-lg font-medium text-muted-foreground" dir="ltr">
                    Name: {patientData.firstName} {patientData.lastName}
                </p>
            )}
        </>
    )
}