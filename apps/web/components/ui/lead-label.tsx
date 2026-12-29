// apps/web/components/ui/lead-label.tsx
//
// A lead's label after a person's name: who leads on this mission. The words come from
// @firstline/shared/my-cases (missionRoleLabels.ts): pass what leadLabelOf() gives, never a
// typed label (lib/missionRoleLabels.guard.test.ts).
//
// Small text in a thin outline, greyscale in both themes: no colour carries the meaning. It
// never shrinks or breaks inside; put it in a row that wraps, so a long name keeps its place
// and the label moves under it on a narrow screen. Not interactive.
import * as React from "react"
import { cn } from "@/lib/utils"

export interface LeadLabelProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  /** The label, or nothing for a person who leads nothing on this mission. */
  label?: string | null
}

export function LeadLabel({ label, className, ...props }: LeadLabelProps) {
  if (!label) return null
  return (
    <span
      data-lead-label=""
      className={cn(
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[hsl(var(--border-strong))] px-1.5 text-caption text-foreground",
        className,
      )}
      {...props}
    >
      {label}
    </span>
  )
}

export default LeadLabel
