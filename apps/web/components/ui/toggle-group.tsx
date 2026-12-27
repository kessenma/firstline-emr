// apps/web/components/ui/toggle-group.tsx
//
// A segmented control: pick one of a few options (design-system plan D8, "not variants but
// components"). Replaces the hand-made `selected ? filled : outline` button pairs. Drawn with the
// shared Button set, so the selected option follows the primary colour (and an organization's
// colour once Phase 9 applies it). Keyboard: one tab stop, arrow keys move and pick (radio group).
"use client"

import * as React from "react"
import { Button } from "./button"
import { cn } from "../../utils/classNames"

export interface ToggleGroupOption<T extends string> {
    value: T
    label: React.ReactNode
    /** An icon before the label (sized by the button). */
    icon?: React.ReactNode
    disabled?: boolean
}

export interface ToggleGroupProps<T extends string> {
    /** Spoken name of the group, e.g. "View". */
    label: string
    /** The picked option; null or a value not in `options` = nothing picked yet. */
    value: T | null | undefined
    onValueChange: (value: T) => void
    options: ToggleGroupOption<T>[]
    size?: "sm" | "md"
    className?: string
}

export function ToggleGroup<T extends string>({ label, value, onValueChange, options, size = "sm", className }: ToggleGroupProps<T>) {
    const refs = React.useRef<(HTMLButtonElement | null)[]>([])
    const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0)

    const move = (from: number, step: number) => {
        if (!enabled.length) return
        const at = enabled.indexOf(from)
        const next = enabled[(at + step + enabled.length) % enabled.length]
        onValueChange(options[next].value)
        refs.current[next]?.focus()
    }

    return (
        <div
            role="radiogroup"
            aria-label={label}
            className={cn("inline-flex items-center gap-0.5 rounded-(--button-radius) border border-border bg-muted/40 p-0.5", className)}
        >
            {options.map((option, i) => {
                const selected = option.value === value
                return (
                    <Button
                        key={option.value}
                        ref={(el) => { refs.current[i] = el }}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        tabIndex={selected || (!options.some((o) => o.value === value) && i === enabled[0]) ? 0 : -1}
                        intent={selected ? "primary" : "ghost"}
                        size={size}
                        disabled={option.disabled}
                        leftIcon={option.icon}
                        onClick={() => onValueChange(option.value)}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); move(i, 1) }
                            if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); move(i, -1) }
                        }}
                    >
                        {option.label}
                    </Button>
                )
            })}
        </div>
    )
}
