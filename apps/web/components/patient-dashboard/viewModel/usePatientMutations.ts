// @ts-nocheck
// apps/web/components/patient-dashboard/viewModel/usePatientMutations.ts
"use client"

import { useCallback, type Dispatch, type SetStateAction } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import axios from "axios"
import { ClearanceMissingError, updatePatient } from "@/lib/api"
import { useToast } from "@/components/hooks/useToast"
import type { Patient } from "@/db/schema/patients"
import type { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum"
import type { PatientWithMessages, SpecialtyChangeParams, StatusChangeParams, LoadingStates } from "./types"
import { careTeamRoleWord, type CareTeamRole } from "@firstline/shared/care-team"
import { useOrg } from "@/components/org/OrgProvider"
import { isTriage } from "@firstline/shared/user"
import { addDays, dayInZone } from "@firstline/shared/my-cases"
import * as casesApi from "@/components/my-cases/casesApi"
import { caseToStart } from "@/components/my-cases/caseListView"
import { SURGERY_MODULE, useModule } from "@/components/modules/useModule"
import { closedStatusFor, isClosedStatus, statusSetFor } from "@firstline/shared/patient"
import { refreshLookFirst } from "@/components/medgemma/useLookFirst"
import { t } from "@firstline/shared/i18n"

const getPatientId = (patient: any) => {
    return patient.id?.toString() || ""
}

export function usePatientMutations(
    session: any,
    setLoadingStates: Dispatch<SetStateAction<LoadingStates>>,
    sortedAndFilteredRows: PatientWithMessages[],
    triggerToast: (message: string) => void,
) {
    const queryClient = useQueryClient()
    const { setToast } = useToast()
    const surgeryOn = useModule(SURGERY_MODULE)
    // Care-team words follow the modules (org-modules D8).
    const org = useOrg()
    // The organization's status set (org-modules D5): Archive stores its closing value.
    const statusSet = statusSetFor(surgeryOn)

    // Mutation for updating patient specialty (one name, or the whole list: the narrow-screen
    // drawer's Done saves up to two)
    const specialtyMutation = useMutation({
        mutationFn: async ({ patientId, specialty }: SpecialtyChangeParams) => {
            return axios.patch(
                `/api/patient/${patientId}/triage`,
                Array.isArray(specialty) ? { specialties: specialty } : { specialty },
            )
        },
        onSuccess: () => {
            return Promise.all([
                queryClient.invalidateQueries({ queryKey: ["patients", "active"] }),
                // A specialty is triage: MedGemma's look-first mark clears now.
                refreshLookFirst(queryClient),
            ])
        },
    })

    // Mutation for updating patient status
    const statusMutation = useMutation({
        mutationFn: async (params: StatusChangeParams) => {
            return updatePatient(params.id, params.data)
        },
        onSuccess: (_, variables) => {
            // A done status ends the look-first mark too.
            void refreshLookFirst(queryClient)
            // A closing status (either set) moves the patient to the archive list.
            if (isClosedStatus(variables.data.status)) {
                return Promise.all([
                    queryClient.invalidateQueries({ queryKey: ["patients", "active"] }),
                    queryClient.invalidateQueries({ queryKey: ["patients", "archived"] }),
                ])
            } else {
                return queryClient.invalidateQueries({ queryKey: ["patients", "active"] })
            }
        },
    })

    // Simple specialty change function - just updates the specialty -- does NOT send notifications
    const handleSpecialtyChange = useCallback(
        async (patientId: string, specialty: DoctorSpecialtyList | DoctorSpecialtyList[]) => {
            setLoadingStates((prev) => ({ ...prev, [patientId]: "specialty" }))

            try {
                console.log(`Updating specialty for patient ${patientId} to ${specialty}`)
                const response = await specialtyMutation.mutateAsync({ patientId, specialty })

                if (response.status !== 200) {
                    setToast({
                        title: "Update Failed",
                        description: "Failed to update patient's specialty.",
                        variant: "error",
                    })
                }
            } catch (error) {
                console.error("Error updating specialty:", error)
                setToast({
                    title: "Error",
                    description: "An error occurred while updating the specialty.",
                    variant: "destructive",
                })
            } finally {
                setLoadingStates((prev) => ({ ...prev, [patientId]: false }))
            }
        },
        [specialtyMutation, setLoadingStates, setToast],
    )

    const handleStatusChange = useCallback(
        async (value: Patient["status"], row: PatientWithMessages, index?: number) => {
            const patientId = getPatientId(row)
            console.log("🔴 handleStatusChange called:", { value, patientId, index })

            setLoadingStates((prev) => ({ ...prev, [patientId]: "status" }))

            // Start with the existing values
            let newTriagedBy = row.triagedBy || {}

            if (value === "Pre-Op / Not Cleared" || value === "New") {
                newTriagedBy = {}
            } else if (value === "Pre-Op / Cleared") {
                if (!isTriage(session?.user?.accountType)) {
                    triggerToast("You do not have the correct permissions to triage patients")
                    setLoadingStates((prev) => ({ ...prev, [patientId]: false }))
                    return
                }
                newTriagedBy = {
                    firstName: session?.user?.firstName,
                    lastName: session?.user?.lastName,
                    email: session?.user?.email,
                }
            } else if (value === "Peri-Op / In Surgery") {
                if (isTriage(session?.user?.accountType)) {
                    triggerToast("You must be a clinician to take this patient.")
                    setLoadingStates((prev) => ({ ...prev, [patientId]: false }))
                    return
                }
                // Starting a case is the surgery module's (org-modules seam, components/modules):
                // with the module off the status is saved like any other, below.
                if (surgeryOn) {
                    // Since My cases (docs/features/my-cases D7) only starting a case moves the
                    // patient to Peri-Op / In Surgery: start the patient's case through the start
                    // route (the nearest planned one, today first).
                    try {
                        const today = dayInZone(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone)
                        const list = await casesApi.listCases({
                            missionId: row.missionId ?? null,
                            from: addDays(today, -7),
                            to: addDays(today, 7),
                        })
                        const toStart = caseToStart(list.cases, patientId, today)
                        if (!toStart) {
                            setToast({
                                title: "No case to start",
                                description: "Plan a case for this patient (chart, Cases) and start it there or on the Theatre list.",
                                variant: "default",
                            })
                            return
                        }
                        await casesApi.startCase(toStart.id)
                        setToast({ title: "Case started", description: `${toStart.operation}: the patient is now Peri-Op / In Surgery.`, variant: "success" })
                        await Promise.all([
                            queryClient.invalidateQueries({ queryKey: ["patients", "active"] }),
                            queryClient.invalidateQueries({ queryKey: ["case-list"] }),
                        ])
                    } catch (error) {
                        setToast({
                            title: "Case not started",
                            description: error instanceof Error ? error.message : "Try again.",
                            variant: "destructive",
                        })
                        console.error(error)
                    } finally {
                        setLoadingStates((prev) => ({ ...prev, [patientId]: false }))
                    }
                    return
                }
            }

            try {
                await statusMutation.mutateAsync({
                    id: patientId,
                    data: { status: value, triagedBy: newTriagedBy },
                })
            } catch (error) {
                // A clearance the organization asks for is missing: say which one.
                if (error instanceof ClearanceMissingError) {
                    setToast({ title: "Status not changed", description: error.message, variant: "default" })
                }
                console.error(error)
            } finally {
                setLoadingStates((prev) => ({ ...prev, [patientId]: false }))
            }
        },
        [session, statusMutation, triggerToast, setToast, setLoadingStates, queryClient, surgeryOn],
    )

    const handleTakeCase = useCallback(
        async (index: number, role: CareTeamRole = "surgeon") => {
            const patient = sortedAndFilteredRows[index]
            const patientId = getPatientId(patient)

            try {
                setLoadingStates((prev) => ({ ...prev, [patientId]: true }))

                // Call the take-case endpoint with role
                const response = await axios.post(`/api/patient/${patientId}/take-case`, { role })

                if (response.status === 200) {
                    // Invalidate queries to refresh data
                    const invalidations = [
                        queryClient.invalidateQueries({ queryKey: ["patients", "active"] })
                    ]

                    // If a thread was assigned, also invalidate the user messages query
                    if (response.data.threadAssigned) {
                        invalidations.push(queryClient.invalidateQueries({ queryKey: ["userMessages"] }))
                    }

                    await Promise.all(invalidations)

                    setToast({
                        title: "Joined Care Team",
                        description: t("You joined as {role}.", { role: careTeamRoleWord(role, org) }),
                        variant: "success",
                    })
                }
            } catch (error) {
                console.error("Error joining care team:", error)
                setToast({
                    title: "Error",
                    description: "Failed to join care team. Please try again.",
                    variant: "destructive",
                })
            } finally {
                setLoadingStates((prev) => ({ ...prev, [patientId]: false }))
            }
        },
        [queryClient, sortedAndFilteredRows, setToast, setLoadingStates, org],
    )

    const handleArchive = useCallback(
        async (index: number) => {
            const patient = sortedAndFilteredRows[index]

            try {
                await statusMutation.mutateAsync({
                    id: getPatientId(patient),
                    data: { status: closedStatusFor(statusSet) },
                })
            } catch (error) {
                console.log(error)
            }
        },
        [statusMutation, sortedAndFilteredRows, statusSet],
    )

    return {
        handleSpecialtyChange, // Only export the simple specialty change function
        handleStatusChange,
        handleTakeCase,
        handleArchive,
    }
}
