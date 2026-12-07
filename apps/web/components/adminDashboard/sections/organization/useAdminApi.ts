// apps/web/components/adminDashboard/sections/organization/useAdminApi.ts
"use client"

import { useSession } from "next-auth/react"
import { useCallback } from "react"

export class AdminApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: any,
  ) {
    super(message)
  }
}

/** fetch() for admin routes: adds the bearer token, parses JSON, throws AdminApiError. */
export function useAdminApi() {
  const { data: session } = useSession()
  const token = session?.user?.token as string | undefined

  const call = useCallback(
    async <T = any>(url: string, init: RequestInit = {}): Promise<T> => {
      const headers = new Headers(init.headers)
      if (token) headers.set("Authorization", `Bearer ${token}`)
      if (init.body && typeof init.body === "string") headers.set("Content-Type", "application/json")
      const res = await fetch(url, { ...init, headers })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new AdminApiError(body?.message || `Request failed (${res.status})`, res.status, body)
      return body as T
    },
    [token],
  )

  return { call, ready: !!token }
}
