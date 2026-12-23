// apps/web/components/patient-portal/documents/DocumentsScreen.tsx
//
// /portal/documents (Phase 7, prototype picture 9): prescriptions sent to the patient (each opens
// its page with the pharmacy QR, no code asked), visit summaries, notes the care team shared
// (Phase 14, NotesSection), and the health questions (the
// intake form) with "Open the form", which opens the existing form in the same tab.
"use client"

import type React from "react"
import { useEffect, useState } from "react"
import Link from "next/link"
import { ChevronRight, ClipboardList, Loader2, Pill, Stethoscope } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { PORTAL_ROUTES, fillText, portalText, type PortalTextKey } from "@firstline/shared/patient-portal"
import {
  DOCUMENT_PAGES,
  VISIT_KIND_TEXT,
  formatReading,
  readingLabel,
  type PortalDocumentsAnswer,
  type PortalIntake,
  type PortalIntakeAnswer,
  type PortalPrescription,
  type PortalVisit,
} from "@/lib/portal/documentsRules"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { FailedState, LoadingState, SectionHeading, StatusBadge, formatPortalDate } from "./parts"
import { toSignedOutPage, usePortalJson } from "./usePortalJson"
import { NotesSection } from "./NotesSection"

type T = (key: PortalTextKey<"documents">, values?: Record<string, string | number>) => string

function IconCircle({ icon: Icon, className }: { icon: React.ElementType; className: string }) {
  return (
    <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full", className)} aria-hidden>
      <Icon className="h-5 w-5" />
    </span>
  )
}

function PrescriptionRow({ p, t, language }: { p: PortalPrescription; t: T; language: PatientLanguage }) {
  const title = p.medicines.length > 0 ? p.medicines.join(", ") : t("prescriptionTitle")
  return (
    <li>
      <Link
        href={DOCUMENT_PAGES.prescription(p.id)}
        className="flex items-center gap-3 px-4 py-4 text-base text-foreground no-underline hover:bg-muted/60"
        data-portal-prescription={p.id}
      >
        <IconCircle icon={Pill} className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" />
        <span className="min-w-0 grow">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">
              <bdi>{title}</bdi>
            </span>
            <StatusBadge status={p.status} language={language} />
          </span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {t("writtenOn", { date: formatPortalDate(p.prescribedAt, language) })}
            {p.prescriber && (
              <>
                {" · "}
                <bdi>{t("byName", { name: p.prescriber })}</bdi>
              </>
            )}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden />
      </Link>
    </li>
  )
}

function VisitCard({ v, t, language }: { v: PortalVisit; t: T; language: PatientLanguage }) {
  const readings = v.readings
    .map((r) => ({ label: readingLabel(r, language), value: formatReading(r) }))
    .filter((r): r is { label: string; value: string } => r.value !== null)
  return (
    <li className="px-4 py-4" data-portal-visit={v.id}>
      <div className="flex items-start gap-3">
        <IconCircle icon={Stethoscope} className="bg-violet-500/15 text-violet-700 dark:text-violet-400" />
        <div className="min-w-0 grow">
          <p className="font-semibold">{t(VISIT_KIND_TEXT[v.kind])}</p>
          <p className="text-sm text-muted-foreground">
            {formatPortalDate(v.date, language)}
            {v.clinician && (
              <>
                {" · "}
                <bdi>{t("withName", { name: v.clinician })}</bdi>
              </>
            )}
          </p>
          {v.reason && (
            <p className="mt-1 text-sm">
              <bdi>{t("reasonLine", { reason: v.reason })}</bdi>
            </p>
          )}
          {readings.length > 0 && (
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-muted/60 p-3">
              {readings.map((r, i) => (
                <div key={i} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">
                    <bdi>{r.label}</bdi>
                  </dt>
                  <dd className="font-medium">
                    <bdi dir="ltr">{r.value}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </li>
  )
}

function HealthQuestions({ intake, t, language }: { intake: PortalIntake; t: T; language: PatientLanguage }) {
  const [opening, setOpening] = useState(false)
  const [failed, setFailed] = useState(false)

  async function openForm() {
    setOpening(true)
    setFailed(false)
    try {
      const res = await fetch(PORTAL_ROUTES.api.intake, { method: "POST", credentials: "same-origin" })
      if (res.status === 401) return toSignedOutPage(language)
      if (!res.ok) throw new Error(String(res.status))
      const { url } = (await res.json()) as PortalIntakeAnswer
      window.location.assign(url)
      return
    } catch {
      setFailed(true)
    }
    setOpening(false)
  }

  return (
    <div className="px-4 py-4">
      <div className="flex items-start gap-3">
        <IconCircle icon={ClipboardList} className="bg-amber-500/15 text-amber-700 dark:text-amber-400" />
        <div className="min-w-0 grow space-y-1" data-portal-intake={intake.answered ? "answered" : "open"}>
          <p className="text-base">
            {intake.sentAt ? t("intakeSentOn", { date: formatPortalDate(intake.sentAt, language) }) : t("intakeNotSent")}
          </p>
          {intake.answered && (
            <p className="text-base">
              {intake.submittedAt
                ? t("intakeAnsweredOn", { date: formatPortalDate(intake.submittedAt, language) })
                : t("intakeAnswered")}
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            {intake.answered ? t("intakeAnsweredHint") : t("intakeOpenHint")}
          </p>
        </div>
      </div>
      {/* Once answered, the form only says "thanks for submitting" (as from Telegram): no button. */}
      {!intake.answered && (
        <>
          {failed && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              {portalText("signIn", "errorGeneric", language)}
            </p>
          )}
          <button
            type="button"
            onClick={() => void openForm()}
            disabled={opening}
            className={cn(buttonVariants({ size: "lg" }), "mt-3 h-12 w-full text-base")}
            data-portal-open-form=""
          >
            {opening && <Loader2 className="me-2 h-5 w-5 animate-spin" aria-hidden />}
            {t("openForm")}
          </button>
        </>
      )}
    </div>
  )
}

export function DocumentsScreen({ language }: { language: PatientLanguage }) {
  const t: T = (key, values = {}) => fillText(portalText("documents", key, language), values)
  const { state, retry } = usePortalJson<PortalDocumentsAnswer>(PORTAL_ROUTES.api.documents, language)

  // A link to a section (the messages page's form chip: #health-questions) lands before the
  // sections exist; scroll there once they do.
  const loaded = state.status === "ok"
  useEffect(() => {
    if (!loaded || !window.location.hash) return
    document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView({ block: "start" })
  }, [loaded])
  return (
    <div className="flex grow flex-col gap-6 px-4 py-6" data-portal-screen="documents">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {state.status === "loading" && <LoadingState language={language} />}
      {(state.status === "failed" || state.status === "not_found") && <FailedState language={language} onRetry={retry} />}
      {state.status === "ok" && (
        <>
          <section aria-labelledby="pp-prescriptions">
            <SectionHeading id="pp-prescriptions">{t("prescriptionsHeading")}</SectionHeading>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {state.data.prescriptions.length === 0 ? (
                <p className="px-4 py-4 text-muted-foreground">{t("prescriptionsEmpty")}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {state.data.prescriptions.map((p) => (
                    <PrescriptionRow key={p.id} p={p} t={t} language={language} />
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section aria-labelledby="pp-visits">
            <SectionHeading id="pp-visits">{t("visitsHeading")}</SectionHeading>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              {state.data.visits.length === 0 ? (
                <p className="px-4 py-4 text-muted-foreground">{t("visitsEmpty")}</p>
              ) : (
                <ul className="divide-y divide-border">
                  {state.data.visits.map((v) => (
                    <VisitCard key={v.id} v={v} t={t} language={language} />
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Notes the care team shared (Phase 14); hidden when there are none. */}
          <NotesSection language={language} />

          <section aria-labelledby="health-questions">
            <SectionHeading id="health-questions">{t("healthQuestionsHeading")}</SectionHeading>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <HealthQuestions intake={state.data.intake} t={t} language={language} />
            </div>
          </section>
        </>
      )}
    </div>
  )
}
