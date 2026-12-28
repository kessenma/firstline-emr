// apps/web/components/ui/code.tsx
//
// Codes and identifiers on the `code` role (design-system plan D3/D4, W6): Geist Mono at 13/20
// with tabular figures and the slashed zero, so 0/O and 1/l/I can't be mixed up in record
// numbers, ICD codes, keys and ids.
import * as React from "react"
import { cn } from "@/lib/utils"
import { textClass, type TextTone } from "@/components/ui/text"

export interface CodeProps extends React.HTMLAttributes<HTMLElement> {
  tone?: TextTone
}

/** Inline code or identifier. */
export function Code({ tone = "inherit", className, ...props }: CodeProps) {
  return <code className={textClass("code", { tone, className })} {...props} />
}

/**
 * A shortened identifier that never looks whole: the first `keep` characters and "…".
 * Ids no longer than `keep` + 1 stay as they are.
 */
export function shortId(id: string, keep = 8): string {
  return id.length > keep + 1 ? `${id.slice(0, keep)}…` : id
}

export interface RecordIdProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The record number as shown (already padded, e.g. "000017"). */
  value: string
  /** Words before the number. Default "Record no." */
  label?: string
}

/** "Record no. 000017": the words in the UI face, the number in the code role. */
export function RecordId({ value, label = "Record no.", className, ...props }: RecordIdProps) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5", className)} {...props}>
      <span className={textClass("caption")}>{label}</span>
      <Code>{value}</Code>
    </span>
  )
}

export default Code
