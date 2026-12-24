// apps/web/components/user-profile/settings/view/FormatsSetting.tsx
"use client";
// The person's number, date and time formats (docs/features/languages README D21; Kyle's
// answers to Q2 and Q12). Like the units: chosen here, stored with the account, shown in every
// chart and list. They change what is shown only: stored values and typing stay as they were.
import React, { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import {
  DATE_FORMATS,
  DATE_FORMAT_LABELS,
  FORMAT_EXAMPLE_MOMENT,
  FORMAT_EXAMPLE_NUMBER,
  NUMBER_FORMATS,
  NUMBER_FORMAT_LABELS,
  TIME_FORMATS,
  TIME_FORMAT_LABELS,
  clinicalDate,
  currentI18n,
  displayNumber,
  t,
  type MessageDescriptor,
} from "@firstline/shared/i18n";
import { Clinical } from "@firstline/shared/i18n/react";
import { useDisplayFormats } from "@/hooks/useDisplayFormats";
import type { PersonFormats } from "@/lib/i18n/formatsCookie";
import { cn } from "@/utils/classNames";

const EXAMPLE = new Date(
  FORMAT_EXAMPLE_MOMENT.year,
  FORMAT_EXAMPLE_MOMENT.month - 1,
  FORMAT_EXAMPLE_MOMENT.day,
  FORMAT_EXAMPLE_MOMENT.hour,
  FORMAT_EXAMPLE_MOMENT.minute,
);

/** One row of choices; each button shows the example drawn in that format. */
function Choices<K extends string>({
  name,
  keys,
  value,
  labels,
  example,
  disabled,
  onChange,
}: {
  name: string;
  keys: readonly K[];
  value: K;
  labels: Readonly<Record<K, MessageDescriptor>>;
  example: (key: K) => string;
  disabled: boolean;
  onChange: (key: K) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="inline-flex flex-wrap overflow-hidden rounded-md border border-input">
      {keys.map((key, i) => {
        const on = key === value;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t(labels[key])}
            title={t(labels[key])}
            disabled={disabled}
            onClick={() => {
              if (!on) onChange(key);
            }}
            className={cn(
              "h-9 px-2.5 text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
              i > 0 && "border-l border-input",
              on ? "bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-accent/40",
            )}
          >
            <Clinical>{example(key)}</Clinical>
          </button>
        );
      })}
    </div>
  );
}

export default function FormatsSetting() {
  const { formats, setFormats, isLoading } = useDisplayFormats();
  const [pending, setPending] = useState<PersonFormats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = pending ?? formats;
  const i18n = currentI18n();

  // Drop the optimistic choice once the saved settings say the same.
  useEffect(() => {
    if (pending && pending.number === formats.number && pending.date === formats.date && pending.time === formats.time) {
      setPending(null);
    }
  }, [pending, formats]);

  const choose = (next: Partial<PersonFormats>) => {
    setPending({ ...shown, ...next });
    setError(null);
    setFormats(next, {
      onError: () => {
        setPending(null);
        setError("Couldn't save your formats. Try again.");
      },
    });
  };
  const busy = isLoading || pending !== null;
  const numberLabel = "Numbers";
  const dateLabel = "Dates";
  const clockLabel = "Clock";

  return (
    <section
      aria-labelledby="formats-setting-heading"
      className="mt-4 flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h3 id="formats-setting-heading" className="flex items-center gap-2 text-lg font-medium">
        <CalendarDays className="h-5 w-5 text-primary" aria-hidden />
        Numbers and dates
      </h3>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium">{numberLabel}</span>
        <Choices
          name={numberLabel}
          keys={NUMBER_FORMATS}
          value={shown.number}
          labels={NUMBER_FORMAT_LABELS}
          example={(number) => displayNumber(FORMAT_EXAMPLE_NUMBER, undefined, i18n.withFormats({ number }))}
          disabled={busy}
          onChange={(number) => choose({ number })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium">{dateLabel}</span>
        <Choices
          name={dateLabel}
          keys={DATE_FORMATS}
          value={shown.date}
          labels={DATE_FORMAT_LABELS}
          example={(date) => clinicalDate(EXAMPLE, "date", i18n.withFormats({ date, number: shown.number }))}
          disabled={busy}
          onChange={(date) => choose({ date })}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-medium">{clockLabel}</span>
        <Choices
          name={clockLabel}
          keys={TIME_FORMATS}
          value={shown.time}
          labels={TIME_FORMAT_LABELS}
          example={(time) => clinicalDate(EXAMPLE, "time", i18n.withFormats({ time, number: shown.number }))}
          disabled={busy}
          onChange={(time) => choose({ time })}
        />
      </div>
      <p className="text-sm text-muted-foreground">
        Doses, vital signs, lab values and dates are shown to you this way. What is stored, and
        what you type, stay as they are: typing 2,500 is still refused, because it could mean 2.5
        or 2500.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
