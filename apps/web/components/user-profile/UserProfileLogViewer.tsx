// apps/web/components/user-profile/UserProfileLogViewer.tsx
"use client"

// A person's profile history (own profile, or an admin looking at someone's): collapsed by
// default, since it can get long. The first open loads the newest entries, "Show more" the
// older ones (GET /api/user-profile-logs/{userId}?limit=&cursor=). Lines come from
// @firstline/shared/user, the same as the phone's.

import { useCallback, useEffect, useRef, useState } from "react"
import { useSession } from "next-auth/react"
import { Card, CardContent, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion"
import { History, Loader2 } from "lucide-react"
import { useOptionalUserProfile } from "./UserProfileContext"
import { cn } from "@/lib/utils"
import {
    appendLogPage,
    formatLogTime,
    parseLogPage,
    profileLogLines,
    profileLogPath,
    type ProfileLogEntry,
} from "@firstline/shared/user"

interface UserProfileLogViewerProps {
    userId?: string // Optional - if provided, only show logs for this user
    className?: string
    /** Start expanded (e.g. inside a dialog that exists only to show the log). */
    defaultOpen?: boolean
}

export function UserProfileLogViewer({ userId, className, defaultOpen = false }: UserProfileLogViewerProps) {
    const { data: session } = useSession()
    const viewerId = session?.user?.id ?? null
    const lastUpdate = useOptionalUserProfile()?.lastUpdate
    const [open, setOpen] = useState(defaultOpen)
    const [entries, setEntries] = useState<ProfileLogEntry[]>([])
    const [nextCursor, setNextCursor] = useState<string | null>(null)
    const [loaded, setLoaded] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const loadingRef = useRef(false)

    const load = useCallback(
        async (cursor: string | null) => {
            if (!userId || loadingRef.current) return
            loadingRef.current = true
            setIsLoading(true)
            setError(null)
            try {
                const response = await fetch(`/api${profileLogPath(userId, cursor)}`, { credentials: "same-origin" })
                if (!response.ok) throw new Error(String(response.status))
                const page = parseLogPage(await response.json())
                setEntries((shown) => (cursor ? appendLogPage(shown, page) : page.logs))
                setNextCursor(page.nextCursor)
                setLoaded(true)
            } catch {
                setError("Could not load the history. Try again.")
            } finally {
                loadingRef.current = false
                setIsLoading(false)
            }
        },
        [userId],
    )

    // Something on the page changed the profile: start over (now if open, else on next open).
    const seenUpdate = useRef(lastUpdate)
    useEffect(() => {
        if (seenUpdate.current === lastUpdate) return
        seenUpdate.current = lastUpdate
        setLoaded(false)
        setEntries([])
        setNextCursor(null)
    }, [lastUpdate])

    useEffect(() => {
        if (open && !loaded && !error) void load(null)
    }, [open, loaded, error, load])

    if (!userId) {
        return null
    }

    const rows = entries
        .map((e) => ({ id: e.id, when: formatLogTime(e.changedAt), lines: profileLogLines(e, { viewerId, accountTypeWords: true }) }))
        .filter((r) => r.lines.length > 0)

    return (
        <Card className={cn("w-full max-w-3xl mx-auto", className)} backgroundColor="card" shadowSize="lg">
            <Accordion
                type="single"
                collapsible
                value={open ? "logs" : ""}
                onValueChange={(v) => setOpen(v === "logs")}
            >
                <AccordionItem value="logs" className="border-none">
                    <AccordionTrigger className="px-6 py-4" data-testid="profile-log-toggle">
                        <div className="flex items-center gap-2 transition-colors border border-border p-2 rounded-2xl hover:bg-accent hover:text-accent-foreground">
                            <History className="h-5 w-5 text-primary"/>
                            <CardTitle className="text-xl text-foreground">Profile history</CardTitle>
                        </div>
                    </AccordionTrigger>
                    <AccordionContent>
                        <CardContent>
                            <div className="flex flex-col gap-3" data-testid="profile-log-body">
                                {rows.map((row) => (
                                    <div key={row.id} className="border-t border-border pt-3 first:border-t-0 first:pt-0">
                                        <div className="text-xs text-muted-foreground">{row.when}</div>
                                        {row.lines.map((line, i) => (
                                            <p key={i} className="text-sm text-foreground">{line}</p>
                                        ))}
                                    </div>
                                ))}
                                {loaded && rows.length === 0 && !error && (
                                    <p className="text-sm text-muted-foreground">No changes yet.</p>
                                )}
                                {error && (
                                    <div className="flex flex-col items-start gap-2">
                                        <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
                                        <Button type="button" variant="outline" size="sm" onClick={() => void load(loaded ? nextCursor : null)}>
                                            Try again
                                        </Button>
                                    </div>
                                )}
                                {isLoading && (
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
                                    </div>
                                )}
                                {!isLoading && !error && nextCursor && (
                                    <div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => void load(nextCursor)}
                                            data-testid="profile-log-more"
                                        >
                                            Show more
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </AccordionContent>
                </AccordionItem>
            </Accordion>
        </Card>
    )
}
