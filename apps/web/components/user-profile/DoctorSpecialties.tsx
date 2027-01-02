// apps/web/components/user-profile/DoctorSpecialties.tsx
"use client"
import { Label } from "@/components/ui/label"
import { Button, IconButton } from "@/components/ui/button"
import { Plus, Trash2 } from "lucide-react"
import { SingleChoiceFormField } from "@/components/form/SingleChoiceFormField"
import type { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum"
import { useSpecialtyChoices } from "@/hooks/useOfferedSpecialties"
import ReadOnlyField from "@/components/form/ReadOnlyField"
import { LAST_SPECIALTY_HINT, canRemoveSpecialty } from "@firstline/shared/user"
import { t } from "@firstline/shared/i18n"

interface DoctorSpecialtiesProps {
    specialties: DoctorSpecialtyList[]
    isEditing: boolean
    handleSpecialtyChange: (index: number, value: DoctorSpecialtyList) => void
    handleRemoveSpecialty: (index: number) => void
    handleAddSpecialty: () => void
    /** Shown under the list (the "Request a change" button for non-admins). */
    footer?: React.ReactNode
    /** Read-only list with a remove button per specialty (a person's own: no admin needed). */
    onRemoveOwn?: (specialty: string) => void
    /** Disables the remove buttons while one runs. */
    removeBusy?: boolean
    /** The account's type: a Doctor's last specialty has no remove button (a short hint instead). */
    accountType?: string | null
}

export function DoctorSpecialties({
                                      specialties,
                                      isEditing,
                                      handleSpecialtyChange,
                                      handleRemoveSpecialty,
                                      handleAddSpecialty,
                                      footer,
                                      onRemoveOwn,
                                      removeBusy = false,
                                      accountType = null,
                                  }: DoctorSpecialtiesProps) {
    const mayRemove = canRemoveSpecialty(accountType, specialties)
    // The organization's specialties (org-modules D7), with the ones held kept in the list.
    const choices = useSpecialtyChoices("people", specialties)
    return (
        <div className="mt-4">
            <Label>Specialties</Label>
            {isEditing
                ? specialties.map((specialty, index) => (
                    <div key={index} className="flex mt-2">
                        <div className="flex items-center space-x-2">
                            <SingleChoiceFormField
                                fieldName={`doctorSpecialty[${index}]`}
                                fieldLabel={t("Specialty {number}", { number: index + 1 })}
                                choices={choices}
                                value={specialty}
                                onChange={(value: string) => handleSpecialtyChange(index, value as DoctorSpecialtyList)}
                                className="w-full max-w-md"
                            />
                            {index === 1 && (
                                <IconButton label="Remove specialty" icon={<Trash2 className="h-4 w-4" />}
                                    type="button"
                                    intent="destructive-quiet"
                                    size="icon"
                                    onClick={() => handleRemoveSpecialty(index)} />
                            )}
                        </div>
                    </div>
                ))
                : specialties.map((specialty, index) => (
                    <div key={index} className="flex items-center gap-2">
                        <ReadOnlyField
                            fieldName={`doctorSpecialty${index + 1}`}
                            fieldLabel={t("Specialty {number}", { number: index + 1 })}
                            value={specialty || "N/A"}
                            className="mt-2"
                        />
                        {onRemoveOwn && specialty && mayRemove && (
                            <Button
                                type="button"
                                intent="destructive-quiet"
                                size="sm"
                                disabled={removeBusy}
                                onClick={() => onRemoveOwn(specialty)}
                                aria-label={`Remove ${specialty}`}
                                data-testid={`remove-specialty-${index}`}
                                className="mt-2"
                            >
                                <Trash2 className="h-4 w-4" />
                                <span>Remove</span>
                            </Button>
                        )}
                    </div>
                ))}
            {isEditing && specialties.length < 2 && (
                <Button type="button" intent="ghost" className="mt-2 flex items-center space-x-2" onClick={handleAddSpecialty}>
                    <Plus className="h-4 w-4" />
                    <span>Add Specialty</span>
                </Button>
            )}
            {!isEditing && onRemoveOwn && !mayRemove && specialties.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground" data-testid="last-specialty-hint">
                    {LAST_SPECIALTY_HINT}
                </p>
            )}
            {!isEditing && specialties.length === 0 && (
                <p className="mt-2 text-sm text-muted-foreground">None</p>
            )}
            {footer}
        </div>
    )
}

