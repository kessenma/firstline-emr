// apps/web/components/patient-chart/patient-info/PatientConsentLine.tsx
"use client"

// "Agreed to the patient agreement v3 (Arabic) on 12 Dec 2026" in the chart.

import { clinicalDateOr } from "@firstline/shared/i18n";
import { useEffect, useState } from "react"
import { format } from "date-fns"
import { FileCheck2 } from "lucide-react"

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
  return (
    <p className="flex items-center gap-2 px-2 text-sm text-muted-foreground">
      <FileCheck2 className="h-4 w-4" />
      Agreed to the patient agreement
      {latest.version ? ` v${latest.version}` : " (built-in text)"} in {latest.language} on{" "}
      {clinicalDateOr(format(new Date(latest.acceptedAt), "PPP"), new Date(latest.acceptedAt))}
      {consents.length > 1 ? ` (${consents.length} agreements)` : ""}
    </p>
  )
}

export default PatientConsentLine
