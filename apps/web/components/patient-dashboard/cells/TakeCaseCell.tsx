// apps/web/components/patient-dashboard/cells/TakeCaseCell.tsx
"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { Button, IconButton } from "@/components/ui/button"
import { getInitials } from "@/utils/patientUtils"
import Box from "@/components/ui/box"
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@/components/ui/select"
import { Form, FormField, FormItem, FormLabel, FormControl } from "@/components/ui/form"
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useOfferedSpecialtyNames } from "@/hooks/useOfferedSpecialties"
import {Loader2, MapPinPlusInside, NotebookPen, Users, UserPlus} from "lucide-react"
import { Status } from "@/public/assets/icons/patient-dashboard/Status"
import { Priority } from "@/public/assets/icons/patient-dashboard/Priority"
import type React from "react"
import type { PatientWithMessages } from "../viewModel/types"
import { useQueryClient } from "@tanstack/react-query"
import { careTeamRoleBadge, careTeamRolesOffered, careTeamRoleWord, type CareTeamRole } from "@firstline/shared/care-team"
import { useOrg } from "@/components/org/OrgProvider"
import { ROLE_BADGE_TAILWIND } from "@/lib/care-team-tailwind"
import { updatePatient } from "@/lib/api"
import { useToast } from "@/components/hooks/useToast"
import { T } from "@firstline/shared/i18n/react"

interface TakeCaseCellProps {
    status: string
    careTeam?: { userId: string; firstName: string; lastName: string; email: string; role: string; isLead: boolean }[] | null
    session: { user: { accountType: string; email?: string } } | null
    onTakeCase: (role: string) => void
    index: number
    rows: PatientWithMessages[]
    handleArchive: () => void
    loading?: boolean
    careTeamCount?: number
}

export const TakeCaseCell: React.FC<TakeCaseCellProps> = ({
                                                              status,
                                                              careTeam,
                                                              session,
                                                              onTakeCase,
                                                              rows,
                                                              index,
                                                              handleArchive,
                                                              loading = false,
                                                              careTeamCount = 0,
                                                          }) => {
    const [modalOpen, setModalOpen] = useState(false)
    const queryClient = useQueryClient()
    const { setToast } = useToast()
    const form = useForm({
        defaultValues: {
            specialty: "",
        },
    })

    // The Refer dialog offers the organization's specialties for patients (org-modules D7).
    const referSpecialties = useOfferedSpecialtyNames("patients")
    // Words and roles follow the modules (org-modules D8): "Lead clinician" and no Assistant
    // with surgery off; the stored key stays `surgeon`.
    const org = useOrg()
    const availableRoles = careTeamRolesOffered(session?.user?.accountType || "", org)
    const leadSurgeon = careTeam?.find(m => m.isLead && m.role === "surgeon")
    const doctorInitials = leadSurgeon?.firstName && leadSurgeon?.lastName
        ? getInitials(leadSurgeon.firstName, leadSurgeon.lastName)
        : ""

    // Refer: the per-patient route, which applies the specialty and chart rules and the
    // clearance check. A refusal is shown and the dialog stays open.
    const handleReferSubmit = async (data: { specialty: string }) => {
        try {
            await updatePatient(String(rows[index]["id"]), {
                status: "Pre-Op / Cleared",
                specialties: [data.specialty],
            })
            setModalOpen(false)
            queryClient.invalidateQueries({ queryKey: ["patients", "active"] })
            queryClient.invalidateQueries({ queryKey: ["patients", "archived"] })
        } catch (error) {
            setToast({
                title: "Couldn't refer the patient",
                description: error instanceof Error ? error.message : "Please try again.",
                variant: "destructive",
            })
        }
    }

    // Not triaged yet ("Pre-Op / Not Cleared", or "New" in the telehealth set): nothing to join.
    if (status === "Pre-Op / Not Cleared" || status === "New") {
        return null
    }

    // Care under way or ended (surgical: in surgery, in-patient, discharged; telehealth:
    // follow-up, closed): show doctor initials + care team count
    if (
        status === "Peri-Op / In Surgery" ||
        status === "Post-Op / Discharged" ||
        status === "Post-Op / In-Patient" ||
        status === "Follow-up" ||
        status === "Closed"
    ) {
        return (
            <span className="flex items-center gap-1.5">
                {doctorInitials}
                {careTeamCount > 1 && (
                    <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
                        <Users className="h-3 w-3" />{careTeamCount}
                    </span>
                )}
                {/* Allow joining team even on active cases */}
                {availableRoles.length > 0 && (
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <IconButton
                                label="Join care team"
                                icon={<UserPlus />}
                                size="icon-sm"
                                className="ml-1"
                                loading={loading}
                            />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {availableRoles.map((role) => (
                                <DropdownMenuItem key={role} onSelect={() => onTakeCase(role)}>
                                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium mr-2 ${ROLE_BADGE_TAILWIND[role]}`}>
                                        {careTeamRoleBadge(role, org)}
                                    </span>
                                    {careTeamRoleWord(role, org)}
                                </DropdownMenuItem>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </span>
        )
    }

    // Pre-Op / Cleared, or In care in the telehealth set (a specialty is picked) — show role
    // picker for users with available roles
    if (status === "Pre-Op / Cleared" || status === "In care") {
        if (availableRoles.length > 0) {
            return (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button intent="primary" disabled={loading} size="sm">
                            {loading ? (
                                <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Joining...
                                </>
                            ) : (
                                <>
                                    <UserPlus className="h-3.5 w-3.5" />
                                    Join Team
                                </>
                            )}
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        {availableRoles.map((role) => (
                            <DropdownMenuItem key={role} onSelect={() => onTakeCase(role)}>
                                <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium mr-2 ${ROLE_BADGE_TAILWIND[role]}`}>
                                    {careTeamRoleBadge(role, org)}
                                </span>
                                {careTeamRoleWord(role, org)}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            )
        }
        // No available roles — show doctor initials if assigned
        return <span>{doctorInitials}</span>
    }

    // Fallback: Post-Op / In-Patient for doctors — show actions dropdown
    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button intent="outline">Actions</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                    <DropdownMenuItem onSelect={() => setModalOpen(true)}>Refer</DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleArchive}>Archive</DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>

            {modalOpen && (
                <Box className="fixed inset-0 bg-background/80 flex items-center justify-center">
                    <Box className="bg-card p-6 rounded-lg w-96 shadow-sm">
                        <h2 className="text-xl font-bold mb-4">Refer to Specialty</h2>
                        <Form {...form}>
                            <form onSubmit={form.handleSubmit(handleReferSubmit)}>
                                <FormField
                                    control={form.control}
                                    name="specialty"
                                    render={({field}) => (
                                        <FormItem>
                                            <FormLabel>Specialty</FormLabel>
                                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                                                <FormControl>
                                                    <SelectTrigger>
                                                        <SelectValue placeholder="Select a specialty"/>
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {referSpecialties.map((specialty) => (
                                                        <SelectItem key={specialty} value={specialty}>
                                                            {specialty}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </FormItem>
                                    )}
                                />
                                <Box className="mt-4 flex justify-end gap-2">
                                    <Button onClick={() => setModalOpen(false)} intent="secondary" type="button">
                                        Cancel
                                    </Button>
                                    <Button type="submit" intent="primary">
                                        <T>Status <Status/>
                                        Priority <Priority/>
                                        Specialty <MapPinPlusInside/>
                                        Notes <NotebookPen/>
                                        Submit</T>
                                    </Button>
                                </Box>
                            </form>
                        </Form>
                    </Box>
                </Box>
            )}
        </>
    );

}
