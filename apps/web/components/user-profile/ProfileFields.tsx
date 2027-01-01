// apps/web/components/user-profile/ProfileFields.tsx
"use client"
import { accountTypeWord } from "@firstline/shared/patient";
import { Info } from "lucide-react"
import { useState } from "react"
import { dobDisplay } from "@/lib/patients/dobDisplay"
import { SingleChoiceFormField } from "@/components/form/SingleChoiceFormField"
import { MultiChoiceFormField } from "@/components/form/MultiChoiceFormField"
import { DatePickerFormField } from "@/components/form/DatePickerFormField"
import { KnownLanguagesChips, KnownLanguagesField } from "@/components/profile/KnownLanguagesField"
import { CountriesList } from "@/data/countries.enum"
import Tooltip from "@/components/form/Tooltip"
import ReadOnlyField from "@/components/form/ReadOnlyField"
import type { UserProfileFormValues } from "./UserProfileViewModel"
import { ProfileField } from "./ProfileField"
import { useFormContext } from "react-hook-form"
import { STORED_ACCOUNT_TYPES } from "@firstline/shared/user"

interface ProfileFieldsProps {
    profile: UserProfileFormValues
    isEditing: boolean
    isAdmin: boolean
    register: any
    /** Only admins pick the account type here; others see it read-only (edge audit Phase 6). */
    canEditAccountType?: boolean
    /** Shown under the account type (the "Request a change" button for non-admins). */
    accountTypeExtra?: React.ReactNode
    /** "Languages you speak" on the own profile, "Languages" when an admin edits someone. */
    languagesLabel?: string
}

export function ProfileFields({
    profile,
    isEditing,
    isAdmin,
    register,
    canEditAccountType = true,
    accountTypeExtra,
    languagesLabel = "Languages you speak",
}: ProfileFieldsProps) {
    const { formState: { errors }, watch, setValue } = useFormContext<UserProfileFormValues>()
    const formLanguages = watch("languages") ?? []
    const formLevels = watch("languageLevels") ?? null
    const [isHovered, setIsHovered] = useState(false)
    const formatTooltipMessage = (email: string) => {
        return `If you need to update your account type, please contact an admin with the email address you signed up with: (${email})`
    }

    return (
        <>
            <ProfileField
                label="First Name"
                value={profile.firstName}
                isEditing={isEditing}
                fieldName="firstName"
                register={register}
                email={profile.email || undefined}
                error={errors.firstName}
            />
            <ProfileField
                label="Last Name"
                value={profile.lastName}
                isEditing={isEditing}
                fieldName="lastName"
                register={register}
                email={profile.email || undefined}
                error={errors.lastName}
            />
            <div>
            <div className="flex items-center">
                {isEditing && canEditAccountType ? (
                    <SingleChoiceFormField
                        fieldName="accountType"
                        fieldLabel="Account Type"
                        choices={[...STORED_ACCOUNT_TYPES]}
                        choiceLabel={accountTypeWord}
                    />
                ) : (
                    <ProfileField label="Account Type" value={accountTypeWord(profile.accountType)} isEditing={false} email={profile.email || undefined} />
                )}
                {isAdmin && (
                    <div onMouseEnter={() => setIsHovered(true)} onMouseLeave={() => setIsHovered(false)}>
                        <Tooltip tooltipText={formatTooltipMessage(profile.email || "")} showTooltip={isHovered}>
                            <Info className="h-4 w-4 ml-2 text-muted-foreground cursor-help" />
                        </Tooltip>
                    </div>
                )}
            </div>
            {accountTypeExtra}
            </div>

            <div className="md:col-span-2">
                {isEditing ? (
                    <KnownLanguagesField
                        label={languagesLabel}
                        languages={formLanguages}
                        levels={formLevels}
                        onChange={(languages, levels) => {
                            setValue("languages", languages, { shouldDirty: true, shouldValidate: true })
                            setValue("languageLevels", levels as UserProfileFormValues["languageLevels"], { shouldDirty: true })
                        }}
                        error={errors.languages?.message}
                    />
                ) : (
                    <div className="flex flex-col gap-2">
                        <span className="text-sm font-medium text-muted-foreground">{languagesLabel}</span>
                        <KnownLanguagesChips languages={profile.languages} levels={profile.languageLevels} empty="N/A" />
                    </div>
                )}
            </div>

            <div className="md:col-span-2">
                {isEditing ? (
                    <MultiChoiceFormField fieldName="countries" fieldLabel="Countries" choices={CountriesList} />
                ) : (
                    <ReadOnlyField fieldName="countries" fieldLabel="Countries" value={profile.countries?.join(", ") || "N/A"} />
                )}
            </div>

            {isEditing ? (
                <SingleChoiceFormField fieldName="gender" fieldLabel="Gender" choices={["Male", "Female"]} />
            ) : (
                <ProfileField label="Gender" value={profile.gender} isEditing={false} email={profile.email || undefined} />
            )}

            {isEditing ? (
                <DatePickerFormField name="dob" label="Date of Birth" type="past" dateOnly form="profile" />
            ) : (
                <ProfileField
                    label="Date of Birth"
                    value={dobDisplay(profile.dob, "N/A", "P")}
                    isEditing={false}
                    email={profile.email || undefined}
                />
            )}
        </>
    )
}

