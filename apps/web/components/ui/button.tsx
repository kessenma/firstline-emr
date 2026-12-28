// apps/web/components/ui/button.tsx
//
// One button set (design-system plan D8, docs/features/design-system/README.md, Phase 5a).
//
// New code: `intent` + `size`, numbers from @firstline/shared/theme (buttons.ts) through the
// generated `--button-*` variables:
//   intent   primary | secondary | outline | ghost | destructive | destructive-quiet | link
//   size     sm | md (default) | lg | icon-sm | icon | icon-lg
//   props    loading (spinner, aria-busy, disabled), leftIcon, rightIcon, asChild
// Icon-only buttons: `IconButton` below (a spoken `label` is required).
//
// Old code: `variant` (and `size` without `intent`) still draws exactly what it drew before
// Phase 5a: the legacy classes below are unchanged, byte for byte (button.test.ts compares
// them with a fixture taken from the base branch). They are deprecated; the mapping to the new
// names is in the JSDoc of each name and in the plan's Phase 5a table. Phase 5c moves every
// call site over and deletes them; buttonRatchets.test.ts in packages/shared counts the old
// names so new code can't add more.
import * as React from "react"
import { Slot, Slottable } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"
import { Loader2, SendHorizonal } from 'lucide-react'
import type { ButtonIntent, ButtonSize } from "@firstline/shared/theme"

import { cn } from "../../utils/classNames";

/**
 * The pre-5a button classes. Do not edit: every old name must keep drawing what it draws today
 * until Phase 5c removes it. New code passes `intent` instead.
 */
const legacyButtonVariants = cva(
    "inline-flex items-center justify-center whitespace-normal break-words rounded-md text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed",
    {
        variants: {
            variant: {
                /** @deprecated Use `intent="primary"` (no visible change). */
                default: "bg-primary text-primary-foreground shadow-sm hover:bg-primary",
                /** @deprecated Use `intent="destructive"` (no visible change). */
                destructive: "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive-hover",
                /** @deprecated Use `intent="outline"` (its edge becomes the darker border-strong). */
                outline: "border border-input bg-background shadow-xs hover:bg-accent hover:text-accent-foreground",
                /** @deprecated Use `intent="secondary"` (no visible change). */
                secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
                /** @deprecated Use `intent="ghost"`; ghost + `text-destructive` → `intent="destructive-quiet"`. */
                ghost: "hover:bg-accent hover:text-accent-foreground",
                /** @deprecated Use `intent="link"` (no visible change). */
                link: "text-primary underline-offset-4 hover:underline",
                /** @deprecated Use `intent="primary"` (its border is the fill colour: no visible change). */
                orange: "bg-primary border-primary border text-primary-foreground hover:bg-primary/90 transition-colors",
                /** @deprecated Use `intent="outline"` (2 px primary edge → 1 px neutral edge). */
                orangeOutline: "text-primary border-2 border-primary hover:bg-primary hover:text-primary-foreground",
                /** @deprecated Use `intent="outline"` (2 px primary edge → 1 px neutral edge). */
                darkBlueOutline: "text-primary border-2 border-primary hover:bg-primary hover:text-primary-foreground",
                /** @deprecated Unused; removed in Phase 5c. */
                lightOrangeOutline: "text-accent border-2 border-accent hover:bg-accent hover:text-accent-foreground transition-colors",
                /** @deprecated Role colours move to a `RoleChip` (Q12); not a button intent. */
                doctorBackground: "bg-[var(--color-doctor-primary)] text-primary-foreground shadow-sm hover:bg-[var(--color-doctor-dark)]",
                /** @deprecated Role colours move to a `RoleChip` (Q12); not a button intent. */
                doctorOutline: "text-[color:var(--color-doctor-primary)] border-2 border-[var(--color-doctor-primary)] hover:bg-[var(--color-doctor-primary)] hover:text-primary-foreground",
                /** @deprecated Role colours move to a `RoleChip` (Q12); not a button intent. */
                triageBackground: "bg-[var(--color-triage-primary)] text-primary-foreground shadow-sm hover:bg-[var(--color-triage-dark)]",
                /** @deprecated Role colours move to a `RoleChip` (Q12); not a button intent. */
                triageOutline: "text-[color:var(--color-triage-primary)] border-2 border-[var(--color-triage-primary)] hover:bg-[var(--color-triage-primary)] hover:text-primary-foreground",
                /** @deprecated Role colours move to a `RoleChip` (Q12); not a button intent. */
                medEvacBackground: "bg-[var(--color-medical-primary)] text-primary-foreground shadow-sm hover:bg-[var(--color-medical-dark)]",
                /** @deprecated Role colours move to a `RoleChip` (Q12); not a button intent. */
                medEvacOutline: "text-[color:var(--color-medical-primary)] border-2 border-[var(--color-medical-primary)] hover:bg-[var(--color-medical-primary)] hover:text-primary-foreground",
                /**
                 * @deprecated Use `intent="primary"` for real form submits, or `intent="outline"`
                 * with `leftIcon={<SendHorizonal />}` (one icon, neutral edge).
                 */
                submit: "border-1 border-primary text-primary bg-background shadow-xs hover:bg-primary hover:text-primary-foreground hover:border-background hover:border-1"
            },
            size: {
                /** @deprecated With `intent`, the default size is `md` (same 36 px). */
                default: "h-9 px-4 py-2",
                /** @deprecated With `intent`, `sm` has a 13 px label (12 px here). */
                sm: "h-8 rounded-md px-3 text-xs",
                /** @deprecated With `intent`, `lg` is 44 px tall (40 px here). */
                lg: "h-10 rounded-md px-8",
                /** @deprecated With `intent`, `icon` is the same 36 px square; or use `IconButton`. */
                icon: "h-9 w-9",
            },
        },
        defaultVariants: {
            variant: "default",
            size: "default",
        },
    }
);

/** A pre-5a variant name. @deprecated Pass `intent` instead (mapping in the plan, Phase 5a). */
export type LegacyButtonVariant = NonNullable<VariantProps<typeof legacyButtonVariants>["variant"]>
/** A pre-5a size name (used when no `intent` is given). @deprecated */
export type LegacyButtonSize = NonNullable<VariantProps<typeof legacyButtonVariants>["size"]>

// The new set (D8). Every number comes from a generated --button-* variable
// (packages/shared/src/theme/buttons.ts → apps/web/styles/theme.generated.css).
const ICON = "[&_svg]:pointer-events-none [&_svg]:shrink-0"
const intentButtonVariants = cva(
    `inline-flex shrink-0 items-center justify-center gap-(--button-gap) whitespace-nowrap font-(--button-font-weight) transition-colors focus-visible:outline-hidden focus-visible:ring-(length:--button-ring-width) focus-visible:ring-ring focus-visible:ring-offset-(length:--button-ring-offset) focus-visible:ring-offset-background disabled:pointer-events-none disabled:cursor-not-allowed aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed ${ICON}`,
    {
        variants: {
            intent: {
                primary: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none",
                secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none",
                // Label colour is inherited (foreground on every surface), as the old outline/ghost
                // did, so moving a call site over changes only the edge.
                outline: "border border-[hsl(var(--border-strong))] bg-background shadow-xs hover:bg-accent hover:text-accent-foreground disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none",
                ghost: "hover:bg-accent hover:text-accent-foreground disabled:text-muted-foreground",
                destructive: "bg-destructive text-destructive-foreground shadow-xs hover:bg-destructive-hover disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none",
                // Hover underlines instead of filling: red-600 on the grey accent is 4.4:1, and
                // styles/darkTheme.test.ts forbids see-through reds in this file.
                "destructive-quiet": "text-destructive underline-offset-4 hover:underline disabled:text-muted-foreground",
                // Label = primaryText (D8). No page defines --color-primary-text yet, so it falls
                // back to --color-primary as before; the admin Appearance preview sets it, and
                // Phase 9's organization theme will (orgTheme().primaryText, 4.5:1).
                link: "text-[color:var(--color-primary-text,var(--color-primary))] underline-offset-4 hover:underline disabled:text-muted-foreground",
            },
            size: {
                sm: "h-(--button-height-sm) pointer-coarse:h-(--button-height-sm-coarse) px-(--button-padding-x-sm) text-(length:--button-label-sm) leading-(--button-label-sm-leading) [&_svg:not([class*='size-'])]:size-(--button-icon-size-sm)",
                md: "h-(--button-height-md) pointer-coarse:h-(--button-height-md-coarse) px-(--button-padding-x-md) text-(length:--button-label-md) leading-(--button-label-md-leading) [&_svg:not([class*='size-'])]:size-(--button-icon-size-md)",
                lg: "h-(--button-height-lg) px-(--button-padding-x-lg) text-(length:--button-label-lg) leading-(--button-label-lg-leading) [&_svg:not([class*='size-'])]:size-(--button-icon-size-lg)",
                "icon-sm": "size-(--button-height-icon-sm) pointer-coarse:size-(--button-height-icon-sm-coarse) [&_svg:not([class*='size-'])]:size-(--button-icon-size-icon-sm)",
                icon: "size-(--button-height-icon) pointer-coarse:size-(--button-height-icon-coarse) [&_svg:not([class*='size-'])]:size-(--button-icon-size-icon)",
                "icon-lg": "size-(--button-height-icon-lg) [&_svg:not([class*='size-'])]:size-(--button-icon-size-icon-lg)",
            },
            /** `round` only for round icon buttons (calls, chat send) and chips (Q22). */
            shape: {
                square: "rounded-(--button-radius)",
                round: "rounded-full",
            },
        },
        defaultVariants: {
            intent: "primary",
            size: "md",
            shape: "square",
        },
    }
);

export type ButtonShape = "square" | "round"

export interface ButtonVariantsOptions {
    /** The new set (D8). When given, `size` reads the new sizes. */
    intent?: ButtonIntent | null
    /** @deprecated Old variant names; pass `intent` instead. */
    variant?: LegacyButtonVariant | null
    /** With `intent`: sm | md | lg | icon-sm | icon | icon-lg. Without: the old sizes. */
    size?: ButtonSize | LegacyButtonSize | null
    /** With `intent` only. */
    shape?: ButtonShape | null
    className?: string
}

const ICON_SIZES = new Set<string>(["icon-sm", "icon", "icon-lg"])

function intentSize(size: ButtonVariantsOptions["size"]): ButtonSize {
    if (!size || size === "default") return "md"
    return size
}

function legacySize(size: ButtonVariantsOptions["size"]): LegacyButtonSize | null | undefined {
    if (size === "md") return "default"
    if (size === "icon-sm" || size === "icon-lg") return "icon"
    return size
}

/**
 * Class names for a button, for elements that can't be a `<Button>` (a Next `<Link>`, an `<a>`).
 * New code: `buttonVariants({ intent: "outline", size: "sm" })`.
 */
function buttonVariants(options: ButtonVariantsOptions = {}): string {
    const { intent, variant, size, shape, className } = options
    if (intent) {
        return intentButtonVariants({ intent, size: intentSize(size), shape: shape ?? "square", className })
    }
    // Exactly the call the pre-5a buttonVariants received.
    return legacyButtonVariants({ variant, size: legacySize(size), className })
}

export interface ButtonProps
    extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    /**
     * What the button is for (D8). Use this in new code:
     * primary | secondary | outline | ghost | destructive | destructive-quiet | link.
     */
    intent?: ButtonIntent
    /**
     * @deprecated The pre-5a names, kept so old screens look the same. Pass `intent` instead:
     * default/orange → primary, outline/orangeOutline/darkBlueOutline → outline,
     * ghost/secondary/destructive/link → same name, ghost + text-destructive → destructive-quiet,
     * submit → primary (form submit) or outline + leftIcon, role variants → RoleChip.
     */
    variant?: LegacyButtonVariant | null
    /**
     * With `intent`: sm (32 px, 40 on touch) | md (36, default) | lg (44) | icon-sm | icon | icon-lg.
     * Without `intent`: the deprecated old sizes default | sm | lg | icon.
     */
    size?: ButtonSize | LegacyButtonSize | null
    /** With `intent` only: `round` for round icon buttons. */
    shape?: ButtonShape
    asChild?: boolean
    /** With `intent` only: spinner in place of the leading icon, aria-busy, disabled. */
    loading?: boolean
    /** With `intent` only: an icon before the label (sized by the button). */
    leftIcon?: React.ReactNode
    /** With `intent` only: an icon after the label. */
    rightIcon?: React.ReactNode
}

const IntentButton = React.forwardRef<HTMLButtonElement, ButtonProps & { intent: ButtonIntent }>(
    ({ className, intent, size, shape, asChild = false, loading = false, leftIcon, rightIcon, disabled, children, ...props }, ref) => {
        const Comp = asChild ? Slot : "button"
        const resolvedSize = intentSize(size)
        const iconOnly = ICON_SIZES.has(resolvedSize)
        const off = Boolean(disabled || loading)
        const spinner = <Loader2 aria-hidden="true" className="animate-spin" />
        const lead = loading && !iconOnly ? spinner : leftIcon
        const content = loading && iconOnly ? spinner : children
        return (
            <Comp
                {...props}
                ref={ref}
                className={buttonVariants({ intent, size: resolvedSize, shape, className })}
                data-intent={intent}
                aria-busy={loading || undefined}
                // A real button gets `disabled`; a slotted link can't, so it gets aria-disabled.
                {...(asChild ? { "aria-disabled": off || undefined } : { disabled: off })}
            >
                {lead}
                {asChild ? <Slottable>{content}</Slottable> : content}
                {rightIcon}
            </Comp>
        )
    }
)
IntentButton.displayName = "IntentButton"

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
    ({ className, variant, size, asChild = false, children, intent, shape, loading, leftIcon, rightIcon, ...props }, ref) => {
        if (intent) {
            return (
                <IntentButton
                    ref={ref}
                    intent={intent}
                    size={size}
                    shape={shape}
                    asChild={asChild}
                    loading={loading}
                    leftIcon={leftIcon}
                    rightIcon={rightIcon}
                    className={className}
                    {...props}
                >
                    {children}
                </IntentButton>
            )
        }
        if (process.env.NODE_ENV !== "production" && (loading !== undefined || leftIcon || rightIcon || shape)) {
            console.warn("Button: loading, leftIcon, rightIcon and shape work only with `intent`.")
        }
        // The pre-5a render path, unchanged.
        const Comp = asChild ? Slot : "button"
        return (
            <Comp
                className={cn(buttonVariants({ variant, size, className }))}
                ref={ref}
                {...props}
            >
                {variant === 'submit' && <SendHorizonal className="mr-2 h-4 w-4" />}
                {children}
            </Comp>
        )
    }
)
Button.displayName = "Button"

export interface IconButtonProps
    extends Omit<ButtonProps, "children" | "variant" | "size" | "leftIcon" | "rightIcon" | "aria-label" | "intent"> {
    /** Spoken name and tooltip. Required: an icon alone says nothing to a screen reader (B13). */
    label: string
    icon: React.ReactNode
    /** Defaults to `ghost`. */
    intent?: ButtonIntent
    size?: Extract<ButtonSize, "icon-sm" | "icon" | "icon-lg">
    /** Show `label` as the native tooltip (title). Turn off only when a visible text says it. */
    tooltip?: boolean
}

/** An icon-only button with a required spoken name (D8, B13). */
const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
    ({ label, icon, intent = "ghost", size = "icon", tooltip = true, title, ...props }, ref) => (
        <Button
            ref={ref}
            intent={intent}
            size={size}
            aria-label={label}
            title={tooltip ? (title ?? label) : title}
            {...props}
        >
            {icon}
        </Button>
    )
)
IconButton.displayName = "IconButton"

export { Button, IconButton, buttonVariants }
