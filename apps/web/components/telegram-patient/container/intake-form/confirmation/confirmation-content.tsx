// apps/web/components/telegram-patient/container/intake-form/confirmation/confirmation-content.tsx
"use client"

// The last step of the intake form: the organization's patient agreement in
// the patient's language (or English with a note), and its checkboxes. What
// was shown and ticked is sent with the form and recorded (patient_consents).

import { useEffect, useState } from "react"
import { CircleLoader } from "react-spinners"
import {
    LANGUAGE_TAGS,
    RTL_LANGUAGES,
    withOrg,
    type PublishedLegalDocument,
} from "@firstline/shared/org"
import { Clinical } from "@firstline/shared/i18n/react"
import { DirectionProvider } from "@radix-ui/react-direction"
import { patientDirection, URDU_LINE_ROOM } from "@/components/telegram-patient/patientDirection"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { confirmationModal } from "./confirmation-drawer-translations"
import { ScrollArea } from "@/components/ui/scroll-area"
import { LegalDocumentContent } from "@/components/legal/LegalDocumentView"
import { OrgLogo } from "@/components/org/OrgLogo"
import { useOrg } from "@/components/org/OrgProvider"
import { notAvailableText, privacyLinkText } from "@/components/org/legalTranslations"
import type { LanguageString } from "@/components/telegram-patient/container/intake-form/patient-form-translations"
import { MachineTranslationLine } from "@/components/telegram-patient/MachineTranslationLine";

type PatientName = {
    firstName: string
    lastName: string
}

/** What the patient agreed to, sent with the intake form. */
export type IntakeConsent = {
    versionId: string | null
    language: string
    checked: string[]
}

type ConfirmationContentProps = {
    patientId: string
    patientName: PatientName
    onClose: () => void
    submittingFromNoSession: boolean
    setSubmittingFromNoSession: (value: boolean) => void
    submit: (consent: IntakeConsent) => Promise<void>
    language: LanguageString
}

const ConfirmationContent = ({
                                 patientId,
                                 patientName,
                                 onClose,
                                 submittingFromNoSession,
                                 submit,
                                 language,
                             }: ConfirmationContentProps) => {
    const org = useOrg()
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [agreement, setAgreement] = useState<PublishedLegalDocument | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [checked, setChecked] = useState<string[]>([])

    useEffect(() => {
        let cancelled = false
        setAgreement(null)
        setLoadError(false)
        setChecked([])
        fetch(`/api/org/legal/patient_agreement?lang=${encodeURIComponent(language)}`)
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
            .then((doc: PublishedLegalDocument) => {
                if (!cancelled) setAgreement(doc)
            })
            .catch(() => {
                if (!cancelled) setLoadError(true)
            })
        return () => {
            cancelled = true
        }
    }, [language])

    const allChecked =
        !!agreement && agreement.checkboxes.every((c) => !c.required || checked.includes(c.key))

    const toggle = (key: string, on: boolean) =>
        setChecked((prev) => (on ? [...prev.filter((k) => k !== key), key] : prev.filter((k) => k !== key)))

    const handleSubmit = async () => {
        if (!agreement || !allChecked) {
            alert(confirmationModal.agreeToTerms[language])
            return
        }
        setIsSubmitting(true)
        try {
            await submit({ versionId: agreement.versionId, language: agreement.language, checked })
            setTimeout(() => {
                onClose()
            }, 500)
        } catch (error) {
            console.error("Error submitting form:", error)
            setIsSubmitting(false)
        }
    }

    const docDir = agreement && RTL_LANGUAGES.includes(agreement.language) ? "rtl" : "ltr"
    const { dir: patientDir, lang: patientLang } = patientDirection(language)

    return (
        // The drawer is drawn outside the form's box, so it carries the patient's direction
        // itself; the document and its boxes keep the document's own (docDir).
        <DirectionProvider dir={patientDir}>
        <div className={`w-full h-full flex flex-col transition-all duration-1000 ${URDU_LINE_ROOM}`} dir={patientDir} lang={patientLang}>
            {submittingFromNoSession ? (
                <div className="flex flex-col h-full">
                    <div className="flex justify-center p-4">
                        <OrgLogo size={64} />
                    </div>

                    <div className="px-6 py-4 bg-muted">
                        <h2 className="text-xl text-center text-primary font-semibold" dir={docDir}>
                            {agreement?.content.title ?? ""}
                        </h2>
                    </div>

                    {isSubmitting || (!agreement && !loadError) ? (
                        <div className="flex flex-col items-center justify-center p-12 gap-4">
                            <CircleLoader color="var(--org-secondary, hsl(var(--border-strong)))" size={60} />
                            {isSubmitting && <p className="text-primary font-medium text-center"><bdi>{"Submitting..."}</bdi></p>}
                        </div>
                    ) : loadError || !agreement ? (
                        <div className="p-6 text-center text-destructive">
                            {/* English in every language: one run in its own direction. */}
                            <bdi>Could not load the registration terms. Please check your connection and try again.</bdi>
                        </div>
                    ) : (
                        <>
                            <ScrollArea className="flex-1 overflow-y-auto">
                                <div className="p-6 flex flex-col gap-6">
                                    {agreement.language !== agreement.requestedLanguage && (
                                        <p
                                            className="rounded-lg border p-3 text-sm text-muted-foreground"
                                            dir={patientDir}
                                            lang={LANGUAGE_TAGS[agreement.requestedLanguage]}
                                        >
                                            {notAvailableText(agreement.requestedLanguage)}
                                        </p>
                                    )}

                                    {/* Consent on a machine-written text (Q17): the line stands next to it. */}
                                    {agreement.draftText && <MachineTranslationLine language={agreement.language} />}

                                    <LegalDocumentContent
                                        document={agreement.content}
                                        dir={docDir}
                                        lang={LANGUAGE_TAGS[agreement.language]}
                                    />

                                    <div className="flex flex-col gap-4 mt-6" dir={docDir} lang={LANGUAGE_TAGS[agreement.language]}>
                                        {agreement.checkboxes.map((c) => (
                                            <div key={c.key} className="flex items-start gap-3">
                                                <Checkbox
                                                    id={`consent-${c.key}`}
                                                    checked={checked.includes(c.key)}
                                                    onCheckedChange={(v) => toggle(c.key, v === true)}
                                                />
                                                <Label
                                                    htmlFor={`consent-${c.key}`}
                                                    className="text-sm text-foreground font-normal whitespace-pre-line"
                                                >
                                                    {c.text}
                                                </Label>
                                            </div>
                                        ))}
                                    </div>

                                    <p className="text-sm" dir={patientDir}>
                                        <a
                                            href={`/patient-privacy?lang=${encodeURIComponent(language)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-primary underline"
                                        >
                                            {privacyLinkText(language)}
                                        </a>
                                    </p>
                                </div>
                            </ScrollArea>

                            <div className="p-4 flex flex-row justify-between border-t bg-card sticky bottom-0">
                                <Button
                                    variant="outline"
                                    onClick={onClose}
                                    className="rounded-full px-6 py-2 text-primary border-border"
                                    disabled={isSubmitting}
                                >
                                    {confirmationModal.close[language]}
                                </Button>
                                <Button
                                    variant="orange"
                                    onClick={handleSubmit}
                                    className={`rounded-full px-6 py-2 ${!allChecked ? "opacity-50 cursor-not-allowed" : ""}`}
                                    disabled={isSubmitting || !allChecked}
                                >
                                    {isSubmitting ? "Submitting..." : confirmationModal.submit[language]}
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            ) : (
                <div className="p-6">
                    <div className="mb-4">
                        <h2 className="text-xl font-bold text-primary">{confirmationModal.successful[language]}</h2>
                    </div>

                    <div className="py-4 flex flex-col gap-2">
                        <p className="text-foreground">
                            {confirmationModal.patientId[language]}: <Clinical>{patientId}</Clinical>
                        </p>
                        <p className="text-foreground">
                            {confirmationModal.name[language]}: <bdi>{patientName.firstName} {patientName.lastName}</bdi>
                        </p>
                        <p className="text-foreground">
                            {withOrg(confirmationModal.confirmationMessage[language], org.displayName)}
                        </p>
                    </div>

                    <div className="flex justify-end mt-4">
                        <Button
                            variant="orange"
                            onClick={onClose}
                            className="rounded-full px-6 py-2"
                        >
                            {confirmationModal.close[language]}
                        </Button>
                    </div>
                </div>
            )}
        </div>
        </DirectionProvider>
    )
}

export default ConfirmationContent
