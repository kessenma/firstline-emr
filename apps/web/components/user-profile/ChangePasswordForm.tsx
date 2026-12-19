// apps/web/components/user-profile/ChangePasswordForm.tsx
"use client"

// Signed-in password change on the profile page: current password, then the
// new one twice (same rule as a forgot-password reset). The server signs out
// the account's other browsers and phones and renews this browser's session.
// It sits inside the profile page's own <form>, so it is a plain block (no
// nested form): its button is type="button" and Enter in its fields is handled
// here instead of submitting the profile.

import { useState, type KeyboardEvent } from "react"
import { useSession } from "next-auth/react"
import { CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  CHANGE_PASSWORD_PATH,
  NEW_PASSWORD_RULE,
  changePasswordFormProblem,
  type ChangePasswordResponse,
} from "@firstline/shared/user"

const EMPTY = { currentPassword: "", newPassword: "", confirmPassword: "" }

interface ChangePasswordFormProps {
  /** Success message, held by the parent: refreshing the session re-renders the profile. */
  done: string | null
  onDone: (message: string | null) => void
}

export function ChangePasswordForm({ done, onDone }: ChangePasswordFormProps) {
  const { update } = useSession()
  const [fields, setFields] = useState(EMPTY)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (key: keyof typeof EMPTY) => (value: string) => {
    setFields((f) => ({ ...f, [key]: value }))
    setError(null)
    onDone(null)
  }

  const submit = async () => {
    if (busy) return
    const problem = changePasswordFormProblem(fields)
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api${CHANGE_PASSWORD_PATH}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: fields.currentPassword,
          newPassword: fields.newPassword,
        }),
      })
      const body = (await res.json().catch(() => null)) as ChangePasswordResponse | null
      if (!res.ok || !body?.ok) {
        setError(body?.message ?? "Could not change the password. Try again.")
        return
      }
      setFields(EMPTY)
      onDone(body.message)
      // The server re-issued this browser's session cookie; refresh the
      // session the page holds (its API token changed too).
      await update().catch(() => undefined)
    } catch {
      setError("Network error. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const onEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return
    e.preventDefault()
    void submit()
  }

  const type = show ? "text" : "password"
  const field = (
    id: string,
    label: string,
    key: keyof typeof EMPTY,
    autoComplete: string,
    hint?: string,
  ) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <Input
        id={id}
        type={type}
        autoComplete={autoComplete}
        value={fields[key]}
        onChange={(e) => set(key)(e.target.value)}
        onKeyDown={onEnter}
        disabled={busy}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )

  return (
    <div className="flex flex-col gap-4 max-w-md">
      {field("current-password", "Current password", "currentPassword", "current-password")}
      {field("new-password", "New password", "newPassword", "new-password", NEW_PASSWORD_RULE)}
      {field("confirm-password", "New password again", "confirmPassword", "new-password")}

      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="flex items-center gap-2 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        {show ? "Hide passwords" : "Show passwords"}
      </button>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="flex items-center gap-2 text-sm text-foreground">
          <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />
          {done}
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        Changing it signs you out of your other browsers and phones. This browser stays signed in.
      </p>

      <Button type="button" onClick={() => void submit()} disabled={busy} className="self-start">
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Change password
      </Button>
    </div>
  )
}
