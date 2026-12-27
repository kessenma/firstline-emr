// apps/web/components/ui/RoleChip.tsx
//
// A person's role (Doctor, Triage, Med-evac...) as a small chip: role icon + word on the
// role's colour (design-system plan D8 / Q12: role colours stay for icons and chips, they are
// not button intents). Not interactive. Replaces the old role Button variants
// (doctorBackground, triageBackground, medEvacBackground) that were drawn as a disabled Button.
import * as React from "react"
import { accountTypeWord } from "@firstline/shared/patient"
import { getRoleTheme, type RoleColorKey } from "@firstline/shared/theme"
import { RoleIcon } from "./RoleIcon"
import { cn } from "../../utils/classNames"

// Written out per role: Tailwind only picks up arbitrary values it can see as literal strings.
const ROLE_CHIP_CLASSES: Record<RoleColorKey, string> = {
    doctor: "bg-[var(--color-doctor-primary)] text-primary-foreground",
    triage: "bg-[var(--color-triage-primary)] text-primary-foreground",
    medical: "bg-[var(--color-medical-primary)] text-primary-foreground",
    // No role colour: the neutral primary fill.
    navy: "bg-primary text-primary-foreground",
}

export interface RoleChipProps extends React.HTMLAttributes<HTMLSpanElement> {
    accountType?: string | null
    /** The words to show; defaults to the role's word (accountTypeWord). */
    children?: React.ReactNode
}

export function RoleChip({ accountType, children, className, ...props }: RoleChipProps) {
    const colorKey = accountType ? getRoleTheme(accountType).colorKey : "navy"
    return (
        <span
            className={cn(
                "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold shadow-sm",
                ROLE_CHIP_CLASSES[colorKey],
                className,
            )}
            {...props}
        >
            <RoleIcon accountType={accountType} colored={false} aria-hidden="true" className="size-3 shrink-0" />
            {children ?? accountTypeWord(accountType)}
        </span>
    )
}

export default RoleChip
