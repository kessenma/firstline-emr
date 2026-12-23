// apps/web/components/patient-chart/PatientNotes/NoteSharing.tsx
//
// Sharing notes with the patient's portal, on the clinical side (patient portal Phase 14,
// docs/features/patient-portal/phases/14-shared-notes.md):
//   NoteSharesProvider   reads GET /api/patient/{id}/note-shares once for the Notes section
//   NoteShareBadge       "Shared with patient" with who and when, and "Edited since shared",
//                        on every shared note (the list and Latest), so no one misses it
//   NoteShareControls    Share / Share again / Stop sharing, each behind a confirm dialog.
//                        Offered only when the organization switched sharing on, the patient is
//                        on the portal, and the note is published and of a shareable kind.
// The note's text never leaves the server here: the routes share by note id.
"use client"

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { Loader2, Share2, Undo2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  STAFF_NOTE_ROUTES,
  isShareableNoteType,
  type StaffNoteShare,
  type StaffNoteSharesAnswer,
} from "@/lib/portal/noteSharingRules"

interface NoteSharesState {
  data: StaffNoteSharesAnswer | null
  refresh: () => Promise<void>
  patientId: string
}

const NoteSharesContext = createContext<NoteSharesState | null>(null)

export function NoteSharesProvider({ patientId, children }: { patientId: string; children: React.ReactNode }) {
  const [data, setData] = useState<StaffNoteSharesAnswer | null>(null)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(STAFF_NOTE_ROUTES.shares(patientId), { cache: "no-store" })
      if (res.ok) setData((await res.json()) as StaffNoteSharesAnswer)
    } catch {
      // Offline: the chart shows no sharing state rather than a wrong one.
    }
  }, [patientId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo(() => ({ data, refresh, patientId }), [data, refresh, patientId])
  return <NoteSharesContext.Provider value={value}>{children}</NoteSharesContext.Provider>
}

function useNoteShares(): NoteSharesState | null {
  return useContext(NoteSharesContext)
}

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })

/** The share in force for this note, or null. */
export function useNoteShare(noteId: string): StaffNoteShare | null {
  return useNoteShares()?.data?.shares[noteId] ?? null
}

/** "Shared with patient · by Dr. X · 12 Dec 2026, 10:00" and "Edited since shared". */
export function NoteShareBadge({ noteId, className = "" }: { noteId: string; className?: string }) {
  const state = useNoteShares()
  const share = state?.data?.shares[noteId]
  if (!share) return null
  const hidden = state?.data?.sharingOn === false || state?.data?.channel !== "portal"
  return (
    <div className={`flex flex-wrap items-center justify-center gap-1.5 ${className}`} data-note-shared={noteId}>
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-800 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
        <Users className="h-3.5 w-3.5" aria-hidden />
        Shared with patient
      </span>
      <span className="text-xs text-muted-foreground">
        {share.sharedByName ? `by ${share.sharedByName} · ` : ""}
        {when(share.sharedAt)}
      </span>
      {share.editedSinceShared && (
        <span
          className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300"
          title="The patient still sees the version that was shared. Share again to give them this one."
          data-note-edited-since-shared=""
        >
          Edited since shared
        </span>
      )}
      {hidden && (
        <span className="text-xs text-muted-foreground" data-note-share-hidden="">
          {state?.data?.sharingOn === false
            ? "(sharing is turned off: the patient can't see it now)"
            : "(the patient isn't on the portal now)"}
        </span>
      )}
    </div>
  )
}

interface ControlsProps {
  note: { id: string; noteType: string; draft: boolean; authorId?: string | null; authorName?: string | null }
  /** The signed-in person, to say whether the author will be told. */
  currentUserId?: string | null
}

/** Share / Share again / Stop sharing, with a confirm dialog. Nothing when sharing isn't offered. */
export function NoteShareControls({ note, currentUserId }: ControlsProps) {
  const state = useNoteShares()
  const [dialog, setDialog] = useState<"share" | "unshare" | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  if (!state?.data) return null
  const share = state.data.shares[note.id] ?? null
  const canShare = state.data.refusal === null && !note.draft && isShareableNoteType(note.noteType)
  if (!canShare && !share) return null

  const someoneElses = !!note.authorId && note.authorId !== currentUserId
  const author = note.authorName?.trim() || "the author"

  async function run(kind: "share" | "unshare") {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(STAFF_NOTE_ROUTES.share(state!.patientId, note.id), {
        method: kind === "share" ? "POST" : "DELETE",
      })
      const body = (await res.json().catch(() => ({}))) as { error?: string; authorNotified?: boolean }
      if (!res.ok) {
        setError(body.error ?? "Could not change sharing for this note.")
        return
      }
      setDone(
        kind === "share"
          ? body.authorNotified
            ? `Shared with the patient. ${author} was told.`
            : "Shared with the patient."
          : "The patient no longer sees this note.",
      )
      setDialog(null)
      await state!.refresh()
    } catch {
      setError("Could not reach the server. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-note-share-controls={note.id}>
      {canShare && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation()
            setDone(null)
            setDialog("share")
          }}
          data-note-share=""
        >
          <Share2 className="mr-1.5 h-4 w-4" aria-hidden />
          {share ? (share.editedSinceShared ? "Share this version" : "Share again") : "Share with patient"}
        </Button>
      )}
      {share && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={(e) => {
            e.stopPropagation()
            setDone(null)
            setDialog("unshare")
          }}
          data-note-unshare=""
        >
          <Undo2 className="mr-1.5 h-4 w-4" aria-hidden />
          Stop sharing
        </Button>
      )}
      {done && (
        <span className="text-xs text-muted-foreground" role="status">
          {done}
        </span>
      )}
      <Dialog open={dialog !== null} onOpenChange={(open) => (open ? null : setDialog(null))}>
        <DialogContent className="sm:max-w-[460px]" onClick={(e) => e.stopPropagation()}>
          <DialogHeader>
            <DialogTitle>{dialog === "share" ? "Share this note with the patient?" : "Stop sharing this note?"}</DialogTitle>
            <DialogDescription asChild>
              <div className="flex flex-col gap-2 text-sm text-muted-foreground">
                {dialog === "share" ? (
                  <>
                    <p>
                      The patient reads it in their portal, exactly as it is now. Later changes reach them only if
                      someone shares it again.
                    </p>
                    {someoneElses && <p>{author} wrote this note and will be told that you shared it.</p>}
                    <p>Who shared it and when is recorded in the note&apos;s history and the chart access record.</p>
                  </>
                ) : (
                  <>
                    <p>The patient won&apos;t see this note in their portal any more. They aren&apos;t told.</p>
                    <p>Stopping is recorded too.</p>
                  </>
                )}
              </div>
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {error}
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="button" onClick={() => void run(dialog === "share" ? "share" : "unshare")} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {dialog === "share" ? "Share" : "Stop sharing"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Edit History words for the share entries (the raw kinds are "shared" / "unshared"). */
export function noteEditWord(editType: string): string {
  if (editType === "shared") return "shared with patient"
  if (editType === "unshared") return "stopped sharing with patient"
  return editType
}
