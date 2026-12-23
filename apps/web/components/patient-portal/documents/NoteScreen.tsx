// apps/web/components/patient-portal/documents/NoteScreen.tsx
//
// /portal/documents/notes/[id] (patient portal Phase 14): one note the care team shared, in the
// version that was shared (GET /api/portal/notes/{id}: another patient's note, or one no longer
// shared, is a 404 there). Headings follow the patient's language; the note's own words are shown
// exactly as the care team wrote them, never translated (the page says so). The text keeps the
// writer's direction (`dir="auto"`), so an English note reads left to right in an Arabic portal.
"use client"

import type { PatientLanguage } from "@firstline/shared/org"
import { fillText, portalText, type PortalTextKey } from "@firstline/shared/patient-portal"
import { DOCUMENT_PAGES } from "@/lib/portal/documentsRules"
import { NOTE_KIND_TEXT, PORTAL_NOTE_ROUTES, type PortalNoteDetail } from "@/lib/portal/noteSharingRules"
import { BackLink } from "./PortalPageFrame"
import { writtenLine } from "./NotesSection"
import { FailedState, LoadingState, formatPortalDate } from "./parts"
import { usePortalJson } from "./usePortalJson"

type T = (key: PortalTextKey<"documents">, values?: Record<string, string | number>) => string

export function NoteScreen({ id, language }: { id: string; language: PatientLanguage }) {
  const t: T = (key, values = {}) => fillText(portalText("documents", key, language), values)
  const { state, retry } = usePortalJson<PortalNoteDetail>(PORTAL_NOTE_ROUTES.one(id), language)

  return (
    <div className="flex grow flex-col gap-5 px-4 py-4" data-portal-screen="note">
      <BackLink href={`${DOCUMENT_PAGES.documents}#pp-notes`} label={t("backToDocuments")} />
      {state.status === "loading" && <LoadingState language={language} />}
      {state.status === "failed" && <FailedState language={language} onRetry={retry} />}
      {state.status === "not_found" && (
        <p className="py-10 text-center text-lg" data-portal-not-found="">
          {t("noteGone")}
        </p>
      )}
      {state.status === "ok" && (
        <>
          <div>
            <h1 className="text-2xl font-semibold">{t(NOTE_KIND_TEXT[state.data.kind])}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              <bdi>{writtenLine(state.data, t, language)}</bdi>
            </p>
            <p className="text-sm text-muted-foreground">
              {t("noteSharedOn", { date: formatPortalDate(state.data.sharedAt, language) })}
            </p>
          </div>

          <article className="divide-y divide-border rounded-xl border border-border bg-card" data-portal-note-text="">
            {state.data.sections.map((s, i) => (
              <section key={i} className="px-4 py-3">
                {s.heading && <h2 className="text-sm font-semibold text-muted-foreground">{t(s.heading)}</h2>}
                {s.text && (
                  <p dir="auto" className="mt-1 whitespace-pre-wrap text-base">
                    {s.text}
                  </p>
                )}
                {s.codes && (
                  <ul className="mt-1 space-y-1 text-base">
                    {s.codes.map((c, j) => (
                      <li key={j} dir="auto">
                        {c.code && <span className="font-mono text-sm">{c.code}</span>}
                        {c.code && c.description ? " · " : ""}
                        {c.description}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </article>

          <p className="text-sm text-muted-foreground">{t("notesAsWritten")}</p>
        </>
      )}
    </div>
  )
}
