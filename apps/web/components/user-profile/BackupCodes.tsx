// apps/web/components/user-profile/BackupCodes.tsx
// The person's backup codes (GET/POST /api/user/recovery-codes): how many are
// left, and making a new set after typing the password again. New codes are
// shown once. Lives inside the profile's <form>, so no nested form: buttons
// are type="button" and Enter is handled on the input.
"use client"

import { useCallback, useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { CopyButton } from "@/components/ui/CopyButton"
import { Download, KeyRound, Loader2 } from "lucide-react"
import {
    BACKUP_CODES_FILE_NAME,
    BACKUP_CODES_SAVE_HINT_WEB,
    RECOVERY_CODE_COUNT,
    backupCodesFileText,
    type RecoveryCodesCreated,
    type RecoveryCodesStatus,
} from "@firstline/shared/2fa"
import { DEMO_BLOCKED_MESSAGE, isDemoBlocked } from "@firstline/shared/demo"

export function BackupCodes() {
    const [status, setStatus] = useState<RecoveryCodesStatus | null>(null)
    const [loadError, setLoadError] = useState(false)
    const [asking, setAsking] = useState(false)
    const [password, setPassword] = useState("")
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [made, setMade] = useState<RecoveryCodesCreated | null>(null)

    const load = useCallback(async () => {
        try {
            const res = await fetch("/api/user/recovery-codes")
            if (!res.ok) throw new Error()
            setStatus(await res.json())
            setLoadError(false)
        } catch {
            setLoadError(true)
        }
    }, [])

    useEffect(() => {
        load()
    }, [load])

    const make = async () => {
        if (!password || saving) return
        setSaving(true)
        setError(null)
        try {
            const res = await fetch("/api/user/recovery-codes", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password }),
            })
            const data = await res.json().catch(() => ({}))
            if (isDemoBlocked(res.status, data)) {
                setError(DEMO_BLOCKED_MESSAGE)
                return
            }
            if (!res.ok) {
                setError(data.error || "Couldn't make backup codes. Try again.")
                return
            }
            setMade(data as RecoveryCodesCreated)
            setAsking(false)
            setPassword("")
            setStatus({ remaining: data.codes.length, createdAt: data.createdAt })
        } catch {
            setError("Network error. Try again.")
        } finally {
            setSaving(false)
        }
    }

    const download = () => {
        if (!made) return
        const text = backupCodesFileText(made.codes)
        const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }))
        const a = document.createElement("a")
        a.href = url
        a.download = BACKUP_CODES_FILE_NAME
        a.click()
        URL.revokeObjectURL(url)
    }

    const has = (status?.remaining ?? 0) > 0

    return (
        <div className="flex flex-col gap-3" data-testid="backup-codes">
            <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                <h3 className="text-lg font-medium text-foreground">Backup codes</h3>
            </div>
            <p className="text-sm text-muted-foreground">
                One-time codes for when you don&apos;t have your phone. Each code works once.
            </p>

            {loadError && (
                <p className="text-sm text-red-700 dark:text-red-400">Couldn&apos;t load your backup codes.</p>
            )}

            {status && !made && (
                <p className="text-sm text-foreground">
                    {has
                        ? `${status.remaining} of ${RECOVERY_CODE_COUNT} left`
                        : "No backup codes yet."}
                    {has && status.remaining <= 2 && (
                        <span className="text-muted-foreground"> · Make a new set soon.</span>
                    )}
                </p>
            )}

            {made && (
                <div className="flex flex-col gap-3 p-4 rounded-lg border border-border bg-muted/30">
                    <p className="text-sm font-medium text-foreground">
                        Your new backup codes. They are shown only now.
                    </p>
                    <ul className="grid grid-cols-2 gap-2 font-mono text-sm text-foreground">
                        {made.codes.map((code) => (
                            <li key={code} className="px-2 py-1 rounded bg-background border border-border text-center">
                                {code}
                            </li>
                        ))}
                    </ul>
                    <p className="text-xs text-muted-foreground">
                        Keep them somewhere safe, not only on your phone. The old set no longer works.
                    </p>
                    <p className="text-xs text-muted-foreground">{BACKUP_CODES_SAVE_HINT_WEB}</p>
                    <div className="flex flex-wrap gap-2">
                        <CopyButton textToCopy={made.codes.join("\n")} label="Backup codes" size="sm" />
                        <Button type="button" intent="outline" size="sm" onClick={download}>
                            <Download className="h-4 w-4" />
                            Download
                        </Button>
                        <Button intent="primary" type="button" size="sm" onClick={() => setMade(null)}>
                            Done
                        </Button>
                    </div>
                </div>
            )}

            {!made && !asking && status && (
                <div>
                    <Button type="button" intent="outline" size="sm" onClick={() => { setAsking(true); setError(null) }}>
                        {has ? "Make a new set" : "Make backup codes"}
                    </Button>
                </div>
            )}

            {asking && (
                <div className="flex flex-col gap-2 p-4 rounded-lg border border-border bg-muted/30">
                    <label htmlFor="backup-codes-password" className="text-sm font-medium text-foreground">
                        Your password
                    </label>
                    <div className="max-w-xs">
                        <input
                            id="backup-codes-password"
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault()
                                    make()
                                }
                            }}
                            className="block w-full px-3 py-2 rounded-md border border-border bg-background text-foreground focus:outline-hidden focus:ring-ring focus:border-primary"
                        />
                    </div>
                    {has && (
                        <p className="text-xs text-muted-foreground">The codes you have now stop working.</p>
                    )}
                    {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}
                    <div className="flex gap-2">
                        <Button
                            type="button"
                            intent="outline"
                            size="sm"
                            onClick={() => { setAsking(false); setPassword(""); setError(null) }}
                        >
                            Cancel
                        </Button>
                        <Button intent="primary" type="button" size="sm" onClick={make} disabled={!password || saving}>
                            {saving ? <><Loader2 className="h-4 w-4 animate-spin" />Making codes…</> : "Make codes"}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    )
}
