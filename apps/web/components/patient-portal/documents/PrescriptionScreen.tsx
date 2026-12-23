// apps/web/components/patient-portal/documents/PrescriptionScreen.tsx
//
// /portal/documents/prescriptions/[id] (Phase 7): one prescription sent to the patient, with
// the pharmacy QR the patient prescription page shows, and no access code asked (D22: the
// sign-in is the proof). Medicines with dose and how often, who wrote it, when, until when.
// Collected or cancelled prescriptions say so instead of showing the QR, as that page does.
"use client"

import type React from "react"
import { useState } from "react"
import Image from "next/image"
import { Maximize2, Minimize2 } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { PORTAL_ROUTES, fillText, portalText, type PortalTextKey } from "@firstline/shared/patient-portal"
import { DOCUMENT_PAGES, type PortalPrescriptionDetail } from "@/lib/portal/documentsRules"
import { cn } from "@/lib/utils"
import { BackLink } from "./PortalPageFrame"
import { FailedState, LoadingState, SectionHeading, StatusBadge, formatPortalDate } from "./parts"
import { usePortalJson } from "./usePortalJson"

type T = (key: PortalTextKey<"documents">, values?: Record<string, string | number>) => string

function PharmacyCode({ p, t }: { p: PortalPrescriptionDetail; t: T }) {
  const [big, setBig] = useState(false)
  if (!p.pharmacyQr) {
    const key: PortalTextKey<"documents"> =
      p.status === "cancelled" ? "qrCancelled" : p.status === "collected" ? "qrCollected" : "qrMissing"
    return (
      <div
        className={cn(
          "rounded-xl border p-4 text-center",
          p.status === "cancelled" ? "border-destructive/30 bg-destructive/5 text-destructive" : "border-border bg-muted/60",
        )}
        data-portal-qr="none"
      >
        <p className="text-base font-medium">{t(key)}</p>
      </div>
    )
  }
  return (
    <section className="rounded-xl border border-border bg-card p-4 text-center" aria-labelledby="pp-qr" data-portal-qr="shown">
      <h2 id="pp-qr" className="text-lg font-semibold">
        {t("qrHeading")}
      </h2>
      {/* The code stays black on white in both themes, so a pharmacy scanner reads it (the app's
          `bg-white` is a theme colour, so the white is set here). */}
      <div className="mx-auto mt-3 w-fit rounded-lg p-3" style={{ backgroundColor: "#ffffff" }}>
        <Image
          src={p.pharmacyQr}
          alt={t("qrHeading")}
          width={big ? 320 : 208}
          height={big ? 320 : 208}
          className={cn("h-auto", big ? "w-[min(320px,70vw)]" : "w-52")}
          unoptimized
          data-portal-qr-image=""
        />
      </div>
      <p className="mt-3 text-sm text-muted-foreground">{t("qrHint")}</p>
      <button
        type="button"
        onClick={() => setBig((v) => !v)}
        aria-pressed={big}
        className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-primary hover:bg-muted"
      >
        {big ? <Minimize2 className="h-4 w-4" aria-hidden /> : <Maximize2 className="h-4 w-4" aria-hidden />}
        {t("qrBigger")}
      </button>
    </section>
  )
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-end text-base font-medium">{children}</dd>
    </div>
  )
}

export function PrescriptionScreen({ id, language }: { id: string; language: PatientLanguage }) {
  const t: T = (key, values = {}) => fillText(portalText("documents", key, language), values)
  const { state, retry } = usePortalJson<PortalPrescriptionDetail>(PORTAL_ROUTES.api.prescription(id), language)

  return (
    <div className="flex grow flex-col gap-5 px-4 py-4" data-portal-screen="prescription">
      <BackLink href={DOCUMENT_PAGES.documents} label={t("backToDocuments")} />
      {state.status === "loading" && <LoadingState language={language} />}
      {state.status === "failed" && <FailedState language={language} onRetry={retry} />}
      {state.status === "not_found" && (
        <p className="py-10 text-center text-lg" data-portal-not-found="">
          {t("prescriptionGone")}
        </p>
      )}
      {state.status === "ok" && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold">{t("prescriptionTitle")}</h1>
            <StatusBadge status={state.data.status} language={language} />
          </div>

          <PharmacyCode p={state.data} t={t} />

          <section aria-labelledby="pp-medicines">
            <SectionHeading id="pp-medicines">{t("medicinesHeading")}</SectionHeading>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {state.data.items.map((item, i) => (
                <li key={i} className="px-4 py-3">
                  <p className="text-base font-semibold">
                    <bdi>{item.medicine}</bdi>
                  </p>
                  {(item.dose || item.frequency) && (
                    <p className="text-base">
                      <bdi>{[item.dose, item.frequency].filter(Boolean).join(" · ")}</bdi>
                    </p>
                  )}
                  {item.diagnosis && (
                    <p className="text-sm text-muted-foreground">
                      <bdi>{t("forDiagnosis", { diagnosis: item.diagnosis })}</bdi>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <dl className="divide-y divide-border rounded-xl border border-border bg-card px-4">
            {state.data.prescriber && (
              <Detail label={t("prescriberLabel")}>
                <bdi>{state.data.prescriber}</bdi>
                {state.data.specialty && (
                  <span className="block text-sm font-normal text-muted-foreground">
                    <bdi>{state.data.specialty}</bdi>
                  </span>
                )}
              </Detail>
            )}
            <Detail label={t("writtenLabel")}>{formatPortalDate(state.data.prescribedAt, language)}</Detail>
            <Detail label={t("validLabel")}>{formatPortalDate(state.data.validUntil, language)}</Detail>
          </dl>
        </>
      )}
    </div>
  )
}
