// apps/web/components/adminDashboard/sections/beta-features/anesthesia/LimitTableCard.tsx
// Which table of local anesthetic limits the organization uses (plan D22). The published
// tables are shown with their source beside every number; the organization may type its own
// rows instead; or the check stays off. The server stores the choice only.
//
// Every number and sentence about a published table comes from
// packages/shared/src/anesthesia/localAnestheticLimits.ts and is shown as it is there.
"use client"

import { useEffect, useState } from "react"
import { Loader2, Plus, Trash2 } from "lucide-react"
import {
  CHECK_DOES_NOT,
  CHECK_NOT_ADVICE,
  LIMIT_CHOICE_UNCHANGED,
  LIMITS_DIFFER,
  PUBLISHED_TABLES,
  activeTable,
  emptyOwnRow,
  readOwnRows,
  rowText,
  sameLimitChoice,
  type LimitSettings,
  type LimitTableChoiceInput,
  type LimitTableChoiceRow,
  type LimitTableId,
  type OwnRowDraft,
} from "@firstline/shared/anesthesia"
import { currentI18n } from "@firstline/shared/i18n"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { whoAndWhen, type AnesthesiaSettingsViewModel } from "./AnesthesiaSettingsViewModel"

const input = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
const OWN_FIELDS: readonly { key: keyof OwnRowDraft; label: string }[] = [
  { key: "name", label: "Drug" },
  { key: "mgPerKg", label: "mg per kg" },
  { key: "maxMg", label: "At most, mg" },
  { key: "epiMgPerKg", label: "With epinephrine: mg per kg" },
  { key: "epiMaxMg", label: "With epinephrine: at most, mg" },
]

export type LimitPick = LimitTableId | "off"

/**
 * What "Save the choice" sends, or why it sends nothing. The choice that is already in use is
 * not sent again (with nobody having picked, that is "off"), and the organization's own table
 * is not sent without a row that can be read.
 */
export function readLimitTablePick(
  pick: LimitPick,
  ownRows: readonly OwnRowDraft[],
  current: Pick<LimitTableChoiceRow, "tableId" | "ownRows"> | null,
): { ok: true; value: LimitTableChoiceInput } | { ok: false; errors: string[]; unchanged?: true } {
  const inUse: LimitSettings = { tableId: current?.tableId ?? null, ownRows: current?.ownRows ?? [] }
  const tableId = pick === "off" ? null : pick
  const typed = tableId === "own" ? ownRows.filter((r) => OWN_FIELDS.some((f) => r[f.key].trim() !== "")) : []
  if (tableId === "own") {
    if (typed.length === 0) return { ok: false, errors: ["Add at least one row to your own table."] }
    const read = readOwnRows(typed, currentI18n())
    if (read.errors.length > 0) return { ok: false, errors: read.errors }
  }
  if (sameLimitChoice({ tableId, ownRows: typed }, inUse)) return { ok: false, errors: [LIMIT_CHOICE_UNCHANGED], unchanged: true }
  return { ok: true, value: { id: null, tableId, ownRows: typed } }
}

export function LimitTableCard({ vm }: { vm: AnesthesiaSettingsViewModel }) {
  const current = vm.limitChoice
  const inUse: LimitPick = current?.tableId ?? "off"
  const [pick, setPick] = useState<LimitPick>(inUse)
  const [ownRows, setOwnRows] = useState<OwnRowDraft[]>(current?.ownRows ?? [])
  const [errors, setErrors] = useState<string[]>([])
  // Saved rows of the own table that can't be read any more (2,500: 2.5 or 2500?): the check
  // leaves them out, so say which drugs are not checked.
  const storedUnreadable = current?.tableId === "own" ? (activeTable({ tableId: "own", ownRows: current.ownRows })?.notes ?? []) : []

  // Follow the saved choice when it loads or changes.
  useEffect(() => {
    setPick(current?.tableId ?? "off")
    setOwnRows(current?.tableId === "own" ? current.ownRows : [])
    setErrors([])
  }, [current?.id, current?.tableId, current?.ownRows])

  const read = readLimitTablePick(pick, ownRows, current)
  // Nothing was chosen: the button stays off, so a stray click can't leave a row behind.
  const unchanged = !read.ok && read.unchanged === true
  const save = async () => {
    if (!read.ok) return setErrors(read.unchanged ? [] : read.errors)
    setErrors([])
    await vm.chooseLimitTable(read.value)
  }

  const picked = whoAndWhen(current?.pickedByName, current?.pickedAt)
  const choice = (value: LimitPick, title: string, children?: React.ReactNode) => (
    <div
      key={value}
      className={`flex flex-col gap-2 rounded-lg border p-4 ${pick === value ? "border-primary" : "border-border"}`}
      data-limit-table={value}
    >
      <label className="flex cursor-pointer items-center gap-2">
        <input type="radio" name="limit-table" className="h-4 w-4" checked={pick === value} onChange={() => setPick(value)} />
        <span className="text-sm font-semibold text-foreground">{title}</span>
        {inUse === value && (
          <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">In use</span>
        )}
      </label>
      {children}
    </div>
  )

  return (
    <Card data-anesthesia-setting="limit-table">
      <CardHeader>
        <CardTitle>Local anesthetic limit table</CardTitle>
        <CardDescription>
          {`${LIMITS_DIFFER} ${CHECK_NOT_ADVICE} `}
          The check adds up the local anesthetic charted in one case and shows it as a percent of the limit in the
          table picked here. Until a table is picked, the check is off.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground" data-limit-table-picked>
          {picked ? `Picked by ${picked}.` : "Nobody has picked a table yet: the check is off."}
        </p>

        {choice("off", "No table: the check is off")}

        {PUBLISHED_TABLES.map((table) =>
          choice(
            table.id,
            table.name,
            <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm text-foreground">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="py-1 pr-4 font-medium">Limit</th>
                      <th className="py-1 font-medium">Source of this number</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.flatMap((row) =>
                      rowText(row).map((line) => (
                        <tr key={line} className="border-b border-border last:border-b-0">
                          <td className="py-1 pr-4 align-top font-medium">{line}</td>
                          <td className="py-1 align-top text-xs text-muted-foreground">{table.source}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
              {table.sourceUrl && (
                <a href={table.sourceUrl} target="_blank" rel="noreferrer" className="w-fit break-all text-xs text-primary underline-offset-4 hover:underline">
                  {table.sourceUrl}
                </a>
              )}
              {table.notes.map((note) => (
                <p key={note} className="text-xs text-muted-foreground">
                  {note}
                </p>
              ))}
            </>,
          ),
        )}

        {choice(
          "own",
          "Our own table",
          <>
            <p className="text-xs text-muted-foreground">
              Your organization{"'"}s own limits, typed by you. A row needs the drug and mg per kg, a maximum in mg, or
              both. The numbers are kept as typed.
            </p>
            {storedUnreadable.length > 0 && (
              <ul role="status" className="flex flex-col gap-1 text-xs text-red-700 dark:text-red-400" data-limit-table-unreadable>
                {storedUnreadable.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
            {ownRows.map((row, index) => (
              <div key={index} className="grid grid-cols-1 items-end gap-2 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto]" data-own-row={index}>
                {OWN_FIELDS.map((f) => (
                  <label key={f.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
                    <span>{f.label}</span>
                    <input
                      className={input}
                      inputMode={f.key === "name" ? "text" : "decimal"}
                      value={row[f.key]}
                      onChange={(e) => setOwnRows((rows) => rows.map((r, i) => (i === index ? { ...r, [f.key]: e.target.value } : r)))}
                    />
                  </label>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={`Remove row ${index + 1}`}
                  onClick={() => setOwnRows((rows) => rows.filter((_, i) => i !== index))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => {
                setPick("own")
                setOwnRows((rows) => [...rows, emptyOwnRow()])
              }}
            >
              <Plus className="mr-2 h-4 w-4" />
              Add a row
            </Button>
          </>,
        )}

        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-foreground">What the check does not do</span>
          <ul className="flex list-disc flex-col gap-1 pl-5">
            {CHECK_DOES_NOT.map((line) => (
              <li key={line} className="text-xs text-muted-foreground">
                {line}
              </li>
            ))}
          </ul>
        </div>

        {errors.length > 0 && (
          <ul role="alert" className="flex flex-col gap-1 text-sm text-red-700 dark:text-red-400">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" className="w-fit" onClick={save} disabled={vm.savingLimitTable || unchanged} data-limit-table-save>
            {vm.savingLimitTable && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save the choice
          </Button>
          {unchanged && (
            <span className="text-xs text-muted-foreground" data-limit-table-unchanged>
              {LIMIT_CHOICE_UNCHANGED}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

export default LimitTableCard
