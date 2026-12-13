"use client";

// "Add another" list of plain-text entries: one input per item (OpenEMR plan, P1-C).
// Used by the web create-patient form, PMHx/PSHx selections and the Telegram intake form.
// Labels come from the caller so the patient form can translate them.

import { useEffect, useRef } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface ListEntriesInputProps {
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  addLabel: string;
  removeLabel: string;
  /** Prefix for input ids and test hooks, e.g. "medication". */
  name: string;
  maxLength?: number;
  maxEntries?: number;
  inputClassName?: string;
}

export function ListEntriesInput({
  values,
  onChange,
  placeholder,
  addLabel,
  removeLabel,
  name,
  maxLength = 255,
  maxEntries = 30,
  inputClassName,
}: ListEntriesInputProps) {
  // Always show at least one input.
  const rows = values.length > 0 ? values : [""];
  const focusIndex = useRef<number | null>(null);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (focusIndex.current !== null) {
      inputs.current[focusIndex.current]?.focus();
      focusIndex.current = null;
    }
  });

  const setAt = (index: number, value: string) =>
    onChange(rows.map((v, i) => (i === index ? value : v)));

  const removeAt = (index: number) => {
    const next = rows.filter((_, i) => i !== index);
    onChange(next.length > 0 ? next : [""]);
    focusIndex.current = Math.max(0, Math.min(index, next.length - 1));
  };

  const lastIsEmpty = rows[rows.length - 1].trim() === "";
  const canAdd = !lastIsEmpty && rows.length < maxEntries;

  const add = () => {
    if (!canAdd) return;
    focusIndex.current = rows.length;
    onChange([...rows, ""]);
  };

  return (
    <div className="flex flex-col gap-2" data-testid={`${name}-list`}>
      {rows.map((value, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            ref={(el) => {
              inputs.current[index] = el;
            }}
            id={`${name}-${index}`}
            name={`${name}-${index}`}
            value={value}
            maxLength={maxLength}
            placeholder={placeholder}
            aria-label={`${placeholder} ${index + 1}`}
            onChange={(e) => setAt(index, e.target.value)}
            onKeyDown={(e) => {
              // Enter adds the next entry instead of submitting the form.
              if (e.key === "Enter") {
                e.preventDefault();
                if (index === rows.length - 1) add();
                else inputs.current[index + 1]?.focus();
              }
            }}
            className={cn("flex-1 bg-background", inputClassName)}
          />
          {(rows.length > 1 || value !== "") && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`${removeLabel} ${index + 1}`}
              title={removeLabel}
              onClick={() => removeAt(index)}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={add}
        disabled={!canAdd}
        className="self-start flex items-center gap-1.5"
      >
        <Plus className="h-4 w-4" />
        {addLabel}
      </Button>
    </div>
  );
}

/** Non-empty, trimmed entries (what a form submits). */
export function filledEntries(values: readonly string[]): string[] {
  return values.map((v) => v.trim()).filter((v) => v !== "");
}
