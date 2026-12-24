// apps/web/components/adminDashboard/sections/forgot-password/TwoFactorResetRequestsCard.tsx
//
// Two-factor resets waiting for a second administrator, or approved and the
// code not made yet (organization setting "two_admins"). Shown at the top of
// Password & 2FA Reset only when there are some; "Open" finds the person so
// the card below can approve, decline or make the code.
'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { requestStatusLine, type TwoFactorResetRequestList } from '@firstline/shared/2fa'

interface Props {
    token?: string
    /** Changes when a request was made or answered elsewhere on the page. */
    refreshKey: number
    onOpen: (email: string) => void
}

const when = (iso: string) => new Date(iso).toLocaleString()

export function TwoFactorResetRequestsCard({ token, refreshKey, onOpen }: Props) {
    const [list, setList] = useState<TwoFactorResetRequestList | null>(null)

    const load = useCallback(async () => {
        try {
            const res = await fetch('/api/admin/GET/two-factor-reset-requests', {
                headers: token ? { Authorization: `Bearer ${token}` } : {},
            })
            if (!res.ok) return setList(null)
            setList((await res.json()) as TwoFactorResetRequestList)
        } catch {
            setList(null)
        }
    }, [token])

    useEffect(() => {
        load()
    }, [load, refreshKey])

    if (!list || list.policy !== 'two_admins' || list.requests.length === 0) return null

    return (
        <Card data-testid="two-factor-requests">
            <CardHeader>
                <CardTitle>Two-factor resets waiting</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
                {list.requests.map((r) => (
                    <div
                        key={r.id}
                        className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                        <div className="flex flex-col gap-1">
                            <p className="text-sm font-medium text-foreground">{`${r.user.name} (${r.user.email})`}</p>
                            <p className="text-sm text-muted-foreground">{requestStatusLine(r, when)}</p>
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={() => onOpen(r.user.email)}>
                            Open
                        </Button>
                    </div>
                ))}
            </CardContent>
        </Card>
    )
}
