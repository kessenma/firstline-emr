// apps/web/components/ui/text.tsx
//
// Text on its type role (design-system plan D4, Phase 3). The role sets size, line height,
// weight and tracking through the generated `text-<role>` utilities
// (packages/shared/src/theme/typeRolesCss.ts), so screens stop picking sizes:
//
//   <Text role="caption" tone="muted">Updated 5 min ago</Text>
//   <Heading level={2}>Medicines</Heading>               // h2 drawn as sectionTitle
//   <Heading level={1} role="display">Welcome back</Heading>
//
// `role` here is the TYPE role. The ARIA role, rarely needed on text, is `ariaRole`.
import * as React from "react"
import type { TypeRoleName } from "@firstline/shared/theme"
import { cn } from "@/lib/utils"

/** Every type role that has a web utility (button labels come from Button). */
export type TextRole = Exclude<TypeRoleName, "button">

/** The class each role is drawn with (generated in apps/web/styles/theme.generated.css). */
export const textRoleClass: Record<TextRole, string> = {
  display: "text-display",
  pageTitle: "text-page-title",
  sectionTitle: "text-section-title",
  cardTitle: "text-card-title",
  body: "text-body",
  bodyStrong: "text-body-strong",
  reading: "text-reading",
  label: "text-label",
  caption: "text-caption",
  overline: "text-overline",
  value: "text-value",
  code: "text-code",
}

/** Text colours that keep 4.5:1 on the page, cards and muted in both themes. */
export type TextTone = "inherit" | "default" | "muted" | "destructive" | "warning" | "success"

export const textToneClass: Record<TextTone, string> = {
  inherit: "",
  default: "text-foreground",
  muted: "text-muted-foreground",
  destructive: "text-destructive",
  warning: "text-warning-text",
  success: "text-success-text",
}

/** `cn(role, tone, tabular, extra)`: for elements that can't use the components below. */
export function textClass(
  role: TextRole,
  options: { tone?: TextTone; tabular?: boolean; className?: string } = {},
): string {
  return cn(
    textRoleClass[role],
    textToneClass[options.tone ?? "inherit"],
    options.tabular && "tabular-nums",
    options.className,
  )
}

type HtmlTextProps = Omit<React.HTMLAttributes<HTMLElement>, "role">

export interface TextProps extends HtmlTextProps {
  /** Type role. Default `body`. */
  role?: TextRole
  /** Element to render. Default `p` for body and reading text, `span` for the rest. */
  as?: React.ElementType
  /** Colour. Default `inherit` (no colour class). */
  tone?: TextTone
  /** Figures that line up in columns (`value` and `code` already have them). */
  tabular?: boolean
  /** The ARIA role, since `role` is the type role. */
  ariaRole?: React.AriaRole
}

const Text = React.forwardRef<HTMLElement, TextProps>(
  ({ role = "body", as, tone, tabular, ariaRole, className, ...props }, ref) => {
    const Component = as ?? (role === "body" || role === "reading" ? "p" : "span")
    return (
      <Component
        ref={ref}
        role={ariaRole}
        className={textClass(role, { tone, tabular, className })}
        {...props}
      />
    )
  },
)
Text.displayName = "Text"

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

/** What a heading level looks like when no role is given (W9: level and look are separate). */
export const headingRoleForLevel: Record<HeadingLevel, TextRole> = {
  1: "pageTitle",
  2: "sectionTitle",
  3: "cardTitle",
  4: "bodyStrong",
  5: "bodyStrong",
  6: "bodyStrong",
}

export interface HeadingProps extends HtmlTextProps {
  /** Document outline level: one h1 per page (PageHeader), h2 for sections... */
  level: HeadingLevel
  /** Type role, when the look differs from the level's default. */
  role?: TextRole
  /** Colour. Default `default` (foreground). */
  tone?: TextTone
  ariaRole?: React.AriaRole
}

const Heading = React.forwardRef<HTMLHeadingElement, HeadingProps>(
  ({ level, role, tone = "default", ariaRole, className, ...props }, ref) => {
    const Tag = `h${level}` as const
    return (
      <Tag
        ref={ref}
        role={ariaRole}
        className={textClass(role ?? headingRoleForLevel[level], { tone, className })}
        {...props}
      />
    )
  },
)
Heading.displayName = "Heading"

export { Text, Heading }
export default Text
