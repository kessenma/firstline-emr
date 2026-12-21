// apps/web/components/user-profile/viewModel/useProfileSpecialties.ts
"use client"

import { useState, useEffect, useRef } from "react"
import type { Session } from "next-auth"
import type { UseFormReturn } from "react-hook-form"
import type { UserProfileFormValues } from "./types"
import { mayResetForm, profileLoadKey } from "./profilePatch"

export function useProfileState(
    session: Session | null,
    status: string,
    methods: UseFormReturn<UserProfileFormValues>,
) {
    const [profile, setProfile] = useState<UserProfileFormValues | null>(null)
    const [isEditing, setIsEditing] = useState(false)
    const [isLoading, setIsLoading] = useState(false)
    const [isCopied, setIsCopied] = useState(false)
    const [specialties, setSpecialties] = useState<string[]>([])
    const [languages, setLanguages] = useState<string[]>([])
    const [countries, setCountries] = useState<string[]>([])

    // Read inside the load without making it a dependency: the load must not re-run when
    // editing starts or stops.
    const isEditingRef = useRef(isEditing)
    isEditingRef.current = isEditing

    // Keyed on the user's id, not the session object: next-auth hands out a new session on
    // every tab focus, which re-ran this and reset the form while the person typed (ST-19).
    const loadKey = profileLoadKey(status, session?.user?.id)

    useEffect(() => {
        if (!loadKey) return
        setIsLoading(true)
        fetch(`/api/user/${loadKey}`)
            .then((res) => res.json())
            .then((data) => {
                // While editing, the loaded copy is what Save compares against: leave both it
                // and the form alone.
                if (mayResetForm(isEditingRef.current)) {
                    setProfile(data)
                    setSpecialties(data.doctorSpecialty || [])
                    setLanguages(data.languages || [])
                    setCountries(data.countries || [])
                    methods.reset(data)
                }
                setIsLoading(false)
            })
            .catch((error) => {
                console.error("Error fetching profile:", error)
                setIsLoading(false)
            })
    }, [loadKey, methods])

    return {
        profile,
        setProfile,
        isEditing,
        setIsEditing,
        isLoading,
        setIsLoading,
        isCopied,
        setIsCopied,
        specialties,
        setSpecialties: setSpecialties as (specialties: string[] | ((prev: string[]) => string[])) => void,
        languages,
        setLanguages: setLanguages as (languages: string[] | ((prev: string[]) => string[])) => void,
        countries,
        setCountries,
    }
}
