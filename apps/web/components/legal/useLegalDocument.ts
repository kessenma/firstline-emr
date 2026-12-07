// apps/web/components/legal/useLegalDocument.ts
"use client"

import { useEffect, useState } from "react"
import type { LegalDocumentKind, PublishedLegalDocument } from "@firstline/shared/org"

/** A published legal document (or the built-in text) from /api/org/legal. */
export function useLegalDocument(kind: LegalDocumentKind, language = "English") {
  const [doc, setDoc] = useState<PublishedLegalDocument | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    setError(false)
    fetch(`/api/org/legal/${kind}?lang=${encodeURIComponent(language)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: PublishedLegalDocument) => {
        if (!cancelled) setDoc(d)
      })
      .catch(() => {
        if (!cancelled) setError(true)
      })
    return () => {
      cancelled = true
    }
  }, [kind, language])
  return { doc, error }
}
