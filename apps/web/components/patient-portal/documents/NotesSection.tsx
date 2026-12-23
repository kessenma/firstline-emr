// apps/web/components/patient-portal/documents/NotesSection.tsx
//
// Documents → "Notes from your care team" (patient portal Phase 14): the notes a clinician
// shared with the patient (GET /api/portal/notes), newest first, with who wrote each and when.
// Each opens its page. With nothing shared (or sharing switched off for the organization, when
// the list is always empty) the section isn't shown. The notes are shown as written, never
// translated.
"use client"

import Link from "next/link"
import { ChevronRight, FileText } from "lucide-react"
import type { PatientLanguage } from "@firstline/shared/org"
import { fillText, portalText, type PortalTextKey } from "@firstline/shared/patient-portal"
import {
  NOTE_KIND_TEXT,
  PORTAL_NOTE_ROUTES,
  portalNotePage,
  type PortalNoteSummary,
  type PortalNotesAnswer,
} from "@/lib/portal/noteSharingRules"
import { SectionHeading, formatPortalDate } from "./parts"
import { usePortalJson } from "./usePortalJson"

type T = (key: PortalTextKey<"documents">, values?: Record<string, string | number>) => string

/** "Written by Dr. X on 12 Dec 2026", or "Written on …" when the author isn't known. */
export function writtenLine(n: Pick<PortalNoteSummary, "author" | "writtenAt">, t: T, language: PatientLanguage) {
  const date = formatPortalDate(n.writtenAt, language)
  return n.author ? t("noteWrittenByOn", { name: n.author, date }) : t("noteWrittenOn", { date })
}

function NoteRow({ n, t, language }: { n: PortalNoteSummary; t: T; language: PatientLanguage }) {
  return (
    <li>
      <Link
        href={portalNotePage(n.id)}
        className="flex items-center gap-3 px-4 py-4 text-base text-foreground no-underline hover:bg-muted/60"
        data-portal-note={n.id}
      >
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-400"
          aria-hidden
        >
          <FileText className="h-5 w-5" />
        </span>
        <span className="min-w-0 grow">
          <span className="block font-semibold">{t(NOTE_KIND_TEXT[n.kind])}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            <bdi>{writtenLine(n, t, language)}</bdi>
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground rtl:-scale-x-100" aria-hidden />
      </Link>
    </li>
  )
}

export function NotesSection({ language }: { language: PatientLanguage }) {
  const t: T = (key, values = {}) => fillText(portalText("documents", key, language), values)
  const { state } = usePortalJson<PortalNotesAnswer>(PORTAL_NOTE_ROUTES.list, language)
  // Loading, failed, or nothing shared: the rest of Documents stands on its own; no section.
  if (state.status !== "ok" || state.data.notes.length === 0) return null
  return (
    <section aria-labelledby="pp-notes" data-portal-notes="">
      <SectionHeading id="pp-notes">{t("notesHeading")}</SectionHeading>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <ul className="divide-y divide-border">
          {state.data.notes.map((n) => (
            <NoteRow key={n.id} n={n} t={t} language={language} />
          ))}
        </ul>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{t("notesAsWritten")}</p>
    </section>
  )
}
