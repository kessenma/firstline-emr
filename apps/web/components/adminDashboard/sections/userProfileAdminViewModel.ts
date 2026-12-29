// apps/web/components/adminDashboard/sections/userProfileAdminViewModel.ts
"use client"

// apps/web/components/adminDashboard/sections/userProfileAdminViewModel.ts

import { useState, useCallback, useEffect, useRef } from "react"
import { useForm } from "react-hook-form"
import {
    type UserProfileFormValues,
    userProfileSchema,
    type UserProfileViewModel,
} from "@/components/user-profile/UserProfileViewModel"
import { zodResolver } from "@hookform/resolvers/zod"
import { useSession } from "next-auth/react"
import { useToast } from "@/components/hooks/useToast"
import type { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum"
import { useProfileMedicalLicense } from "@/components/user-profile/viewModel/useProfileMedicalLicense"
import { mayResetForm, profilePatchBody } from "@/components/user-profile/viewModel/profilePatch"

export function useUserProfileAdminViewModel(userId?: string): UserProfileViewModel {
    const { data: session, status: sessionStatus } = useSession()
    const { setToast } = useToast()
    const methods = useForm<UserProfileFormValues>({
        resolver: zodResolver(userProfileSchema),
    })
    const [profile, setProfile] = useState<UserProfileFormValues | null>(null)
    const [isLoading, setIsLoading] = useState(false)
    const [isEditing, setIsEditing] = useState(false)
    const isEditingRef = useRef(isEditing)
    isEditingRef.current = isEditing
    const [isCopied, setIsCopied] = useState(false)
    const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle")
    const [specialties, setSpecialties] = useState<string[]>([])
    const [languages, setLanguages] = useState<string[]>([])

    useEffect(() => {
        if (profile?.languages) {
            setLanguages(profile.languages)
        }
    }, [profile?.languages])

    // Keyed on the signed-in user's id and token, not the session object: next-auth hands out
    // a new session on every tab focus, which reloaded this and reset the form (ST-19).
    const sessionUserId = session?.user?.id
    const sessionToken = session?.user?.token
    const fetchProfile = useCallback(async () => {
        if (sessionStatus === "loading") {
             return;
        }

        if (userId && sessionUserId) {
            setIsLoading(true)
            setStatus("loading")
            try {
                // Determine which API endpoint to use based on whether it's an admin view or not
                const endpoint = `/api/user/${userId}`

                const headers: HeadersInit = {
                    "Content-Type": "application/json",
                }

                // Add authorization token if available
                if (sessionToken) {
                    headers["Authorization"] = `Bearer ${sessionToken}`
                }

                const res = await fetch(endpoint, { headers })

                if (!res.ok) {
                    throw new Error("Failed to fetch user")
                }
                const data = await res.json()
                // While editing, the loaded copy is what Save compares against: leave both
                // it and the form alone (ST-19).
                if (mayResetForm(isEditingRef.current)) {
                    setProfile(data)
                    setSpecialties(data.doctorSpecialty || [])
                    setLanguages(data.languages || [])
                    methods.reset(data)
                }
                setStatus("success")
            } catch (error) {
                console.error("Error fetching user:", error)
                setStatus("error")
            } finally {
                setIsLoading(false)
            }
        } else {
            setStatus("error")
        }
    }, [userId, sessionUserId, sessionToken, methods, sessionStatus])

    // Add useEffect to call fetchProfile when component mounts or userId/session changes
    useEffect(() => {
        fetchProfile()
    }, [fetchProfile])

    const handleEdit = useCallback(() => setIsEditing(true), [])

    const handleCancelEdit = useCallback(() => {
        setIsEditing(false)
        methods.reset(profile || undefined)
    }, [methods, profile])

    const handleSpecialtyChange = useCallback((index: number, value: DoctorSpecialtyList) => {
        setSpecialties((prevSpecialties) => {
            const updatedSpecialties = [...prevSpecialties]
            updatedSpecialties[index] = value
            return updatedSpecialties
        })
    }, [])

    const handleSubmit = useCallback(
        async (data: UserProfileFormValues) => {
            setIsLoading(true)
            console.log("Admin submitting languages:", data.languages)
            try {
                // Determine which API endpoint to use based on whether it's an admin view or not
                const endpoint = `/api/user/${data.id}`

                const headers: HeadersInit = {
                    "Content-Type": "application/json",
                }

                // Add authorization token if available
                if (session?.user?.token) {
                    headers["Authorization"] = `Bearer ${session.user.token}`
                }

                // Only what the admin changed (ST-21): the whole form carried every value it
                // loaded, so a change made elsewhere meanwhile was written back. Specialties come
                // from the form, which is the list the admin added to and removed from.
                const body = profilePatchBody(profile ?? {}, {
                    ...data,
                    doctorSpecialty: data.doctorSpecialty || [],
                    languages: data.languages || [], // Get languages from form data instead of state
                })
                if (Object.keys(body).length === 0) {
                    setIsEditing(false)
                    setIsLoading(false)
                    return
                }
                const response = await fetch(endpoint, {
                    method: "PATCH",
                    headers,
                    body: JSON.stringify(body),
                })

                if (response.ok) {
                    const updatedProfile = await response.json()
                    console.log("Updated user fields:", Object.keys(body))

                    const merged = { ...(profile ?? {}), ...updatedProfile }
                    setProfile(merged)
                    setSpecialties(updatedProfile.doctorSpecialty || [])
                    setLanguages(updatedProfile.languages || [])
                    methods.reset(merged)

                    setToast({
                        title: "Success",
                        description: "User updated successfully.",
                        variant: "default",
                    })
                    setIsEditing(false)
                } else {
                    // PATCH /api/user/{id} explains a refusal in `error`.
                    const errorData = await response.json().catch(() => ({}))
                    setToast({
                        title: "Error",
                        description: errorData.error || errorData.message || "Failed to update user.",
                        variant: "destructive",
                    })
                }
            } catch (error: any) {
                setToast({
                    title: "Error",
                    description: error.message || "Failed to update user.",
                    variant: "destructive",
                })
            }
            setIsLoading(false)
        },
        [session?.user, setToast, methods, profile],
    )

    const copyToClipboard = useCallback(() => {
        if (profile) {
            navigator.clipboard.writeText(profile.id).then(() => {
                setIsCopied(true)
                setTimeout(() => setIsCopied(false), 2000)
            })
        }
    }, [profile])



    const handleRemoveSpecialty = useCallback(
        async (specialty: string) => {
            if (!profile || !specialty) return

            setIsLoading(true)

            try {
                // Determine which API endpoint to use based on whether it's an admin view or not
                const endpoint = `/api/user/${profile.id}`

                const headers: HeadersInit = {
                    "Content-Type": "application/json",
                }

                // Add authorization token if available
                if (session?.user?.token) {
                    headers["Authorization"] = `Bearer ${session.user.token}`
                }

                const response = await fetch(endpoint, {
                    method: "PATCH",
                    headers,
                    body: JSON.stringify({
                        removeSpecialty: specialty,
                    }),
                })

                if (response.ok) {
                    const updatedProfile = await response.json()
                    setProfile(updatedProfile)
                    setSpecialties(updatedProfile.doctorSpecialty || []) // Update specialties
                } else {
                    console.error("Failed to remove specialty")
                }
            } catch (error) {
                console.error("Error removing specialty:", error)
            } finally {
                setIsLoading(false)
            }
        },
        [profile, session?.user],
    )

    // Medical license functionality
    const {
        medicalLicenses,
        isLoadingLicense,
        licenseError,
        isMedicalLicenseModalOpen,
        handleViewMedicalLicense,
        handleCloseMedicalLicenseModal,
        isMedicalLicenseUploadModalOpen,
        handleOpenMedicalLicenseUploadModal,
        handleCloseMedicalLicenseUploadModal,
        handleUploadSuccess,
    } = useProfileMedicalLicense(profile, session)

    return {
        setProfile,
        profile,
        specialties,
        setSpecialties,
        languages,
        setLanguages,
        handleSpecialtyChange,
        handleRemoveSpecialty,
        isEditing,
        isLoading,
        isCopied,
        methods,
        handleEdit,
        handleCancelEdit,
        handleSubmit,
        copyToClipboard,
        status,
        // Medical License properties
        medicalLicenses,
        isLoadingLicense,
        licenseError,
        isMedicalLicenseModalOpen,
        handleViewMedicalLicense,
        handleCloseMedicalLicenseModal,
        isMedicalLicenseUploadModalOpen,
        handleOpenMedicalLicenseUploadModal,
        handleCloseMedicalLicenseUploadModal,
        handleUploadSuccess,
        // Passkey properties (not used in admin view, but required by interface)
        passkeys: [],
        isLoadingPasskeys: false,
        passkeyError: null,
        passkeySupported: false,
        isAddingPasskey: false,
        deletingPasskeyId: null,
        handleAddPasskey: async () => {},
        handleDeletePasskey: async () => {},
        clearPasskeyError: () => {},
    }
}
