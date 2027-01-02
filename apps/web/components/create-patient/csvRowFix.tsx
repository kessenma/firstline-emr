"use client";
// apps/web/components/create-patient/csvRowFix.tsx
//
// The fix-the-rows pieces of a spreadsheet upload: editable table cells that show a row's
// problem, and the panel that lists the problems with one-click fixes (matching and checks
// live in csvMatch.ts). Used by the patient upload (BulkPatientUploadCSV) and the
// case import of the Theatre list (my-cases ImportDialog), so both fix rows the same way.

import type React from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ValidationIssue } from "./csvMatch";
import { t, plural } from "@firstline/shared/i18n";
import { T } from "@firstline/shared/i18n/react";

// Cell components defined OUTSIDE the main component to prevent re-creation on each render
export interface EditableCellProps {
  value: string;
  rowId: number;
  field: string;
  onUpdate: (rowId: number, field: string, value: string) => void;
  issue?: ValidationIssue;
  className?: string;
  numericOnly?: boolean; // Shows numeric keyboard and filters non-digit input
}

export function EditableTextCell({ value, rowId, field, onUpdate, issue, className = "", numericOnly = false }: EditableCellProps) {
  const isError = issue?.type === "error";
  const isCorrected = issue?.type === "corrected";

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let newValue = e.target.value;
    if (numericOnly) {
      // Strip non-digit characters
      newValue = newValue.replace(/[^0-9]/g, "");
    }
    onUpdate(rowId, field, newValue);
  };

  return (
    <input
      type="text"
      inputMode={numericOnly ? "tel" : undefined}
      pattern={numericOnly ? "[0-9]*" : undefined}
      value={value}
      onChange={handleChange}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.stopPropagation()}
      className={`w-full px-2 py-1 text-sm border-0 focus:ring-1 focus:ring-primary rounded ${
        isError
          ? "bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-200"
          : isCorrected
            ? "bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200"
            : "bg-transparent"
      } ${className}`}
    />
  );
}

export interface EditableDateCellProps {
  value: string;
  rowId: number;
  onUpdate: (rowId: number, field: string, value: string) => void;
  issue?: ValidationIssue;
}

export function EditableDateCell({ value, rowId, onUpdate, issue }: EditableDateCellProps) {
  const isError = issue?.type === "error";
  const isCorrected = issue?.type === "corrected";

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputValue = e.target.value;

    // Remove all non-digit characters to re-format
    const cleaned = inputValue.replace(/[^0-9]/g, "");

    // Auto-format as YYYY-MM-DD
    let formatted = cleaned;
    if (cleaned.length > 4) {
      formatted = cleaned.slice(0, 4) + "-" + cleaned.slice(4);
    }
    if (cleaned.length > 6) {
      formatted = formatted.slice(0, 7) + "-" + formatted.slice(7, 9);
    }

    // Limit to 10 characters (YYYY-MM-DD)
    if (formatted.length > 10) {
      formatted = formatted.slice(0, 10);
    }

    onUpdate(rowId, "dob", formatted);
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={value}
      onChange={handleChange}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.stopPropagation()}
      placeholder="YYYY-MM-DD"
      maxLength={10}
      className={`w-full px-2 py-1 text-sm border-0 focus:ring-1 focus:ring-primary rounded ${
        isError
          ? "bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-200"
          : isCorrected
            ? "bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200"
            : "bg-transparent"
      }`}
    />
  );
}

export interface EditableSelectCellProps {
  value: string;
  rowId: number;
  field: string;
  options: string[];
  onUpdate: (rowId: number, field: string, value: string) => void;
  issue?: ValidationIssue;
}

export function EditableSelectCell({ value, rowId, field, options, onUpdate, issue }: EditableSelectCellProps) {
  const isError = issue?.type === "error";
  const isCorrected = issue?.type === "corrected";

  return (
    <select
      value={value}
      onChange={(e) => onUpdate(rowId, field, e.target.value)}
      onKeyDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onFocus={(e) => e.stopPropagation()}
      className={`w-full px-1 py-1 text-sm border-0 rounded focus:ring-1 focus:ring-primary cursor-pointer ${
        isError
          ? "bg-yellow-50 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-200"
          : isCorrected
            ? "bg-blue-50 dark:bg-blue-900/30 text-blue-800 dark:text-blue-200"
            : "bg-transparent"
      }`}
    >
      {!options.includes(value) && value && (
        <option value={value} className="text-yellow-600">
          {value} (invalid)
        </option>
      )}
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  );
}

export interface RowIssuesPanelProps {
  issues: ValidationIssue[];
  onApply: (issue: ValidationIssue) => void;
  onApplyAll: () => void;
  /** Shown after the error count ("upload blocked"). */
  blockedWord?: string;
  errorHint?: string;
  /** The line above the corrected values. */
  correctedHint?: string;
  onShowAllowed?: () => void;
}

/** The corrected values and the errors of an upload, each error with its fix when one is known. */
export function RowIssuesPanel({
  issues,
  onApply,
  onApplyAll,
  blockedWord = "upload blocked",
  errorHint = "The following values don't match any allowed options. Fix them before uploading.",
  correctedHint = "Case mismatches were automatically fixed:",
  onShowAllowed,
}: RowIssuesPanelProps) {
  if (issues.length === 0) return null;
  return (
    <div className="space-y-3">
      {/* Corrections (auto-fixed) */}
      {issues.filter((i) => i.type === "corrected").length > 0 && (
        <div className="p-4 border border-blue-500/50 rounded-lg bg-blue-50 dark:bg-blue-900/20 space-y-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0" />
            <span className="font-medium text-blue-800 dark:text-blue-200">
              {plural(issues.filter((i) => i.type === "corrected").length, { one: "# value auto-corrected", other: "# values auto-corrected" })}
            </span>
          </div>
          <p className="text-sm text-blue-700 dark:text-blue-300">
            {correctedHint}
          </p>
          <ul className="text-sm text-blue-700 dark:text-blue-300 space-y-1 max-h-24 overflow-y-auto">
            {issues
              .filter((i) => i.type === "corrected")
              .map((i, idx) => (
                <li key={idx}>
                  <T>Row {i.row}: <span className="font-medium">{i.field}</span> &quot;{i.originalValue}&quot; → &quot;{i.correctedValue}&quot;</T>
                </li>
              ))}
          </ul>
        </div>
      )}

      {/* Errors (no match found) */}
      {issues.filter((i) => i.type === "error").length > 0 && (
        <div className="p-4 border border-red-500/50 rounded-lg bg-red-50 dark:bg-red-900/20 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span className="font-medium text-red-800 dark:text-red-200">
                {plural(issues.filter((i) => i.type === "error").length, { one: "# validation error", other: "# validation errors" })}{` - ${blockedWord}`}
              </span>
            </div>
            {issues.filter((i) => i.type === "error" && i.suggestedValue).length > 0 && (
              <Button
                type="button"
                intent="outline"
                size="sm"
                onClick={onApplyAll}
              >
                {t("Apply All Fixes ({count})", { count: issues.filter((i) => i.type === "error" && i.suggestedValue).length })}
              </Button>
            )}
          </div>
          <p className="text-sm text-red-700 dark:text-red-300">
            {errorHint}
          </p>
          <ul className="text-sm text-red-700 dark:text-red-300 space-y-2 max-h-32 overflow-y-auto">
            {issues
              .filter((i) => i.type === "error")
              .map((i, idx) => (
                <li key={idx} className="flex items-center gap-2 flex-wrap">
                  <span>
                    {i.message ? (
                      `Row ${i.row}: ${i.message}`
                    ) : (
                      <>
                        <T>Row {i.row}: <span className="font-medium">{i.field}</span> = &quot;{i.originalValue}&quot;</T>
                      </>
                    )}
                  </span>
                  {i.suggestedValue ? (
                    <Button
                      type="button"
                      intent="outline"
                      size="sm"
                      onClick={() => onApply(i)}
                    >
                      Fix: &quot;{i.suggestedValue}&quot;
                    </Button>
                  ) : (
                    <span className="text-xs text-red-500 dark:text-red-400 italic">
                      (no suggestion - edit in table)
                    </span>
                  )}
                </li>
              ))}
          </ul>
          {onShowAllowed && (
            <Button
              type="button"
              intent="link"
              size="sm"
              onClick={onShowAllowed}
            >
              View allowed values
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
