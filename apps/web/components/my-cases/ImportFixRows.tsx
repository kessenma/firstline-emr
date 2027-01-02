"use client";
// apps/web/components/my-cases/ImportFixRows.tsx
//
// The case import's fix-the-rows table (Q29): every row of the spreadsheet with its cells
// editable, the cell that stops a row marked, and the list of problems with their fixes. The
// cells and the list are the patient upload's own (components/create-patient/csvRowFix.tsx).

import { X } from "lucide-react";
import type { ImportColumn } from "@firstline/shared/my-cases";
import { IconButton } from "@/components/ui/button";
import type { ValidationIssue } from "../create-patient/csvMatch";
import { EditableDateCell, EditableSelectCell, EditableTextCell, RowIssuesPanel } from "../create-patient/csvRowFix";
import { STANDBY_CHOICES, type FIX_COLUMNS, type FixRow } from "./importFix";
import { t } from "@firstline/shared/i18n";

export function ImportFixRows({
  rows,
  columns,
  issues,
  rooms,
  onCell,
  onRemove,
  onApply,
  onApplyAll,
}: {
  rows: readonly FixRow[];
  columns: typeof FIX_COLUMNS;
  issues: ValidationIssue[];
  rooms: readonly string[];
  onCell: (line: number, field: ImportColumn, value: string) => void;
  onRemove: (line: number) => void;
  onApply: (issue: ValidationIssue) => void;
  onApplyAll: () => void;
}) {
  const issueOf = (line: number, field: string) =>
    issues.find((i) => i.row === line && i.field === field && i.type === "error") ?? issues.find((i) => i.row === line && i.field === field);
  const update = (line: number, field: string, value: string) => onCell(line, field as ImportColumn, value);
  const badRows = new Set(issues.filter((i) => i.type === "error").map((i) => i.row));
  return (
    <div className="flex flex-col gap-3">
      <RowIssuesPanel
        issues={issues}
        onApply={onApply}
        onApplyAll={onApplyAll}
        blockedWord="fix them to plan these rows"
        errorHint={t("Edit the cell in the table, take a fix, or leave the row out.")}
        correctedHint={t("Fixed on reading:")}
      />
      <div className="max-h-72 overflow-auto rounded-md border border-border">
        <table className="w-max min-w-full border-collapse text-sm">
          <thead className="sticky top-0 bg-card">
            <tr className="border-b border-border text-left">
              <th className="px-2 py-1.5 font-medium">Row</th>
              {columns.map((c) => (
                <th key={c.key} className={`${c.width} px-2 py-1.5 font-medium`}>
                  {c.label}
                </th>
              ))}
              <th className="px-2 py-1.5">
                <span className="sr-only">Leave out</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.line} className="border-b border-border last:border-0" data-bad={badRows.has(r.line) || undefined}>
                <td className="px-2 py-1 font-mono text-caption text-muted-foreground">{r.line}</td>
                {columns.map((c) => {
                  const value = r.cells[c.key] ?? "";
                  const issue = issueOf(r.line, c.key);
                  return (
                    <td key={c.key} className={`${c.width} px-1 py-0.5`}>
                      {c.key === "dob" ? (
                        <EditableDateCell value={value} rowId={r.line} onUpdate={update} issue={issue} />
                      ) : c.key === "standby" ? (
                        <EditableSelectCell value={value} rowId={r.line} field={c.key} options={STANDBY_CHOICES} onUpdate={update} issue={issue} />
                      ) : c.key === "room" && rooms.length > 0 ? (
                        <EditableSelectCell value={value} rowId={r.line} field={c.key} options={["", ...rooms]} onUpdate={update} issue={issue} />
                      ) : (
                        <EditableTextCell value={value} rowId={r.line} field={c.key} onUpdate={update} issue={issue} />
                      )}
                    </td>
                  );
                })}
                <td className="px-1 py-0.5">
                  <IconButton type="button" size="icon-sm" label={`Leave row ${r.line} out`} onClick={() => onRemove(r.line)} icon={<X className="h-3.5 w-3.5" />} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
