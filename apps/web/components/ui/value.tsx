// apps/web/components/ui/value.tsx
//
// A clinical value with its label and unit (design-system plan Phase 3, W7): vitals, lab
// results, doses, counts. The value is on the `value` role (16/22, 600) with tabular figures,
// so numbers line up down a column; the label is a muted caption above it.
//
// Inside a <dl> (default) it renders <dt>/<dd>; elsewhere pass `inList={false}`.
// The value and its unit are one left-to-right run (<bdi dir="ltr">), so "40 mg" stays
// "40 mg" on a right-to-left page.
import * as React from "react"
import { cn } from "@/lib/utils"
import { textClass, type TextRole, type TextTone } from "@/components/ui/text"

export interface ValueProps extends Omit<React.HTMLAttributes<HTMLElement>, "role"> {
  /** What is measured: "Pulse", "Dose". */
  label: React.ReactNode
  /** The value itself (number, or number with its own unit from a formatter). */
  children: React.ReactNode
  /** Unit drawn smaller and muted after the value: "mmHg", "/min". */
  unit?: React.ReactNode
  /** Type role of the value. Default `value`; `body` / `bodyStrong` for dense rows. */
  role?: Extract<TextRole, "value" | "body" | "bodyStrong">
  /** Colour of the value (e.g. `warning` when outside the usual range). Default `default`. */
  tone?: TextTone
  /** Render <dt>/<dd> for use inside a <dl>. Default true. */
  inList?: boolean
  /** Extra classes on the value element. */
  valueClassName?: string
  /** Icon before the value (e.g. a warning sign with its own aria-label). */
  icon?: React.ReactNode
}

export function Value({
  label,
  children,
  unit,
  role = "value",
  tone = "default",
  inList = true,
  className,
  valueClassName,
  icon,
  ...props
}: ValueProps) {
  const Term = inList ? "dt" : "span"
  const Def = inList ? "dd" : "span"
  return (
    <div className={cn("flex flex-col", className)} {...props}>
      <Term className={textClass("caption", { tone: "muted" })}>{label}</Term>
      <Def className={textClass(role, { tone, tabular: true, className: cn("flex items-center gap-1", valueClassName) })}>
        {icon}
        <bdi dir="ltr">
          {children}
          {unit !== undefined && (
            <span className={textClass("caption", { tone: "muted", className: "ml-1" })}>{unit}</span>
          )}
        </bdi>
      </Def>
    </div>
  )
}

export default Value
