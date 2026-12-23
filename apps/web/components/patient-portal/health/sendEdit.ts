// apps/web/components/patient-portal/health/sendEdit.ts
//
// Sends one of the patient's own chart changes (My health, Me) and reads the answer: the new
// value, a 202 "sent to your care team", a refusal with the problem of each field in the
// patient's language, or a failure. A 401 moves to the signed-out page, as every portal page
// does. Slow networks give up after the portal's request limit.
"use client"

import type { PatientLanguage } from "@firstline/shared/org"
import { REQUEST_TIMEOUT_MS, goSignedOut } from "../portalClient"

export type EditAnswer<T> =
  | { status: "ok"; data: T }
  | { status: "accepted" }
  | { status: "refused"; fields: Record<string, string> }
  | { status: "not_found" }
  | { status: "failed" }

export async function sendEdit<T>(
  url: string,
  method: "POST" | "PATCH",
  body: unknown,
  language: PatientLanguage,
): Promise<EditAnswer<T>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch {
    return { status: "failed" }
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 401) {
    goSignedOut(language)
    return new Promise<EditAnswer<T>>(() => {})
  }
  if (res.status === 202) return { status: "accepted" }
  if (res.status === 404) return { status: "not_found" }
  if (res.status === 400) {
    try {
      const answer = (await res.json()) as { fields?: Record<string, string> }
      return { status: "refused", fields: answer.fields ?? {} }
    } catch {
      return { status: "refused", fields: {} }
    }
  }
  if (!res.ok) return { status: "failed" }
  try {
    return { status: "ok", data: (await res.json()) as T }
  } catch {
    return { status: "failed" }
  }
}
