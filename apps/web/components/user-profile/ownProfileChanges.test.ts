// apps/web/components/user-profile/ownProfileChanges.test.ts
//
// Own profile, follow-up to edge audit Phase 6: removing one of your own specialties (no
// admin), the remove buttons on the read-only list, and the deny confirmation sentence.

import { describe, expect, test } from "bun:test"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { DENY_CONSEQUENCES_NOTE, LAST_SPECIALTY_HINT } from "@firstline/shared/user"
import { removeOwnSpecialty, removeSpecialtyConfirm, withdrawConfirm } from "./ownProfileChanges"
import { DoctorSpecialties } from "./DoctorSpecialties"
import { denyConfirmMessage } from "@/components/adminDashboard/denyConfirm"
import { CLINICIAN } from "@firstline/shared/user"

const reply = (status: number, body: unknown) =>
    ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response

describe("removeOwnSpecialty", () => {
    test("PATCHes removeSpecialty on the person's own profile and returns the stored list", async () => {
        const calls: Array<[string, RequestInit | undefined]> = []
        const fetchImpl = (async (url: string, init?: RequestInit) => {
            calls.push([url, init])
            return reply(200, { id: "u1", doctorSpecialty: ["Spine"] })
        }) as unknown as typeof fetch
        expect(await removeOwnSpecialty("u1", "Foot & Ankle", fetchImpl)).toEqual({ ok: true, doctorSpecialty: ["Spine"] })
        expect(calls[0][0]).toBe("/api/user/u1")
        expect(calls[0][1]?.method).toBe("PATCH")
        expect(JSON.parse(String(calls[0][1]?.body))).toEqual({ removeSpecialty: "Foot & Ankle" })
    })

    test("refusals become a message; a server that gates removals points to requests", async () => {
        const gated = (async () => reply(403, { code: "ADMIN_APPROVAL_REQUIRED", error: "x" })) as unknown as typeof fetch
        const r1 = await removeOwnSpecialty("u1", "Spine", gated)
        expect(r1.ok).toBe(false)
        expect(!r1.ok && r1.error).toContain("Request a change")
        const offline = (async () => {
            throw new Error("offline")
        }) as unknown as typeof fetch
        expect((await removeOwnSpecialty("u1", "Spine", offline)).ok).toBe(false)
    })

    test("confirmation texts", () => {
        expect(removeSpecialtyConfirm("Spine").title).toBe("Remove Spine?")
        expect(removeSpecialtyConfirm("Spine").description).toContain("needs an admin")
        expect(withdrawConfirm("Triage").description).toContain("You asked for: Triage.")
    })
})

describe("read-only specialties", () => {
    const render = (
        onRemoveOwn?: (s: string) => void,
        specialties: string[] = ["Spine", "Foot & Ankle"],
        accountType: string | null = CLINICIAN,
    ) =>
        renderToStaticMarkup(
            React.createElement(DoctorSpecialties, {
                specialties: specialties as never,
                isEditing: false,
                handleSpecialtyChange: () => {},
                handleRemoveSpecialty: () => {},
                handleAddSpecialty: () => {},
                onRemoveOwn,
                accountType,
            }),
        )

    test("a doctor's last specialty has no remove button, a short hint instead", () => {
        const html = render(() => {}, ["Spine"])
        expect(html).not.toContain('aria-label="Remove Spine"')
        expect(html).toContain(LAST_SPECIALTY_HINT)
        // A triage account may remove its last one.
        const triage = render(() => {}, ["Spine"], "Triage")
        expect(triage).toContain('aria-label="Remove Spine"')
        expect(triage).not.toContain(LAST_SPECIALTY_HINT)
    })

    test("a remove button per specialty when the person may remove their own", () => {
        const html = render(() => {})
        expect(html).toContain('aria-label="Remove Spine"')
        expect(html).toContain('aria-label="Remove Foot &amp; Ankle"')
        // Inside the profile form: never a submit button.
        expect(html).not.toContain('type="submit"')
    })

    test("none without it (admins edit the list in the form instead)", () => {
        expect(render()).not.toContain("Remove")
    })
})

describe("deny confirmation (web admin)", () => {
    test("names the person or the count, then the one sentence", () => {
        expect(denyConfirmMessage("Sara Ali")).toBe(`Deny Sara Ali? ${DENY_CONSEQUENCES_NOTE}`)
        expect(denyConfirmMessage(null, 2)).toBe(`Deny 2 people? ${DENY_CONSEQUENCES_NOTE}`)
        expect(denyConfirmMessage("  ")).toBe(`Deny 1 person? ${DENY_CONSEQUENCES_NOTE}`)
    })
})
