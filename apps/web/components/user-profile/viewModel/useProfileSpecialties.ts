// apps/web/components/user-profile/viewModel/useProfileSpecialties.ts
"use client"

import { useCallback } from "react"
import type { Session } from "next-auth"
import type { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum"
import type { UserProfileFormValues } from "./types"
import { removeOwnSpecialty, type RemoveSpecialtyResult } from "../ownProfileChanges"

export function useProfileSpecialties(
    specialties: string[],
    setSpecialties: (specialties: string[] | ((prev: string[]) => string[])) => void,
    profile: UserProfileFormValues | null,
    setIsLoading: (value: boolean) => void,
    setProfile: (profile: UserProfileFormValues) => void,
    session: Session | null,
    update: (data?: any) => Promise<Session | null>,
) {
    const handleSpecialtyChange = useCallback(
        (index: number, value: DoctorSpecialtyList) => {
            setSpecialties((prevSpecialties) => {
                const updatedSpecialties = [...prevSpecialties]
                updatedSpecialties[index] = value
                return updatedSpecialties
            })
        },
        [setSpecialties],
    )

    // A person removes one of their own specialties: no admin needed (adding one back is a
    // request). The reply holds only some profile fields, so it is laid over the loaded profile.
    const handleRemoveSpecialty = useCallback(
        async (specialty: string): Promise<RemoveSpecialtyResult> => {
            if (!profile || !specialty) return { ok: false, error: "Nothing to remove." }
            const result = await removeOwnSpecialty(profile.id, specialty)
            if (result.ok) {
                setProfile({ ...profile, doctorSpecialty: result.doctorSpecialty as DoctorSpecialtyList[] })
                setSpecialties(result.doctorSpecialty)
            }
            return result
        },
        [profile, setProfile, setSpecialties],
    )

    return {
        handleSpecialtyChange,
        handleRemoveSpecialty,
    }
}

