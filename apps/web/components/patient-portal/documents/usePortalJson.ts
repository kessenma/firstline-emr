// apps/web/components/patient-portal/documents/usePortalJson.ts
//
// Reads one portal API answer for a page (Documents, a prescription, My health): loading, the
// answer, a not-found, or a failure with "Try again". A 401 means the sign-in ended: the page
// moves to the signed-out page, which reads why from the cookie. Slow networks give up after
// 15 s instead of spinning for ever.
"use client"

import { useCallback, useEffect, useState } from "react"
import { LANGUAGE_TAGS, type PatientLanguage } from "@firstline/shared/org"
import { PORTAL_ROUTES } from "@firstline/shared/patient-portal"

export type PortalJsonState<T> =
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "not_found" }
  | { status: "failed" }

const TIMEOUT_MS = 15_000

export function toSignedOutPage(language: PatientLanguage): void {
  const q = language !== "English" ? `?lang=${LANGUAGE_TAGS[language]}` : ""
  window.location.replace(`${PORTAL_ROUTES.pages.signedOut}${q}`)
}

export function usePortalJson<T>(path: string, language: PatientLanguage) {
  const [state, setState] = useState<PortalJsonState<T>>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    // Set when the page moves on (another path, a retry, leaving): its answer no longer counts.
    let stale = false
    const show = (next: PortalJsonState<T>) => {
      if (!stale) setState(next)
    }
    show({ status: "loading" })
    void (async () => {
      try {
        const res = await fetch(path, { credentials: "same-origin", cache: "no-store", signal: controller.signal })
        if (res.status === 401) return toSignedOutPage(language)
        if (res.status === 404) return show({ status: "not_found" })
        if (!res.ok) return show({ status: "failed" })
        show({ status: "ok", data: (await res.json()) as T })
      } catch {
        // Offline, or no answer within TIMEOUT_MS.
        show({ status: "failed" })
      } finally {
        clearTimeout(timer)
      }
    })()
    return () => {
      stale = true
      clearTimeout(timer)
      controller.abort()
    }
  }, [path, language, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  return { state, retry }
}
