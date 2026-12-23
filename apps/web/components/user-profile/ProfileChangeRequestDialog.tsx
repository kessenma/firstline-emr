// apps/web/components/user-profile/ProfileChangeRequestDialog.tsx
// "Request a change" for account type or specialties (edge audit Phase 6): only an admin
// changes these, so everyone else picks the new value here and sends it as a request an admin
// approves or declines. Same rules as the phone's sheet (@firstline/shared/user).
"use client"

import { accountTypeWord } from "@firstline/shared/patient";
import { useEffect, useState } from "react"
import { CheckCircle2 } from "lucide-react"
import {
    ADMIN_GATED_FIELD_LABELS,
    MAX_DOCTOR_SPECIALTIES,
    STORED_ACCOUNT_TYPES,
    choiceState,
    describeGatedValue,
    initialChoice,
    pendingLine,
    toggleSpecialty,
    type AdminGatedProfileField,
    type GatedChoice,
    type ProfileRequestSummary,
} from "@firstline/shared/user"
import { DoctorSpecialties } from "@/data/doctorSpecialty.enum"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

interface ProfileChangeRequestDialogProps {
    /** The field to ask about; null = closed. */
    field: AdminGatedProfileField | null
    onClose: () => void
    currentValue: unknown
    pending?: ProfileRequestSummary | null
    onSubmit: (
        field: AdminGatedProfileField,
        value: GatedChoice,
    ) => Promise<{ success: boolean; error?: string; data?: { replaced?: boolean } }>
}

export function ProfileChangeRequestDialog({
    field,
    onClose,
    currentValue,
    pending,
    onSubmit,
}: ProfileChangeRequestDialogProps) {
    const [choice, setChoice] = useState<GatedChoice>("")
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [done, setDone] = useState<string | null>(null)

    useEffect(() => {
        if (field) {
            setChoice(initialChoice(field, currentValue, pending))
            setError(null)
            setDone(null)
            setBusy(false)
        }
        // Only when it opens for a field.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [field])

    const label = field ? ADMIN_GATED_FIELD_LABELS[field] : ""
    const state = field ? choiceState(field, currentValue, pending, choice) : { canSend: false, hint: null }
    const waiting = pendingLine(pending)
    const picked = Array.isArray(choice) ? choice : []

    const send = async () => {
        if (!field || !state.canSend || busy) return
        setBusy(true)
        setError(null)
        const result = await onSubmit(field, choice)
        setBusy(false)
        if (!result.success) {
            setError(result.error || "Could not send the request. Try again.")
            return
        }
        setDone(
            result.data?.replaced
                ? "Your open request was updated. An admin will review it."
                : "Request sent. An admin will review it.",
        )
    }

    return (
        <Dialog open={field !== null} onOpenChange={(open) => !open && onClose()}>
            <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Request a change</DialogTitle>
                    <DialogDescription>
                        An admin approves changes to your account type and specialties. Your profile
                        changes once the request is approved.
                    </DialogDescription>
                </DialogHeader>

                {done ? (
                    <div className="flex flex-col items-center gap-3 py-6 text-center" aria-live="polite">
                        <CheckCircle2 className="h-9 w-9 text-green-600" />
                        <p>{done}</p>
                    </div>
                ) : field ? (
                    <div className="space-y-4">
                        <p className="font-medium">{`${label} now: ${describeGatedValue(currentValue, field)}`}</p>
                        {waiting && (
                            <p className="text-sm text-amber-700 dark:text-amber-300">
                                {waiting} Sending again replaces it.
                            </p>
                        )}
                        {field === "accountType" ? (
                            <div role="radiogroup" aria-label="Account type" className="flex flex-wrap gap-2">
                                {STORED_ACCOUNT_TYPES.map((type) => (
                                    <button
                                        key={type}
                                        type="button"
                                        role="radio"
                                        aria-checked={choice === type}
                                        onClick={() => setChoice(type)}
                                        className={cn(
                                            "rounded-full border px-4 py-2 text-sm",
                                            choice === type
                                                ? "border-primary bg-primary text-primary-foreground"
                                                : "border-border bg-background text-foreground hover:bg-accent",
                                        )}
                                    >
                                        {accountTypeWord(type)}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <div className="space-y-2">
                                <p className="text-sm text-muted-foreground">Choose up to {MAX_DOCTOR_SPECIALTIES}.</p>
                                {DoctorSpecialties.map((specialty) => {
                                    const checked = picked.includes(specialty)
                                    const full = !checked && picked.length >= MAX_DOCTOR_SPECIALTIES
                                    const id = `request-specialty-${specialty.replace(/\W+/g, "-")}`
                                    return (
                                        <label
                                            key={specialty}
                                            htmlFor={id}
                                            className={cn("flex items-center gap-2 text-sm", full && "text-muted-foreground")}
                                        >
                                            <Checkbox
                                                id={id}
                                                checked={checked}
                                                disabled={full}
                                                onCheckedChange={() => setChoice(toggleSpecialty(picked, specialty))}
                                            />
                                            {specialty}
                                        </label>
                                    )
                                })}
                            </div>
                        )}
                        {error && (
                            <p className="text-sm text-destructive" role="alert">
                                {error}
                            </p>
                        )}
                        {!error && state.hint && <p className="text-sm text-muted-foreground">{state.hint}</p>}
                    </div>
                ) : null}

                <DialogFooter className="gap-2">
                    {done ? (
                        <Button type="button" variant="outline" onClick={onClose}>
                            Close
                        </Button>
                    ) : (
                        <>
                            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
                                Cancel
                            </Button>
                            <Button type="button" onClick={() => void send()} disabled={!state.canSend || busy}>
                                {busy ? "Sending..." : "Send request"}
                            </Button>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}
