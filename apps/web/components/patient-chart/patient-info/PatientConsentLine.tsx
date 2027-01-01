// apps/web/components/patient-chart/patient-info/PatientConsentLine.tsx
"use client"

// "Agreed to the patient agreement v3 (Arabic) on 12 Dec 2026" in the chart.

import { clinicalDateOr, t } from "@firstline/shared/i18n";
import { useEffect, useState } from "react"
import { format } from "date-fns"
import { FileCheck2 } from "lucide-react"
import { patientLanguageLabel } from "@/lib/i18n/labels"

type Consent = { acceptedAt: string; language: string; version: number | null }

export function PatientConsentLine({ patientId }: { patientId?: string | null }) {
  const [consents, setConsents] = useState<Consent[] | null>(null)
  useEffect(() => {
    if (!patientId) return
    let cancelled = false
    fetch(`/api/patient/${patientId}/consents`)
      .then((r) => (r.ok ? r.json() : { consents: [] }))
      .then((d) => {
        if (!cancelled) setConsents(d.consents ?? [])
      })
      .catch(() => {
        if (!cancelled) setConsents([])
      })
    return () => {
      cancelled = true
    }
  }, [patientId])

  if (!consents || consents.length === 0) return null
  const latest = consents[0]
  const agreed = {
    version: latest.version,
    languageName: patientLanguageLabel(latest.language) ?? latest.language,
    date: clinicalDateOr(format(new Date(latest.acceptedAt), "PPP"), new Date(latest.acceptedAt)),
  }
  const agreedLine = latest.version
    ? t("Agreed to the patient agreement v{version} in {languageName} on {date}", agreed)
    : t("Agreed to the patient agreement (built-in text) in {languageName} on {date}", agreed)
  return (
    <p className="flex items-center gap-2 px-2 text-sm text-muted-foreground">
      <FileCheck2 className="h-4 w-4" />
      {consents.length >= 2 ? t("{line} ({count} agreements)", { line: agreedLine, count: consents.length }) : agreedLine}
    </p>
  )
}

export default PatientConsentLine
