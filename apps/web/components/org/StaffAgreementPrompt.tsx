// apps/web/components/org/StaffAgreementPrompt.tsx
"use client"

// After an admin publishes staff terms or a privacy policy with "staff must
// agree again", signed-in staff see it once here and agree before going on.

import { useCallback, useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { useSession } from "next-auth/react"
import { Loader2 } from "lucide-react"
import { LEGAL_DOCUMENT_LABELS, type PublishedLegalDocument } from "@firstline/shared/org"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { LegalDocumentContent } from "@/components/legal/LegalDocumentView"
import { isPatientRoute } from "./patientRoutes"
import { t } from "@firstline/shared/i18n"

type Pending = { kind: "staff_terms" | "staff_privacy"; versionId: string; version: number }

export function StaffAgreementPrompt() {
  const { data: session, status } = useSession()
  const pathname = usePathname()
  const token = session?.user?.token as string | undefined
  const [pending, setPending] = useState<Pending[]>([])
  const [docs, setDocs] = useState<Record<string, PublishedLegalDocument>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const skip = status !== "authenticated" || !token || isPatientRoute(pathname) || pathname?.startsWith("/auth")

  useEffect(() => {
    if (skip) return
    let cancelled = false
    fetch("/api/user/agreements", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : { pending: [] }))
      .then(async (res: { pending: Pending[] }) => {
        if (cancelled || res.pending.length === 0) return
        const loaded: Record<string, PublishedLegalDocument> = {}
        for (const p of res.pending) {
          const r = await fetch(`/api/org/legal/${p.kind}`)
          if (r.ok) loaded[p.kind] = await r.json()
        }
        if (!cancelled) {
          setDocs(loaded)
          setPending(res.pending)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // Check once per signed-in session and page load, not on every navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skip, token])

  const agree = useCallback(async () => {
    setSaving(true)
    setError(null)
    try {
      const body: Record<string, string> = { platform: "web" }
      for (const p of pending) body[p.kind] = docs[p.kind]?.versionId ?? p.versionId
      const r = await fetch("/api/user/agreements", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      if (!r.ok) throw new Error()
      setPending([])
    } catch {
      setError("Could not save. Check your connection and try again.")
    } finally {
      setSaving(false)
    }
  }, [pending, docs, token])

  if (pending.length === 0) return null

  return (
    <Dialog open onOpenChange={() => {}}>
      <DialogContent size="lg" hideClose onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>
            {pending.length === 1 ? t("Updated {document}", { document: LEGAL_DOCUMENT_LABELS[pending[0].kind].toLowerCase() }) : "Updated terms and privacy policy"}
          </DialogTitle>
          <DialogDescription>Please read and agree to continue.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] flex flex-col gap-8 overflow-y-auto pr-2">
          {pending.map((p) =>
            docs[p.kind] ? (
              <div key={p.kind}>
                <LegalDocumentContent document={docs[p.kind].content} showTitle />
                <p className="mt-2 text-xs text-muted-foreground">{t("Last updated {date}", { date: docs[p.kind].content.lastUpdated })}</p>
              </div>
            ) : null,
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end">
          <Button intent="primary" onClick={agree} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}I agree
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default StaffAgreementPrompt
