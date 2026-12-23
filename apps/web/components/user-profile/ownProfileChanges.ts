// apps/web/components/user-profile/ownProfileChanges.ts
//
// The web profile's own-account actions that need no admin (follow-up to edge audit
// Phase 6): removing one of your own specialties (PATCH /api/user/{id} { removeSpecialty })
// and withdrawing an open request (the hook does that one). Cookie session, same origin.

import { ADMIN_APPROVAL_REQUIRED } from "@firstline/shared/user"

export type RemoveSpecialtyResult =
    | { ok: true; doctorSpecialty: string[] }
    | { ok: false; error: string }

export async function removeOwnSpecialty(
    userId: string,
    specialty: string,
    fetchImpl: typeof fetch = fetch,
): Promise<RemoveSpecialtyResult> {
    let res: Response
    try {
        res = await fetchImpl(`/api/user/${encodeURIComponent(userId)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({ removeSpecialty: specialty }),
        })
    } catch {
        return { ok: false, error: "No connection to the server. Try again." }
    }
    const body = await res.json().catch(() => null)
    if (!res.ok) {
        if (res.status === 403 && body?.code === ADMIN_APPROVAL_REQUIRED) {
            return { ok: false, error: 'This server asks an admin for every specialty change. Use "Request a change".' }
        }
        return { ok: false, error: body?.error || "Could not remove the specialty. Try again." }
    }
    const list = Array.isArray(body?.doctorSpecialty)
        ? body.doctorSpecialty.filter((s: unknown): s is string => typeof s === "string")
        : []
    return { ok: true, doctorSpecialty: list }
}

/** The confirmation texts (same as the phone's). */
export const removeSpecialtyConfirm = (specialty: string) => ({
    title: `Remove ${specialty}?`,
    description: "Adding it back later needs an admin to approve it.",
})

export const withdrawConfirm = (asked: string | null) => ({
    title: "Withdraw this request?",
    description: asked
        ? `You asked for: ${asked}. An admin won't see it any more; you can send a new one later.`
        : "An admin won't see it any more; you can send a new one later.",
})
