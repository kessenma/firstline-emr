// apps/web/components/adminDashboard/sections/forgot-password/TwoFactorResetCard.tsx
//
// Two-factor sign-in for the account found in the password reset section:
// what it has set up, and a reset for someone who lost or replaced their
// phone (POST /api/admin/POST/reset-two-factor). The administrator confirms
// who the person is first; the temporary code is shown once.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { CopyButton } from '@/components/ui/CopyButton'
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog'
import { Loader2, ShieldAlert } from 'lucide-react'
import {
    ADMIN_RESET_CODE_HOURS,
    type AdminTwoFactorResetResult,
    type AdminTwoFactorSummary,
} from '@firstline/shared/2fa'
import { DEMO_BLOCKED_MESSAGE, isDemoBlocked } from '@firstline/shared/demo'

interface Props {
    userId: string
    name: string
    token?: string
}

const yesNo = (v: boolean) => (v ? 'Yes' : 'No')

export function TwoFactorResetCard({ userId, name, token }: Props) {
    const [summary, setSummary] = useState<AdminTwoFactorSummary | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [confirmed, setConfirmed] = useState(false)
    const [resetting, setResetting] = useState(false)
    const [resetError, setResetError] = useState<string | null>(null)
    const [result, setResult] = useState<AdminTwoFactorResetResult | null>(null)

    const headers = useCallback(
        (): Record<string, string> => ({
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        }),
        [token],
    )

    const load = useCallback(async () => {
        setLoadError(null)
        try {
            const res = await fetch(`/api/admin/GET/two-factor?userId=${encodeURIComponent(userId)}`, {
                headers: headers(),
            })
            const data = await res.json().catch(() => ({}))
            if (isDemoBlocked(res.status, data)) {
                setLoadError(DEMO_BLOCKED_MESSAGE)
                return
            }
            if (!res.ok) throw new Error(data.error || 'Failed')
            setSummary(data as AdminTwoFactorSummary)
        } catch {
            setLoadError("Couldn't load two-factor sign-in for this account.")
        }
    }, [userId, headers])

    useEffect(() => {
        setResult(null)
        setSummary(null)
        load()
    }, [load])

    const reset = async () => {
        setResetting(true)
        setResetError(null)
        try {
            const res = await fetch('/api/admin/POST/reset-two-factor', {
                method: 'POST',
                headers: headers(),
                body: JSON.stringify({ userId }),
            })
            const data = await res.json().catch(() => ({}))
            if (isDemoBlocked(res.status, data)) {
                setResetError(DEMO_BLOCKED_MESSAGE)
                return
            }
            if (!res.ok) {
                setResetError(data.error || "Couldn't reset. Try again.")
                return
            }
            setResult(data as AdminTwoFactorResetResult)
            setConfirmOpen(false)
            setConfirmed(false)
            load()
        } catch {
            setResetError('Network error. Try again.')
        } finally {
            setResetting(false)
        }
    }

    const nothingToReset =
        !!summary &&
        !summary.hasAuthenticator &&
        summary.passkeyCount === 0 &&
        summary.backupCodesLeft === 0 &&
        !summary.pendingReset

    return (
        <Card data-testid="two-factor-reset">
            <CardHeader>
                <CardTitle>Two-factor sign-in</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
                <p className="text-sm text-muted-foreground">
                    For someone who lost or replaced their phone and can&apos;t get their sign-in code.
                </p>

                {loadError && <p className="text-sm text-red-700 dark:text-red-400">{loadError}</p>}
                {!summary && !loadError && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}

                {summary && (
                    <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-2">
                        {[
                            { label: 'Authenticator app', value: yesNo(summary.hasAuthenticator) },
                            { label: 'Passkeys', value: String(summary.passkeyCount) },
                            { label: 'Sign-in approval in Telegram', value: yesNo(summary.telegramSignIn) },
                            { label: 'Backup codes left', value: String(summary.backupCodesLeft) },
                        ].map((item) => (
                            <div key={item.label} className="flex flex-col gap-1">
                                <dt className="text-sm font-medium text-muted-foreground">{item.label}</dt>
                                <dd className="text-sm text-foreground">{item.value}</dd>
                            </div>
                        ))}
                    </dl>
                )}

                {summary?.pendingReset && !result && (
                    <p className="text-sm text-foreground">
                        A temporary code is waiting until {new Date(summary.pendingReset.expiresAt).toLocaleString()}.
                        Resetting again replaces it.
                    </p>
                )}

                {result && (
                    <div className="flex flex-col gap-3 p-4 rounded-lg border border-primary/40 bg-primary/10" role="status">
                        <p className="text-sm font-medium text-foreground">Temporary code for {name}</p>
                        <div className="flex items-center gap-2">
                            <code className="text-2xl font-mono tracking-widest text-foreground select-all" data-testid="temporary-code">
                                {result.code}
                            </code>
                            <CopyButton textToCopy={result.code} label="Temporary code" size="icon" variant="ghost" />
                        </div>
                        <p className="text-sm text-foreground">
                            Works once, until {new Date(result.expiresAt).toLocaleString()}.
                        </p>
                        <p className="text-sm text-muted-foreground">
                            Give this code to the person yourself (in person or on a call). It is shown only now.
                            They sign in with their password and this code, then set up their authenticator again.
                        </p>
                    </div>
                )}
            </CardContent>
            {summary && (
                <CardFooter className="flex flex-col items-start gap-2">
                    {summary.isSelf ? (
                        <p className="text-sm text-muted-foreground">
                            This is your own account. Ask another administrator to reset it.
                        </p>
                    ) : (
                        <>
                            <Button
                                type="button"
                                variant="destructive"
                                onClick={() => { setConfirmOpen(true); setResetError(null) }}
                            >
                                <ShieldAlert className="mr-2 h-4 w-4" />
                                Reset two-factor sign-in
                            </Button>
                            {nothingToReset && (
                                <p className="text-xs text-muted-foreground">
                                    This account has no second step set up. A reset still makes a temporary code.
                                </p>
                            )}
                        </>
                    )}
                </CardFooter>
            )}

            <Dialog open={confirmOpen} onOpenChange={(open) => { setConfirmOpen(open); if (!open) setConfirmed(false) }}>
                <DialogContent size="md">
                    <div className="flex flex-col gap-5">
                    <DialogHeader className="flex flex-col gap-2">
                        <DialogTitle>Reset two-factor sign-in for {name}?</DialogTitle>
                        <DialogDescription>
                            Their authenticator app, passkeys and backup codes stop working, and they are signed
                            out on every phone and browser. You get one temporary code that works for{' '}
                            {ADMIN_RESET_CODE_HOURS} hours.
                        </DialogDescription>
                    </DialogHeader>
                    <label className="flex items-start gap-3 text-sm text-foreground cursor-pointer">
                        <Checkbox
                            checked={confirmed}
                            onCheckedChange={(v) => setConfirmed(v === true)}
                            aria-label="I confirmed who this person is"
                            className="mt-0.5"
                        />
                        <span>
                            I confirmed who this person is: in person, on a video call, or on a phone number
                            already on file. Not only by email or chat.
                        </span>
                    </label>
                    {resetError && <p className="text-sm text-red-700 dark:text-red-400">{resetError}</p>}
                    <DialogFooter className="gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="button" variant="destructive" onClick={reset} disabled={!confirmed || resetting}>
                            {resetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Reset and make code
                        </Button>
                    </DialogFooter>
                    </div>
                </DialogContent>
            </Dialog>
        </Card>
    )
}
