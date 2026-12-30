// apps/web/components/adminDashboard/sections/forgot-password/TwoFactorResetCard.tsx
//
// Two-factor sign-in for the account found in the password reset section:
// what it has set up, and a reset for someone who lost or replaced their
// phone. What the reset looks like follows the organization setting
// (lib/twoFactorResetPolicy.ts):
//   - any_admin: reset at once (POST /api/admin/POST/reset-two-factor).
//   - two_admins: ask a second administrator, who approves or declines here;
//     then the one who asked (or approved) makes the code.
//   - off: a line saying resets are turned off.
// The administrator confirms who the person is first; the temporary code is
// shown once. The card also shows the account's wrong sign-in tries in a row
// (lib/signInLimits.ts) with a button that clears a wait or a lock.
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
    TWO_FACTOR_RESETS_OFF,
    TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN,
    TWO_FACTOR_RESET_REQUEST_HOURS,
    requestStatusLine,
    type AdminTwoFactorPolicySummary,
    type AdminTwoFactorSummary,
    type TwoFactorResetCodeResult,
} from '@firstline/shared/2fa'
import { DEMO_BLOCKED_MESSAGE, isDemoBlocked } from '@firstline/shared/demo'

interface Props {
    userId: string
    name: string
    token?: string
    /** Called after a request was made or answered, so a list elsewhere can refresh. */
    onRequestsChanged?: () => void
}

type Summary = AdminTwoFactorSummary & AdminTwoFactorPolicySummary

const yesNo = (v: boolean) => (v ? 'Yes' : 'No')
const when = (iso: string) => new Date(iso).toLocaleString()

/** One line on the account's wrong sign-in tries, or null when there are none. */
export function signInLimitLine(limit: AdminTwoFactorSummary['signInLimit']): string | null {
    if (!limit || (limit.failures === 0 && !limit.locked && !limit.waitUntil)) return null
    const tries = `${limit.failures} wrong password or code ${limit.failures === 1 ? 'try' : 'tries'} in a row`
    if (limit.locked) return `Sign-in is locked after ${tries}.`
    if (limit.waitUntil) return `Sign-in tries wait until ${when(limit.waitUntil)} after ${tries}.`
    return `${tries} since the last sign-in.`
}

export function TwoFactorResetCard({ userId, name, token, onRequestsChanged }: Props) {
    const [summary, setSummary] = useState<Summary | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [approveOpen, setApproveOpen] = useState(false)
    const [confirmed, setConfirmed] = useState(false)
    const [busy, setBusy] = useState(false)
    const [actionError, setActionError] = useState<string | null>(null)
    const [result, setResult] = useState<TwoFactorResetCodeResult | null>(null)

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
            setSummary(data as Summary)
        } catch {
            setLoadError("Couldn't load two-factor sign-in for this account.")
        }
    }, [userId, headers])

    useEffect(() => {
        setResult(null)
        setSummary(null)
        load()
    }, [load])

    /** POST and return the answer, or null with the error shown. */
    const send = async (path: string, body: unknown): Promise<Record<string, unknown> | null> => {
        setBusy(true)
        setActionError(null)
        try {
            const res = await fetch(path, { method: 'POST', headers: headers(), body: JSON.stringify(body) })
            const data = await res.json().catch(() => ({}))
            if (isDemoBlocked(res.status, data)) {
                setActionError(DEMO_BLOCKED_MESSAGE)
                return null
            }
            if (!res.ok) {
                setActionError(data.error || "Couldn't do that. Try again.")
                return null
            }
            return data
        } catch {
            setActionError('Network error. Try again.')
            return null
        } finally {
            setBusy(false)
        }
    }

    const closeDialogs = () => {
        setConfirmOpen(false)
        setApproveOpen(false)
        setConfirmed(false)
    }

    // any_admin: reset at once. two_admins: ask a second administrator.
    const resetOrAsk = async () => {
        if (summary?.policy === 'two_admins') {
            const data = await send('/api/admin/POST/two-factor-reset-requests', {
                userId,
                identityConfirmed: true,
            })
            if (!data) return
            closeDialogs()
            onRequestsChanged?.()
            load()
            return
        }
        const data = await send('/api/admin/POST/reset-two-factor', { userId })
        if (!data) return
        setResult(data as unknown as TwoFactorResetCodeResult)
        closeDialogs()
        load()
    }

    const decide = async (decision: 'approve' | 'decline') => {
        const requestId = summary?.request?.id
        if (!requestId) return
        const data = await send('/api/admin/POST/two-factor-reset-requests/decide', { requestId, decision })
        if (!data) return
        closeDialogs()
        onRequestsChanged?.()
        load()
    }

    const makeCode = async () => {
        const requestId = summary?.request?.id
        if (!requestId) return
        const data = await send('/api/admin/POST/two-factor-reset-requests/code', { requestId })
        if (!data) return
        setResult(data as unknown as TwoFactorResetCodeResult)
        onRequestsChanged?.()
        load()
    }

    const policy = summary?.policy ?? 'any_admin'
    const request = summary?.request ?? null
    const openRequest = !!request && (request.status === 'pending' || request.status === 'approved')

    // Wrong password and code tries in a row (lib/signInLimits.ts), with a
    // button that clears them.
    const limitLine = signInLimitLine(summary?.signInLimit)
    const clearLimit = async () => {
        const data = await send('/api/admin/POST/clear-sign-in-limit', { userId })
        if (!data) return
        load()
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
                        {`A temporary code is waiting until ${when(summary.pendingReset.expiresAt)}.`}
                        {policy === 'any_admin' ? ' Resetting again replaces it.' : ''}
                    </p>
                )}

                {limitLine && (
                    <div className="flex flex-wrap items-center gap-3" data-testid="sign-in-limit">
                        <p className="text-sm text-foreground">{limitLine}</p>
                        <Button type="button" intent="outline" size="sm" disabled={busy} onClick={clearLimit}>
                            Clear sign-in lock
                        </Button>
                    </div>
                )}

                {summary && policy === 'off' && (
                    <p className="text-sm text-foreground" data-testid="two-factor-resets-off">
                        {TWO_FACTOR_RESETS_OFF}
                    </p>
                )}

                {summary && policy === 'two_admins' && request && !result && (
                    <p className="text-sm text-foreground" data-testid="two-factor-request-status">
                        {requestStatusLine(request, when)}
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
                            {`Works once, until ${when(result.expiresAt)}.`}
                        </p>
                        <p className="text-sm text-muted-foreground">
                            Give this code to the person yourself (in person or on a call). It is shown only now.
                            They sign in with their password and this code, then set up their authenticator again.
                        </p>
                    </div>
                )}

                {actionError && !confirmOpen && !approveOpen && (
                    <p className="text-sm text-red-700 dark:text-red-400">{actionError}</p>
                )}
            </CardContent>

            {summary && policy !== 'off' && !result && (
                <CardFooter className="flex flex-col items-start gap-2">
                    {summary.isSelf ? (
                        <p className="text-sm text-muted-foreground">
                            This is your own account. Ask another administrator to reset it.
                        </p>
                    ) : policy === 'two_admins' && openRequest ? (
                        request?.canDecide ? (
                            <div className="flex flex-wrap gap-2">
                                <Button
                                    type="button"
                                    intent="destructive"
                                    disabled={busy}
                                    onClick={() => { setApproveOpen(true); setActionError(null) }}
                                >
                                    <ShieldAlert className="mr-2 h-4 w-4" />
                                    Approve reset
                                </Button>
                                <Button type="button" intent="outline" disabled={busy} onClick={() => decide('decline')}>
                                    Decline
                                </Button>
                            </div>
                        ) : request?.canMakeCode ? (
                            <Button intent="primary" type="button" disabled={busy} onClick={makeCode}>
                                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                                Make temporary code
                            </Button>
                        ) : null
                    ) : (
                        <>
                            <Button
                                type="button"
                                intent="destructive"
                                onClick={() => { setConfirmOpen(true); setActionError(null) }}
                            >
                                <ShieldAlert className="mr-2 h-4 w-4" />
                                {policy === 'two_admins' ? 'Ask to reset two-factor sign-in' : 'Reset two-factor sign-in'}
                            </Button>
                            {policy === 'two_admins' && (
                                <p className="text-xs text-muted-foreground">{TWO_FACTOR_RESET_NEEDS_SECOND_ADMIN}</p>
                            )}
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
                        <DialogTitle>
                            {policy === 'two_admins'
                                ? `Ask to reset two-factor sign-in for ${name}?`
                                : `Reset two-factor sign-in for ${name}?`}
                        </DialogTitle>
                        <DialogDescription>
                            {policy === 'two_admins'
                                ? `Another administrator is asked to approve within ${TWO_FACTOR_RESET_REQUEST_HOURS} hours. ` +
                                  'When they do, the authenticator app, passkeys and backup codes stop working, the ' +
                                  'person is signed out everywhere, and you can make one temporary code for them.'
                                : 'Their authenticator app, passkeys and backup codes stop working, and they are signed ' +
                                  `out on every phone and browser. You get one temporary code that works for ${ADMIN_RESET_CODE_HOURS} hours.`}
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
                    {actionError && <p className="text-sm text-red-700 dark:text-red-400">{actionError}</p>}
                    <DialogFooter className="gap-2 pt-2">
                        <Button type="button" intent="outline" onClick={() => setConfirmOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="button" intent="destructive" onClick={resetOrAsk} disabled={!confirmed || busy}>
                            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            {policy === 'two_admins' ? 'Ask a second administrator' : 'Reset and make code'}
                        </Button>
                    </DialogFooter>
                    </div>
                </DialogContent>
            </Dialog>

            <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
                <DialogContent size="md">
                    <div className="flex flex-col gap-5">
                    <DialogHeader className="flex flex-col gap-2">
                        <DialogTitle>{`Approve the reset for ${name}?`}</DialogTitle>
                        <DialogDescription>
                            {`${request?.requestedBy?.name ?? 'Another administrator'} confirmed who this person is and asked. ` +
                                'Approving resets it now: their authenticator app, passkeys and backup codes stop working, ' +
                                'and they are signed out everywhere. Then the administrator who asked, or you, can make ' +
                                `the temporary code within ${TWO_FACTOR_RESET_REQUEST_HOURS} hours.`}
                        </DialogDescription>
                    </DialogHeader>
                    {actionError && <p className="text-sm text-red-700 dark:text-red-400">{actionError}</p>}
                    <DialogFooter className="gap-2 pt-2">
                        <Button type="button" intent="outline" onClick={() => setApproveOpen(false)}>
                            Cancel
                        </Button>
                        <Button type="button" intent="destructive" onClick={() => decide('approve')} disabled={busy}>
                            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                            Approve and reset
                        </Button>
                    </DialogFooter>
                    </div>
                </DialogContent>
            </Dialog>
        </Card>
    )
}
