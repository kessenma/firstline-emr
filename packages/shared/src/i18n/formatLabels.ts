// packages/shared/src/i18n/formatLabels.ts
//
// What the settings screens call each display format (README D21). Marked here, shown with
// `t(label)` where drawn; each choice also shows an example made by the helpers themselves.
import { msg, type MessageDescriptor } from "./core";
import type { DateFormat, NumberFormat, TimeFormat } from "./formats";

export const NUMBER_FORMAT_LABELS: Readonly<Record<NumberFormat, MessageDescriptor>> = {
  point: msg("Decimal point"),
  comma: msg("Decimal comma"),
  arabic: msg("Arabic-Indic digits"),
};

export const DATE_FORMAT_LABELS: Readonly<Record<DateFormat, MessageDescriptor>> = {
  month: msg("Month as a word"),
  dmy: msg("Day, month, year"),
  mdy: msg("Month, day, year"),
  iso: msg("Year, month, day (ISO)"),
};

export const TIME_FORMAT_LABELS: Readonly<Record<TimeFormat, MessageDescriptor>> = {
  "24h": msg("24-hour clock"),
  "12h": msg("12-hour clock"),
};

/** The moment every example on a settings screen shows: 4 March 2026, 14:05. */
export const FORMAT_EXAMPLE_MOMENT = { year: 2026, month: 3, day: 4, hour: 14, minute: 5 } as const;
/** The number every example shows. */
export const FORMAT_EXAMPLE_NUMBER = 1.5;
