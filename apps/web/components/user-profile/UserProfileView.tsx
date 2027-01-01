// apps/web/components/user-profile/UserProfileView.tsx
"use client"

import { useState, useEffect } from "react"
import { FormProvider } from "react-hook-form"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button, IconButton } from "@/components/ui/button"
import {Pencil, Settings2, User, X, FileText, Fingerprint, Globe, Clock, Loader2, MessageSquare, ShieldCheck, ChevronDown, ChevronUp, Bell, KeyRound} from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import type { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum"
import { useOfferedSpecialtyNames } from "@/hooks/useOfferedSpecialties"
import { useUserProfileViewModel, type UserProfileFormValues, type UserProfileViewModel } from "./UserProfileViewModel"
import { useUserProfileAdminViewModel } from "@/components/adminDashboard/sections/userProfileAdminViewModel"
import { UserProfileSkeleton } from "@/components/user-profile/userProfileSkeleton"
import { ProfileHeader } from "./ProfileHeader"
import { ProfileFields } from "./ProfileFields"
import { DoctorSpecialties } from "./DoctorSpecialties"
import { MedicalLicenseModal } from "@/components/adminDashboard/MedicalLicenseModal"
import { ConfirmModal } from "@/components/ui/modal"
import { MedicalLicenseUploadModal } from "@/components/user-profile/MedicalLicenseUploadModal"
import { UserPhotoUploadModal } from "@/components/user-profile/UserPhotoUploadModal"
import { PasskeyManagement } from "./PasskeyManagement"
import { TotpManagement } from "./TotpManagement"
import { BackupCodes } from "./BackupCodes"
import { twoFactorNoticeFromSearch, type TwoFactorNotice } from "./twoFactorNotice"
import { AudioRecorderTest } from "./AudioRecorderTest"
import { FeedbackSubmissionModal } from "./FeedbackSubmissionModal"
import { NotificationSettings } from "./NotificationSettings"
import { UseTheAppCard } from "./UseTheAppCard"
import { TelegramSignInNote } from "./TelegramSignInNote"
import { ChangePasswordForm } from "./ChangePasswordForm"
import { MyFeedbackList } from "./MyFeedbackList"
import { useMissionJoinRequests } from "./useMissionJoinRequests"
import { MissionInfoSheet } from "./MissionInfoSheet"
import type { MissionUrl, MissionHospital } from "@/db/schema/missions"
import { useSession } from "next-auth/react"
import { DemoAccountBox } from "@/components/demo/DemoAccountBox"
import { StartHereProfile } from "@/components/start-here/StartHereProfile"
import { describeGatedValue, isClinician, pendingRequestFor, pendingLine, type AdminGatedProfileField } from "@firstline/shared/user"
import { useProfileUpdateRequests } from "./useProfileUpdateRequests"
import { missionPhrases } from "@firstline/shared/org"
import { useOrg } from "@/components/org/OrgProvider"
import { ProfileChangeRequestDialog } from "./ProfileChangeRequestDialog"
import { removeSpecialtyConfirm, withdrawConfirm } from "./ownProfileChanges"
import { useOptionalUserProfile } from "./UserProfileContext"

interface UserProfileViewProps {
    isAdmin?: boolean
    userId?: string
}

export function UserProfileView({ isAdmin = false, userId }: UserProfileViewProps) {
    const vmUser: UserProfileViewModel = useUserProfileViewModel()
    const vmAdmin: UserProfileViewModel = useUserProfileAdminViewModel(userId)
    const vm: UserProfileViewModel = isAdmin ? vmAdmin : vmUser
    const [isPhotoUploadModalOpen, setIsPhotoUploadModalOpen] = useState(false)
    const [isFeedbackModalOpen, setIsFeedbackModalOpen] = useState(false)
    const [isMyFeedbackOpen, setIsMyFeedbackOpen] = useState(false)
    const [is2faExpanded, setIs2faExpanded] = useState(false)
    // After a sign-in with a recovery code the sign-in page sends people
    // here with ?twoFactor=…: open this section and say what to do next.
    const [twoFactorNotice, setTwoFactorNotice] = useState<TwoFactorNotice | null>(null)
    useEffect(() => {
        if (isAdmin) return
        const notice = twoFactorNoticeFromSearch(window.location.search)
        if (!notice) return
        setTwoFactorNotice(notice)
        setIs2faExpanded(true)
    }, [isAdmin])
    useEffect(() => {
        if (!twoFactorNotice || !is2faExpanded) return
        // The section appears once the profile has loaded.
        let tries = 0
        const timer = window.setInterval(() => {
            const el = document.getElementById("manage-2fa")
            tries += 1
            if (el || tries > 50) window.clearInterval(timer)
            el?.scrollIntoView({ behavior: "smooth", block: "start" })
        }, 200)
        return () => window.clearInterval(timer)
    }, [twoFactorNotice, is2faExpanded])
    const [isPasswordExpanded, setIsPasswordExpanded] = useState(false)
    const [passwordChanged, setPasswordChanged] = useState<string | null>(null)
    const [isNotificationsExpanded, setIsNotificationsExpanded] = useState(false)
    const specialties = (vm.methods.watch("doctorSpecialty") || []) as DoctorSpecialtyList[]
    // Hooks stay above the early returns below.
    const offeredSpecialties = useOfferedSpecialtyNames("people")
    // Account type and specialties (edge audit Phase 6): an admin edits them (here, or on
    // someone's profile from the admin area); anyone else asks with "Request a change".
    const { data: session } = useSession()
    const canEditGated = isAdmin || session?.user?.isAdmin === true
    const changeRequests = useProfileUpdateRequests({ enabled: !canEditGated })
    const [requestField, setRequestField] = useState<AdminGatedProfileField | null>(null)
    // Withdrawing an open request / removing an own specialty: asked first, then a short note.
    const [confirmAction, setConfirmAction] = useState<
        { kind: "withdraw"; field: AdminGatedProfileField } | { kind: "remove"; specialty: string } | null
    >(null)
    const [ownActionBusy, setOwnActionBusy] = useState(false)
    const [ownActionNote, setOwnActionNote] = useState<{ ok: boolean; text: string; field: AdminGatedProfileField } | null>(null)
    // The profile history below reloads after either (outside the profile page there is none).
    const profileContext = useOptionalUserProfile()
    const profileMissions = (vm.profile as any)?.missions as string[] | null | undefined
    // Missions in the organisation's word (a telehealth demo visitor reads Program).
    const missionWords = missionPhrases(useOrg().missionWord)

    interface MissionData {
        id: string;
        name: string;
        country: string;
        city: string | null;
        hospitals: MissionHospital[] | null;
        description: string | null;
        status: string;
        startDate: string | null;
        endDate: string | null;
        urls: MissionUrl[] | null;
    }
    const [selectedMissionForInfo, setSelectedMissionForInfo] = useState<MissionData | null>(null)
    const [missionToLeave, setMissionToLeave] = useState<{ id: string; name: string } | null>(null)
    const [isLeavingMission, setIsLeavingMission] = useState(false)
    const joinRequests = useMissionJoinRequests(profileMissions)

    const handleLeaveMission = async () => {
        if (!missionToLeave) return
        setIsLeavingMission(true)
        try {
            const res = await fetch(`/api/missions/${missionToLeave.id}/leave`, { method: "POST" })
            if (!res.ok) {
                const data = await res.json().catch(() => ({}))
                throw new Error(data.message || "Failed to leave mission")
            }
            // Reload so profile + session reflect the change (same approach as photo upload)
            window.location.reload()
        } catch (err) {
            console.error("Error leaving mission:", err)
            setIsLeavingMission(false)
            setMissionToLeave(null)
        }
    }

    // Fetch missions data from public API
    const [missionsMap, setMissionsMap] = useState<Record<string, MissionData>>({})
    useEffect(() => {
        if (!profileMissions || profileMissions.length === 0) return
        fetch("/api/missions")
            .then((res) => res.ok ? res.json() : { missions: [] })
            .then((data) => {
                const map: Record<string, MissionData> = {}
                for (const m of data.missions || []) {
                    map[m.id] = m
                }
                setMissionsMap(map)
            })
            .catch(() => {})
    }, [profileMissions])

    if (vm.status === "unauthenticated") {
        return <div>Access Denied</div>
    }

    if (vm.status === "error") {
        return <div>Error loading profile.</div>
    }

    if (vm.status === "loading" || !vm.profile) {
        return <UserProfileSkeleton />
    }

    const handlePhotoUploadSuccess = () => {
        // Close modal
        setIsPhotoUploadModalOpen(false);
        // Reload page to reflect changes (simplest way to ensure session and profile are in sync)
        window.location.reload();
    }

    const runConfirmedAction = async () => {
        if (!confirmAction) return
        setOwnActionBusy(true)
        setOwnActionNote(null)
        if (confirmAction.kind === "withdraw") {
            const open = pendingRequestFor(changeRequests.requests, confirmAction.field)
            const result = open
                ? await changeRequests.withdrawRequest(open.id)
                : { success: false, error: "That request is no longer open. Reload the page." }
            const field = confirmAction.field
            setOwnActionNote(result.success ? { ok: true, text: "Request withdrawn.", field } : { ok: false, text: result.error || "Could not withdraw the request.", field })
        } else {
            const result = await vm.handleRemoveSpecialty(confirmAction.specialty)
            const field = "doctorSpecialty" as const
            if (result && result.ok) {
                setOwnActionNote({ ok: true, text: `${confirmAction.specialty} removed.`, field })
            } else {
                setOwnActionNote({ ok: false, text: result && !result.ok ? result.error : "Could not remove the specialty.", field })
            }
        }
        setOwnActionBusy(false)
        setConfirmAction(null)
        profileContext?.triggerRefresh()
    }

    const requestRow = (field: AdminGatedProfileField) => {
        const waiting = pendingLine(pendingRequestFor(changeRequests.requests, field))
        return (
            <div className="mt-2 flex flex-col items-start gap-1">
                {ownActionNote?.field === field && (
                    <p
                        className={ownActionNote.ok ? "text-sm text-green-700 dark:text-green-400" : "text-sm text-red-700 dark:text-red-400"}
                        role="status"
                    >
                        {ownActionNote.text}
                    </p>
                )}
                {waiting && (
                    <p className="text-sm text-amber-700 dark:text-amber-300" data-testid={`pending-${field}`}>
                        {waiting}
                    </p>
                )}
                <div className="flex flex-wrap gap-2">
                    <Button type="button" intent="outline" size="sm" onClick={() => setRequestField(field)}>
                        Request a change
                    </Button>
                    {waiting && (
                        <Button
                            type="button"
                            intent="ghost"
                            size="sm"
                            disabled={ownActionBusy}
                            onClick={() => setConfirmAction({ kind: "withdraw", field })}
                            data-testid={`withdraw-${field}`}
                        >
                            Withdraw request
                        </Button>
                    )}
                </div>
            </div>
        )
    }

    // A new slot starts on the first offered specialty not held yet (org-modules D7).
    const handleAddSpecialty = () => {
        const next = offeredSpecialties.find((name) => !specialties.includes(name as DoctorSpecialtyList))
        if (specialties.length < 2 && next) {
            vm.methods.setValue("doctorSpecialty", [...specialties, next as DoctorSpecialtyList])
        }
    }

    const handleRemoveSpecialty = (index: number) => {
        const updated = specialties.filter((_, i) => i !== index)
        vm.methods.setValue("doctorSpecialty", updated)
    }

    // A dropdown change goes into the form too: the list shows the form's value and Save sends it.
    const handleSpecialtyPick = (index: number, value: DoctorSpecialtyList) => {
        const updated = [...specialties]
        updated[index] = value
        vm.methods.setValue("doctorSpecialty", updated)
        vm.handleSpecialtyChange(index, value)
    }

    return (
        <>
        <FormProvider {...vm.methods}>
            <form 
                onSubmit={(e) => {
                    console.log("Form onSubmit triggered");
                    vm.methods.handleSubmit(
                        (data) => {
                            console.log("Validation successful", data);
                            vm.handleSubmit(data);
                        },
                        (errors) => {
                            console.error("Validation failed", errors);
                        }
                    )(e);
                }}
            >
                <Card backgroundOpacity={50} className={`mx-auto w-full max-w-3xl`} backgroundColor="card" shadowSize="lg">
                    <CardHeader className="relative">
                        <CardTitle className="flex gap-2 justify-center items-center text-center text-section-title text-foreground">
                            {isAdmin ? "User Profile" : ""}
                        </CardTitle>
                        {!vm.isEditing && (
                            <IconButton label="Edit profile" icon={<Pencil className="w-4 h-4" />}
                                type="button"
                                intent="outline"
                                size="icon"
                                className="absolute top-2 right-2"
                                onClick={vm.handleEdit} />
                        )}
                    </CardHeader>
                    <CardContent>
                        <ProfileHeader
                            profile={vm.profile}
                            isAdmin={isAdmin}
                            isCopied={vm.isCopied}
                            isEditing={vm.isEditing}
                            onPhotoUploadClick={() => setIsPhotoUploadModalOpen(true)}
                            copyToClipboard={vm.copyToClipboard}
                        />

                        {/* On a demo, a visitor's own account: what it is, and its admin rights. */}
                        {!isAdmin && <DemoAccountBox />}

                        <div className="grid grid-cols-1 gap-4 mt-8 md:grid-cols-2">
                            <ProfileFields
                                profile={vm.profile}
                                isEditing={vm.isEditing}
                                isAdmin={isAdmin}
                                register={vm.methods.register}
                                canEditAccountType={canEditGated}
                                accountTypeExtra={canEditGated ? null : requestRow("accountType")}
                                languagesLabel={isAdmin ? "Languages" : "Languages you speak"}
                            />

                            {/* A Triage account keeps its specialties (admins switch people between
                                the two), so a non-admin sees and can remove them while there are any. */}
                            {(isClinician(vm.profile.accountType) ||
                                (!canEditGated &&
                                    ((vm.profile.doctorSpecialty?.length ?? 0) > 0 ||
                                        ownActionNote?.field === "doctorSpecialty" ||
                                        !!pendingRequestFor(changeRequests.requests, "doctorSpecialty")))) && (
                            <DoctorSpecialties
                                specialties={canEditGated ? specialties : (vm.profile.doctorSpecialty ?? []) as DoctorSpecialtyList[]}
                                isEditing={vm.isEditing && canEditGated}
                                footer={canEditGated ? null : requestRow("doctorSpecialty")}
                                onRemoveOwn={canEditGated ? undefined : (specialty) => setConfirmAction({ kind: "remove", specialty })}
                                removeBusy={ownActionBusy}
                                accountType={vm.profile.accountType}
                                handleSpecialtyChange={handleSpecialtyPick}
                                handleRemoveSpecialty={handleRemoveSpecialty}
                                handleAddSpecialty={handleAddSpecialty}
                            />
                        )}

                        {/* Missions Section */}
                        {profileMissions && profileMissions.length > 0 && (
                            <div className="md:col-span-2">
                                <div className="flex items-center gap-2 mb-2">
                                    <Globe className="h-5 w-5 text-primary" />
                                    <h3 className="text-lg font-medium text-foreground">{missionWords.myTitle}</h3>
                                </div>
                                <p className="text-xs text-muted-foreground mb-2">{missionWords.myHint}</p>
                                <div className="flex flex-wrap gap-2">
                                    {profileMissions.map((missionId) => {
                                        const m = missionsMap[missionId]
                                        return (
                                            <span
                                                key={missionId}
                                                className="inline-flex items-center rounded-full text-sm font-medium bg-secondary text-secondary-foreground"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => m && setSelectedMissionForInfo(m)}
                                                    className="pl-3 pr-1 py-1 rounded-l-full hover:bg-accent transition-colors cursor-pointer"
                                                >
                                                    {m ? `${m.name} (${m.country})` : missionId}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setMissionToLeave({ id: missionId, name: m?.name || missionId })}
                                                    className="pl-1 pr-2 py-1 rounded-r-full hover:text-destructive transition-colors"
                                                    title={missionWords.leaveTooltip}
                                                    aria-label={missionWords.leaveLabel(m?.name)}
                                                >
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </span>
                                        )
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Available Missions + Join Requests Section */}
                        {!isAdmin && (
                            <div className="md:col-span-2 mt-2">
                                <div className="flex items-center justify-between mb-2">
                                    <div className="flex items-center gap-2">
                                        <Globe className="h-5 w-5 text-primary" />
                                        <h3 className="text-lg font-medium text-foreground">{missionWords.availableTitle}</h3>
                                    </div>
                                    {joinRequests.availableMissions.length > 0 && (
                                        <Button
                                            type="button"
                                            intent="outline"
                                            size="sm"
                                            onClick={joinRequests.toggleRequestMode}
                                        >
                                            {joinRequests.isRequestMode ? "Cancel" : "Request to Join"}
                                        </Button>
                                    )}
                                </div>

                                {/* Pending requests as amber badges */}
                                {joinRequests.pendingRequests.length > 0 && (
                                    <div className="flex flex-wrap gap-2 mb-3">
                                        {joinRequests.pendingRequests.map((req) => (
                                            <span
                                                key={req.id}
                                                className="inline-flex items-center px-3 py-1 rounded-full text-sm font-medium bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200"
                                            >
                                                <Clock className="w-3 h-3 mr-1" />
                                                {req.missionName} ({req.missionCountry}) - Pending
                                            </span>
                                        ))}
                                    </div>
                                )}

                                {joinRequests.isLoading ? (
                                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <Loader2 className="w-4 h-4 animate-spin" /> {missionWords.availableLoading}
                                    </div>
                                ) : joinRequests.availableMissions.length === 0 ? (
                                    <p className="text-sm text-muted-foreground">{missionWords.availableNoneWeb}</p>
                                ) : (
                                    <div className="space-y-2">
                                        {joinRequests.availableMissions.map((mission) => (
                                            <div
                                                key={mission.id}
                                                className="flex items-center gap-3 p-2 rounded border border-border"
                                            >
                                                {joinRequests.isRequestMode && (
                                                    <Checkbox
                                                        checked={joinRequests.selectedMissionIds.has(mission.id)}
                                                        onCheckedChange={() => joinRequests.toggleMission(mission.id)}
                                                    />
                                                )}
                                                {/* Opens the mission sheet: details, hospitals and files. */}
                                                <button
                                                    type="button"
                                                    className="flex-1 text-left rounded hover:bg-muted/50 transition-colors"
                                                    onClick={() => setSelectedMissionForInfo(mission)}
                                                    aria-label={`About ${mission.name}`}
                                                >
                                                    <p className="text-sm font-medium">{mission.name}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {mission.country}{mission.city ? `, ${mission.city}` : ""}
                                                    </p>
                                                </button>
                                                <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                                                    mission.status === "active"
                                                        ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                                                        : "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"
                                                }`}>
                                                    {mission.status}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {joinRequests.isRequestMode && joinRequests.selectedMissionIds.size > 0 && (
                                    <Button
                                        type="button"
                                        intent="primary"
                                        className="mt-3"
                                        onClick={joinRequests.submitRequests}
                                        disabled={joinRequests.isSubmitting}
                                    >
                                        {joinRequests.isSubmitting ? (
                                            <>
                                                <Loader2 className="w-4 h-4 animate-spin" /> Submitting...
                                            </>
                                        ) : (
                                            `Submit Request (${joinRequests.selectedMissionIds.size})`
                                        )}
                                    </Button>
                                )}
                            </div>
                        )}

                        {/* Medical License Section for Doctors */}
                        {isClinician(vm.profile.accountType) && (
                            <div className="md:col-span-2">
                                <div className="flex justify-between items-center">
                                    <h3 className="text-lg font-medium text-foreground">Medical License</h3>
                                <div className="flex gap-2">
                                        {(() => {
                                            const hasLicense = Boolean((vm.profile as any)?.medicalLicense) || (((vm.profile as any)?.medicalLicenses || []).length > 0)
                                            return (
                                                <Button
                                                    type="button"
                                                    intent="outline"
                                                    onClick={vm.handleViewMedicalLicense}
                                                    disabled={vm.isLoadingLicense || !hasLicense}
                                                    title={hasLicense ? undefined : "Upload your medical license to view"}
                                                >
                                                    <FileText className="w-4 h-4" />
                                                    {vm.isLoadingLicense ? "Loading..." : "View License"}
                                                </Button>
                                            )
                                        })()}
                                        {!isAdmin && (
                                            <Button
                                                type="button"
                                                intent="outline"
                                                onClick={vm.handleOpenMedicalLicenseUploadModal}
                                            >
                                                <FileText className="w-4 h-4" />
                                                Upload License
                                            </Button>
                                        )}
                                    </div>
                                </div>
                                <p className="mt-2 text-sm text-muted-foreground">
                                    View or upload your medical license documents
                                </p>
                            </div>
                        )}

                        {/* Manage 2FA Section */}
                        {!isAdmin && (
                            <div id="manage-2fa" className="md:col-span-2 mt-4">
                                <button
                                    type="button"
                                    onClick={() => setIs2faExpanded(prev => !prev)}
                                    aria-expanded={is2faExpanded}
                                    className="flex items-center justify-between w-full p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                                >
                                    <div className="flex items-center gap-2">
                                        <ShieldCheck className="h-5 w-5 text-primary" />
                                        <div className="text-left">
                                            <h3 className="text-lg font-medium text-foreground">Manage 2FA</h3>
                                            <p className="text-sm text-muted-foreground">Passkeys, authenticator app and backup codes</p>
                                        </div>
                                    </div>
                                    {is2faExpanded ? (
                                        <ChevronUp className="h-5 w-5 text-muted-foreground" />
                                    ) : (
                                        <ChevronDown className="h-5 w-5 text-muted-foreground" />
                                    )}
                                </button>

                                {is2faExpanded && twoFactorNotice && (
                                    <div
                                        role="status"
                                        className="mt-4 p-3 rounded-lg border border-primary/30 bg-primary/10 text-sm text-foreground"
                                    >
                                        {twoFactorNotice.text}
                                    </div>
                                )}

                                {is2faExpanded && (
                                    <div className="mt-4 space-y-6 pl-2 border-l-2 border-primary/20 ml-2">
                                        {/* Passkey Authentication */}
                                        <div className="pl-4">
                                            <div className="flex items-center gap-2 mb-3">
                                                <Fingerprint className="h-5 w-5 text-primary" />
                                                <h3 className="text-lg font-medium text-foreground">Passkey Authentication</h3>
                                            </div>
                                            <p className="text-sm text-muted-foreground mb-4">
                                                Set up passkeys for faster, more secure sign-in using Face ID, Touch ID, or fingerprint.
                                            </p>
                                            <PasskeyManagement
                                                passkeys={vm.passkeys}
                                                isLoading={vm.isLoadingPasskeys}
                                                error={vm.passkeyError}
                                                isSupported={vm.passkeySupported}
                                                isAdding={vm.isAddingPasskey}
                                                deletingId={vm.deletingPasskeyId}
                                                userEmail={vm.profile.email ?? ""}
                                                onAddPasskey={vm.handleAddPasskey}
                                                onDeletePasskey={vm.handleDeletePasskey}
                                                onClearError={vm.clearPasskeyError}
                                            />
                                        </div>

                                        <TelegramSignInNote
                                            email={vm.profile.email ?? ""}
                                            hasPasskey={(vm.passkeys?.length ?? 0) > 0}
                                        />

                                        {/* Authenticator App */}
                                        <div className="pl-4">
                                            <div className="flex items-center gap-2 mb-3">
                                                <ShieldCheck className="h-5 w-5 text-primary" />
                                                <h3 className="text-lg font-medium text-foreground">Authenticator App</h3>
                                            </div>
                                            <p className="text-sm text-muted-foreground mb-4">
                                                Use an authenticator app (Microsoft Authenticator, Authy, Google Authenticator) for two-factor authentication.
                                            </p>
                                            <TotpManagement
                                                userEmail={vm.profile.email ?? ""}
                                            />
                                        </div>

                                        {/* Backup codes */}
                                        <div className="pl-4">
                                            <BackupCodes />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Change Password Section (own profile only) */}
                        {!isAdmin && (
                            <div className="md:col-span-2 mt-4">
                                <button
                                    type="button"
                                    onClick={() => setIsPasswordExpanded(prev => !prev)}
                                    aria-expanded={isPasswordExpanded}
                                    className="flex items-center justify-between w-full p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                                >
                                    <div className="flex items-center gap-2">
                                        <KeyRound className="h-5 w-5 text-primary" />
                                        <div className="text-left">
                                            <h3 className="text-lg font-medium text-foreground">Change password</h3>
                                            <p className="text-sm text-muted-foreground">Signs out your other browsers and phones</p>
                                        </div>
                                    </div>
                                    {isPasswordExpanded ? (
                                        <ChevronUp className="h-5 w-5 text-muted-foreground" />
                                    ) : (
                                        <ChevronDown className="h-5 w-5 text-muted-foreground" />
                                    )}
                                </button>
                                {isPasswordExpanded && (
                                    <div className="mt-4 pl-6 border-l-2 border-primary/20 ml-2">
                                        <ChangePasswordForm done={passwordChanged} onDone={setPasswordChanged} />
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Notification Settings Section */}
                        {!isAdmin && (
                            <div className="md:col-span-2 mt-4">
                                <button
                                    type="button"
                                    onClick={() => setIsNotificationsExpanded(prev => !prev)}
                                    aria-expanded={isNotificationsExpanded}
                                    className="flex items-center justify-between w-full p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
                                >
                                    <div className="flex items-center gap-2">
                                        <Bell className="h-5 w-5 text-primary" />
                                        <div className="text-left">
                                            <h3 className="text-lg font-medium text-foreground">Notification Settings</h3>
                                            <p className="text-sm text-muted-foreground">Push notifications, quiet hours & preferences</p>
                                        </div>
                                    </div>
                                    {isNotificationsExpanded ? (
                                        <ChevronUp className="h-5 w-5 text-muted-foreground" />
                                    ) : (
                                        <ChevronDown className="h-5 w-5 text-muted-foreground" />
                                    )}
                                </button>

                                {isNotificationsExpanded && (
                                    <div className="mt-4 pl-2 border-l-2 border-primary/20 ml-2">
                                        <div className="pl-4">
                                            <NotificationSettings />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Start here: where things are, for this kind of account (own profile only). */}
                        {!isAdmin && <StartHereProfile className="md:col-span-2 mt-4" />}

                        {/* iPhone app: QR code and address */}
                        <div className="md:col-span-2 mt-4">
                            <UseTheAppCard />
                        </div>

                        {/* Feedback & Support Section */}
                        {!isAdmin && (
                            <div className="md:col-span-2 mt-4">
                                <div className="flex items-center gap-2 mb-3">
                                    <MessageSquare className="h-5 w-5 text-primary" />
                                    <h3 className="text-lg font-medium text-foreground">Feedback & Support</h3>
                                </div>
                                <p className="text-sm text-muted-foreground mb-4">
                                    Submit bug reports, feature requests, or general feedback. You can attach screenshots and videos.
                                </p>
                                <div className="flex gap-2">
                                    <Button
                                        type="button"
                                        intent="outline"
                                        onClick={() => setIsFeedbackModalOpen(true)}
                                    >
                                        <MessageSquare className="w-4 h-4" />
                                        Submit Feedback
                                    </Button>
                                    <Button
                                        type="button"
                                        intent="outline"
                                        onClick={() => setIsMyFeedbackOpen(true)}
                                    >
                                        View My Submissions
                                    </Button>
                                </div>
                            </div>
                        )}
                        </div>

                        {vm.isEditing && (
                            <div className="fixed bottom-6 right-4 md:bottom-auto md:top-24 md:right-6 z-40 flex flex-col gap-2 items-end">
                                <Button
                                    type="submit"
                                    intent="primary"
                                    size="lg"
                                    disabled={vm.isLoading}
                                >
                                    {vm.isLoading ? "Updating..." : "Submit"}
                                </Button>
                                <IconButton label="Cancel editing" icon={<X className="w-4 h-4" />} shape="round"
                                    type="button"
                                    intent="outline"
                                    size="icon-sm"
                                    disabled={vm.isLoading}
                                    onClick={vm.handleCancelEdit}
                                    className="mr-1" />
                            </div>
                        )}
                    </CardContent>
                </Card>
            </form>
            {/* Medical License Modal */}
            <MedicalLicenseModal
                isOpen={vm.isMedicalLicenseModalOpen}
                onClose={vm.handleCloseMedicalLicenseModal}
                licenses={vm.medicalLicenses}
                userName={`${vm.profile.firstName} ${vm.profile.lastName}`}
                isLoading={vm.isLoadingLicense}
                error={vm.licenseError}
            />

            {/* Medical License Upload Modal */}
            {!isAdmin && isClinician(vm.profile.accountType) && (
                <MedicalLicenseUploadModal
                    isOpen={vm.isMedicalLicenseUploadModalOpen}
                    onClose={vm.handleCloseMedicalLicenseUploadModal}
                    userId={vm.profile.id}
                    userName={`${vm.profile.firstName} ${vm.profile.lastName}`}
                    onUploadSuccess={vm.handleUploadSuccess}
                />
            )}

            {/* User Photo Upload Modal */}
            <UserPhotoUploadModal
                isOpen={isPhotoUploadModalOpen}
                onClose={() => setIsPhotoUploadModalOpen(false)}
                userId={vm.profile.id}
                userName={`${vm.profile.firstName} ${vm.profile.lastName}`}
                currentPhotoUrl={vm.profile.image}
                onUploadSuccess={handlePhotoUploadSuccess}
            />
            {/* Feedback Submission Modal */}
            <FeedbackSubmissionModal
                isOpen={isFeedbackModalOpen}
                onClose={() => setIsFeedbackModalOpen(false)}
                onSuccess={() => setIsFeedbackModalOpen(false)}
            />

            {/* My Feedback List Modal */}
            <MyFeedbackList
                isOpen={isMyFeedbackOpen}
                onClose={() => setIsMyFeedbackOpen(false)}
            />

            {/* Leave Mission Confirmation */}
            <ConfirmModal
                isOpen={!!missionToLeave}
                onClose={() => setMissionToLeave(null)}
                title={missionWords.leaveTitle}
                message={`Leave "${missionToLeave?.name}"? You will be removed from its group chat. You can request to rejoin later.`}
                confirmText={missionWords.leaveTitle}
                confirmIntent="destructive"
                onConfirm={handleLeaveMission}
                isLoading={isLeavingMission}
            />

            {/* Mission Info Sheet */}
            {selectedMissionForInfo && (
                <MissionInfoSheet
                    missionId={selectedMissionForInfo.id}
                    missionName={selectedMissionForInfo.name}
                    description={selectedMissionForInfo.description}
                    country={selectedMissionForInfo.country}
                    city={selectedMissionForInfo.city}
                    hospitals={selectedMissionForInfo.hospitals}
                    status={selectedMissionForInfo.status}
                    startDate={selectedMissionForInfo.startDate}
                    endDate={selectedMissionForInfo.endDate}
                    urls={selectedMissionForInfo.urls}
                    isOpen={!!selectedMissionForInfo}
                    onClose={() => setSelectedMissionForInfo(null)}
                />
            )}
        </FormProvider>

        {!canEditGated && (
            <ProfileChangeRequestDialog
                field={requestField}
                onClose={() => setRequestField(null)}
                currentValue={
                    requestField === "doctorSpecialty"
                        ? vm.profile.doctorSpecialty ?? []
                        : vm.profile.accountType
                }
                pending={requestField ? pendingRequestFor(changeRequests.requests, requestField) : null}
                onSubmit={(field, value) => changeRequests.createRequest({ fieldName: field, requestedValue: value })}
            />
        )}

        {!canEditGated && (
            <ConfirmModal
                isOpen={!!confirmAction}
                onClose={() => setConfirmAction(null)}
                title={
                    confirmAction?.kind === "remove"
                        ? removeSpecialtyConfirm(confirmAction.specialty).title
                        : withdrawConfirm(null).title
                }
                message={
                    confirmAction?.kind === "remove"
                        ? removeSpecialtyConfirm(confirmAction.specialty).description
                        : withdrawConfirm(
                              confirmAction
                                  ? (() => {
                                        const open = pendingRequestFor(changeRequests.requests, confirmAction.field)
                                        return open ? describeGatedValue(open.requestedValue, confirmAction.field) : null
                                    })()
                                  : null,
                          ).description
                }
                confirmText={confirmAction?.kind === "remove" ? "Remove" : "Withdraw"}
                confirmIntent="destructive"
                onConfirm={runConfirmedAction}
                isLoading={ownActionBusy}
            />
        )}

        {!isAdmin && (
            <div className="mx-auto w-full max-w-3xl mt-6">
                <details className="group">
                    <summary className="cursor-pointer text-sm text-muted-foreground hover:text-foreground transition-colors">
                        Developer Tools
                    </summary>
                    <div className="mt-4 space-y-4">
                        <AudioRecorderTest />
                    </div>
                </details>
            </div>
        )}
        </>
    )
}
