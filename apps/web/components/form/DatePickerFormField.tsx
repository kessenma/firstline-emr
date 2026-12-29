// components/form/DatePickerFormField.tsx
"use client";

import * as React from "react";
import { format } from "date-fns";
import { CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { useFormContext, useWatch } from "react-hook-form";
import { motion, AnimatePresence } from "framer-motion";

import { cn } from "@/utils/classNames";
import { Button, IconButton } from "./../ui/button";
import { Input } from "./../ui/input";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { useEffect, useMemo, useState } from "react";
import { isSameDay, isValid, parse, startOfDay } from "date-fns";
import {
  dateEntryMessage,
  dateEntryWords,
  datePartsFromDate,
  dobToLocalDate,
  localDateToDateOnly,
  readDateParts,
  readDayPart,
  readYearPart,
  monthLabels,
  monthNameSetChoices,
  monthNameSetSample,
  monthNameSetStart,
  monthNamesDir,
  monthNamesLabel,
  type DateEntryMessageKey,
  type DateForm,
  type DateParts,
  type MonthNameSet,
} from "@firstline/shared/patient-utils";
import { useOrg } from "@/components/org/OrgProvider";
import {
  browserStorage,
  readRememberedMonthNames,
  rememberMonthNames,
} from "./monthNamesMemory";

interface CalendarProps {
  className?: string;
  classNames?: any;
  showOutsideDays?: boolean;
  type?: "future" | "past";
  selected?: Date | undefined;
  onSelect?: (date: Date | undefined) => void;
  mode?: "single" | "range" | "multiple";
  /** First day that can be picked (its whole day); earlier days are disabled. */
  minDate?: Date;
}

/** Whether a picked day falls before the first day allowed (days compared, not hours). */
export function isBeforeMinDay(date: Date, minDate: Date | undefined): boolean {
  return !!minDate && startOfDay(date) < startOfDay(minDate);
}

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  type = "future",
  mode = "single",
  selected,
  onSelect,
  minDate,
  ...props
}: CalendarProps) {
  const today = useMemo(() => new Date(), []);
  const [year, setYear] = React.useState(
    selected?.getFullYear() || today.getFullYear(),
  );
  const [month, setMonth] = React.useState(
    selected?.getMonth() || today.getMonth(),
  );
  const [showYearPicker, setShowYearPicker] = React.useState(false);
  const [showMonthPicker, setShowMonthPicker] = React.useState(false);

  const yearsToShow = 100;

  const years = React.useMemo(() => {
    if (type === "future") {
      return Array.from(
        { length: yearsToShow },
        (_, i) => today.getFullYear() + i,
      );
    } else {
      return Array.from(
        { length: yearsToShow },
        (_, i) => today.getFullYear() - i,
      ).reverse();
    }
  }, [type, today]);

  const handleDateSelect = (date: Date | undefined) => {
    if (date) {
      setYear(date.getFullYear());
      setMonth(date.getMonth());
      onSelect?.(date);
    }
  };

  const goToNextMonth = () => {
    const nextMonth = (month + 1) % 12;
    const nextYear = month === 11 ? year + 1 : year;
    setMonth(nextMonth);
    setYear(nextYear);
  };

  const goToPreviousMonth = () => {
    const prevMonth = (month - 1 + 12) % 12;
    const prevYear = month === 0 ? year - 1 : year;
    setMonth(prevMonth);
    setYear(prevYear);
  };

  const selectYear = (selectedYear: number) => {
    setYear(selectedYear);
    const newDate = new Date(
      selectedYear,
      month,
      selected?.getDate() || today.getDate(),
    );
    onSelect?.(newDate);
    setShowYearPicker(false);
  };

  const selectMonth = (selectedMonth: number) => {
    setMonth(selectedMonth);
    const newDate = new Date(
      year,
      selectedMonth,
      selected?.getDate() || today.getDate(),
    );
    onSelect?.(newDate);
    setShowMonthPicker(false);
  };

  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  return (
    <div className={cn("p-3 w-80", className)}>
      <AnimatePresence mode="wait">
        {showYearPicker ? (
          <motion.div
            key="year-picker"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="text-lg font-semibold text-center">Select Year</div>
            <div className="grid overflow-y-auto grid-cols-4 gap-2 max-h-64">
              {years.map((y) => (
                <motion.div
                  key={y}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Button
                    variant={y === year ? "default" : "outline"}
                    onClick={() => selectYear(y)}
                    className="h-12 w-full"
                  >
                    {y}
                  </Button>
                </motion.div>
              ))}
            </div>
            <div className="flex justify-center">
              <Button variant="ghost" onClick={() => setShowYearPicker(false)}>
                Cancel
              </Button>
            </div>
          </motion.div>
        ) : showMonthPicker ? (
          <motion.div
            key="month-picker"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="text-lg font-semibold text-center">
              Select Month
            </div>
            <div className="grid grid-cols-3 gap-2">
              {months.map((monthName, index) => (
                <motion.div
                  key={monthName}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Button
                    variant={index === month ? "default" : "outline"}
                    onClick={() => selectMonth(index)}
                    className="h-12 w-full"
                  >
                    {monthName}
                  </Button>
                </motion.div>
              ))}
            </div>
            <div className="flex justify-center">
              <Button variant="ghost" onClick={() => setShowMonthPicker(false)}>
                Cancel
              </Button>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="day-picker"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
          >
            <div className="flex justify-between items-center mb-4">
              <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
                <Button variant="ghost" size="sm" onClick={goToPreviousMonth}>
                  <ChevronLeft className="w-4 h-4" />
                </Button>
              </motion.div>
              <div className="flex gap-2">
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowYearPicker(true)}
                  >
                    {year}
                  </Button>
                </motion.div>
                <motion.div
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowMonthPicker(true)}
                  >
                    {format(new Date(year, month), "MMMM")}
                  </Button>
                </motion.div>
              </div>
              <motion.div whileHover={{ scale: 1.1 }} whileTap={{ scale: 0.9 }}>
                <Button variant="ghost" size="sm" onClick={goToNextMonth}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </motion.div>
            </div>
            <DayPicker
              mode={mode as "single"}
              selected={selected}
              onSelect={handleDateSelect}
              month={new Date(year, month)}
              showOutsideDays={showOutsideDays}
              className={classNames?.root}
              modifiersClassNames={{
                selected:
                  "bg-transparent text-primary border-2 border-primary hover:bg-primary/10 hover:text-primary focus:bg-primary focus:text-primary-foreground rounded-full",
              }}
              classNames={{
                ...classNames,
                caption: "hidden",
                caption_label: "hidden",
                nav: "hidden",
                nav_button: "hidden",
                nav_button_previous: "hidden",
                nav_button_next: "hidden",
                table: "w-full border-collapse space-y-1",
                head_row: "flex",
                head_cell:
                  "text-muted-foreground rounded-md w-10 font-normal text-caption",
                row: "flex w-full mt-2",
                cell: "h-10 w-10 text-center text-sm p-0 relative [&:has([aria-selected])]:bg-transparent first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md",
                day: cn(
                  "h-10 w-10 p-0 font-normal aria-selected:opacity-100 rounded-full transition-all duration-200",
                  "hover:bg-accent hover:text-accent-foreground hover:scale-105",
                ),
                day_selected:
                  "bg-transparent text-primary border-2 border-primary hover:bg-primary/10 hover:text-primary focus:bg-primary focus:text-primary-foreground rounded-full",
                selected:
                  "bg-transparent text-primary border-2 border-primary hover:bg-primary/10 hover:text-primary focus:bg-primary focus:text-primary-foreground rounded-full",
                day_today: "bg-accent text-accent-foreground rounded-full",
                today: "bg-accent text-accent-foreground rounded-full",
                day_outside: "text-muted-foreground opacity-50",
                outside: "text-muted-foreground opacity-50",
                day_disabled: "text-muted-foreground opacity-50",
                disabled: "text-muted-foreground opacity-50",
                day_range_middle:
                  "aria-selected:bg-accent aria-selected:text-accent-foreground",
                range_middle:
                  "aria-selected:bg-accent aria-selected:text-accent-foreground",
                day_hidden: "invisible",
                hidden: "invisible",
                ...classNames,
              }}
              disabled={
                minDate
                  ? (date) => isBeforeMinDay(date, minDate)
                  : type === "future"
                    ? (date) => date < new Date()
                    : (date) => date > new Date()
              }
              {...props}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Standalone DatePicker (no react-hook-form dependency)
interface DatePickerProps {
  label?: string;
  type?: "future" | "past";
  value?: string; // ISO date string or YYYY-MM-DD
  onChange?: (dateStr: string) => void;
  className?: string;
  placeholder?: string;
}

export function DatePicker({
  label,
  type = "future",
  value,
  onChange,
  className,
  placeholder = "MM/DD/YYYY",
}: DatePickerProps) {
  const parsedValue = value ? startOfDay(new Date(value)) : undefined;
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    parsedValue && isValid(parsedValue) ? parsedValue : undefined,
  );
  const [inputValue, setInputValue] = useState(
    parsedValue && isValid(parsedValue) ? format(parsedValue, "MM/dd/yyyy") : "",
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);

  useEffect(() => {
    if (value) {
      const d = startOfDay(new Date(value));
      if (isValid(d)) {
        setSelectedDate(d);
        setInputValue(format(d, "MM/dd/yyyy"));
      }
    } else {
      setSelectedDate(undefined);
      setInputValue("");
    }
  }, [value]);

  const handleDateChange = (date: Date | undefined) => {
    const normalized = date ? startOfDay(date) : undefined;
    setSelectedDate(normalized);
    if (normalized) {
      setInputValue(format(normalized, "MM/dd/yyyy"));
      onChange?.(normalized.toISOString().split("T")[0]);
    } else {
      setInputValue("");
      onChange?.("");
    }
    setIsOpen(false);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleaned = e.target.value.replace(/[^0-9]/g, "");
    let formatted = cleaned;
    if (cleaned.length > 2) formatted = cleaned.slice(0, 2) + "/" + cleaned.slice(2);
    if (cleaned.length > 4) formatted = formatted.slice(0, 5) + "/" + formatted.slice(5, 9);
    if (formatted.length > 10) formatted = formatted.slice(0, 10);
    setInputValue(formatted);

    if (formatted.length === 10) {
      const parsedDate = parse(formatted, "MM/dd/yyyy", startOfDay(new Date()));
      if (isValid(parsedDate)) {
        setSelectedDate(parsedDate);
        onChange?.(parsedDate.toISOString().split("T")[0]);
      }
    } else if (formatted === "") {
      setSelectedDate(undefined);
      onChange?.("");
    }
  };

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && <label className="text-sm font-medium text-foreground">{label}</label>}
      <div className="relative">
        <Input
          placeholder={placeholder}
          value={inputValue}
          onChange={handleInputChange}
          onFocus={() => setIsInputFocused(true)}
          onBlur={() => setIsInputFocused(false)}
          className={cn("pr-14", !inputValue && "text-muted-foreground")}
          inputMode="numeric"
          maxLength={10}
        />
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "absolute right-0 top-0 h-full w-40 rounded-l-none border-l hover:bg-transparent",
                isInputFocused || isOpen
                  ? "border-primary bg-accent/10"
                  : "border-input",
              )}
              type="button"
            >
              <CalendarIcon
                className={cn(
                  "w-5 h-5",
                  isInputFocused || isOpen ? "text-primary opacity-100" : "opacity-50",
                )}
              />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="p-0 w-auto" align="end">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={handleDateChange}
              type={type}
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

interface DatePickerFormFieldProps {
  name: string;
  label?: string;
  type?: "future" | "past";
  defaultDate?: Date;
  value?: Date | null;
  onChange?: (date: Date) => void;
  required?: boolean;
  className?: string;
  /**
   * Calendar date (date of birth): the form value is "YYYY-MM-DD" and stored values are read
   * without a time-zone shift. Without it the value is the ISO time of local midnight.
   */
  dateOnly?: boolean;
  /**
   * The language of the month names and field names (an intake locale: en, ar, fa, ps, tr,
   * ur, es, fr; DATE_ENTRY_LOCALE_BY_LANGUAGE). English when left out. The calendar button is
   * shown only in English, as its own words are English.
   */
  locale?: string;
  /** First day that can be picked or typed; earlier days are not taken. */
  minDate?: Date;
  /**
   * Which form the field is on (DATE_FORMS). The month names it starts with are that form's
   * admin setting (open-prs board PR-Q20, the public profile's `monthNames`); without it, or
   * with nothing set, CLDR's default names for the language, as before.
   */
  form?: DateForm;
  /**
   * The month names saved on the patient's record (patients.month_names, PR-Q25). The field
   * starts with them when it offers them (they are in its language, or numbers only); pass it
   * only on the patient's own forms, never on staff forms (PR-Q22).
   */
  savedMonthNames?: MonthNameSet | null;
  /**
   * Keep the switch in this browser for the field's language (the patient intake form, PR-Q25):
   * a reload or coming back starts with it, ahead of `savedMonthNames`. The intake removes it
   * once the form is sent (monthNamesMemory.ts).
   */
  rememberMonthNames?: boolean;
}

/** The form value as a Date at local midnight, or undefined. */
function fieldValueToDate(raw: unknown, dateOnly: boolean): Date | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  if (dateOnly) return dobToLocalDate(raw) ?? undefined;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  return isValid(d) ? startOfDay(d) : undefined;
}

const EMPTY_PARTS: DateParts = { day: "", month: null, year: "" };

/** A CLDR field name as a label: first letter upper-cased in its own locale. */
function asLabel(word: string, locale: string): string {
  return word.charAt(0).toLocaleUpperCase(locale) + word.slice(1);
}

/**
 * A date entered as a day box, the month chosen by name and a year box (Q19). Typed digits
 * used to be read month first (10.01.1992 became 1 October), and Arabic digits were dropped;
 * with the month named the entry reads one way only, in every language. What the form stores
 * is unchanged ("YYYY-MM-DD" with dateOnly, else the ISO time of local midnight).
 */
export function DatePickerFormField({
  name,
  label,
  type = "future",
  defaultDate,
  value,
  onChange,
  required = false,
  className,
  dateOnly = false,
  locale,
  minDate,
  form,
  savedMonthNames,
  rememberMonthNames: rememberInBrowser = false,
}: DatePickerFormFieldProps) {
  const { control, setValue, getValues } = useFormContext();
  const words = dateEntryWords(locale);
  const wordsLocale = words === dateEntryWords("en") ? "en" : (locale as string);
  const showCalendar = wordsLocale === "en";
  // The month names: the form's default (admin), until the person filling it switches (PR-Q20).
  // The stored date doesn't depend on them. A switch holds for the field's language; on the
  // intake form it is also kept in this browser, and a patient's saved choice comes from their
  // record (PR-Q25; monthNameSetStart decides which one the field shows).
  const monthNamesSetting = useOrg().monthNames;
  const setChoices = monthNameSetChoices(wordsLocale);
  const [chosen, setChosen] = useState<{ locale: string; set: MonthNameSet } | null>(null);
  const [remembered, setRemembered] = useState<{ locale: string; set: MonthNameSet | null }>(() => ({
    locale: wordsLocale,
    set: rememberInBrowser ? readRememberedMonthNames(browserStorage(), wordsLocale) : null,
  }));
  useEffect(() => {
    if (!rememberInBrowser || remembered.locale === wordsLocale) return;
    setRemembered({ locale: wordsLocale, set: readRememberedMonthNames(browserStorage(), wordsLocale) });
  }, [rememberInBrowser, wordsLocale]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthSet = monthNameSetStart(wordsLocale, form ? monthNamesSetting?.[form] : undefined, {
    chosen: chosen?.locale === wordsLocale ? chosen.set : null,
    remembered: rememberInBrowser && remembered.locale === wordsLocale ? remembered.set : null,
    saved: savedMonthNames ?? null,
  });
  const switchMonthNames = (set: MonthNameSet) => {
    setChosen({ locale: wordsLocale, set });
    if (rememberInBrowser) rememberMonthNames(browserStorage(), wordsLocale, set);
  };
  // Arabic-script choices read right to left inside their selects (number first, "…" at the end).
  const choicesDir = monthNamesDir(wordsLocale) === "rtl" ? "rtl" : undefined;
  const [parts, setParts] = useState<DateParts>(() => {
    const d = value ?? defaultDate ?? fieldValueToDate(getValues(name), dateOnly);
    return d ? datePartsFromDate(startOfDay(d)) : EMPTY_PARTS;
  });
  const [problem, setProblem] = useState<DateEntryMessageKey | null>(null);
  // "Type the full year" waits until the year box is left, so typing 1992 never flashes it.
  const [yearFocused, setYearFocused] = useState(false);
  const shown = problem === "short-year" && yearFocused ? null : problem;
  const [isOpen, setIsOpen] = useState(false);
  const toFormValue = (date: Date) =>
    dateOnly ? localDateToDateOnly(date) : date.toISOString();
  // A day before minDate is read like an impossible date: not stored, and the field says why.
  const read = (p: DateParts) => readDateParts(p, { type, today: new Date(), minDate });
  const current = read(parts);
  const selectedDate = "date" in current ? current.date : undefined;

  useEffect(() => {
    const d = value ?? defaultDate;
    if (d) {
      setParts(datePartsFromDate(startOfDay(d)));
      setProblem(null);
    }
  }, [value, defaultDate]);

  // Show values set through the form (form.reset with a saved draft or chart data).
  const fieldValue = useWatch({ control, name });
  useEffect(() => {
    if (value || defaultDate) return;
    const d = fieldValueToDate(fieldValue, dateOnly);
    if (d) {
      if (!selectedDate || !isSameDay(d, selectedDate)) {
        setParts(datePartsFromDate(d));
        setProblem(null);
      }
    } else if (selectedDate) {
      // The form was cleared (reset) while the parts showed a whole date.
      setParts(EMPTY_PARTS);
      setProblem(null);
    }
  }, [fieldValue]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Keep the parts; store the date once they name one, and nothing while they do not. */
  const commit = (next: DateParts) => {
    setParts(next);
    const r = read(next);
    if ("date" in r) {
      setProblem(null);
      setValue(name, toFormValue(r.date));
      onChange?.(r.date);
      return;
    }
    setProblem(r.problem === "incomplete" ? null : r.problem);
    // A half-typed or impossible date must not leave the earlier date in the form.
    if (getValues(name)) setValue(name, dateOnly ? "" : undefined);
  };

  const handleDateChange = (date: Date | undefined) => {
    if (date) commit(datePartsFromDate(startOfDay(date)));
    setIsOpen(false);
  };

  const partLabel = "text-xs text-muted-foreground";
  return (
    <FormField
      control={control}
      name={name}
      rules={{ required }}
      render={() => (
        <FormItem className={cn("flex flex-col", className)}>
          <FormLabel>{label}</FormLabel>
          {/* Wraps in a narrow container (Patient Info at phone width) so the month name stays readable. */}
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex w-16 shrink-0 flex-col gap-1">
              <span className={partLabel}>{asLabel(words.day, wordsLocale)}</span>
              <FormControl>
                <Input
                  data-part="day"
                  inputMode="numeric"
                  autoComplete={dateOnly ? "bday-day" : "off"}
                  maxLength={2}
                  value={parts.day}
                  aria-invalid={shown ? true : undefined}
                  onChange={(e) => commit({ ...parts, day: readDayPart(e.target.value) })}
                />
              </FormControl>
            </label>
            <label className="flex min-w-[7rem] flex-1 flex-col gap-1">
              <span className={partLabel}>{asLabel(words.month, wordsLocale)}</span>
              <select
                data-part="month"
                dir={choicesDir}
                autoComplete={dateOnly ? "bday-month" : "off"}
                value={parts.month ?? ""}
                aria-invalid={shown ? true : undefined}
                onChange={(e) =>
                  commit({ ...parts, month: e.target.value === "" ? null : Number(e.target.value) })
                }
                className="flex h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 py-1 text-sm text-foreground shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">—</option>
                {monthLabels(monthSet).map((monthLabel, index) => (
                  <option key={index} value={index}>
                    {monthLabel}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex w-20 shrink-0 flex-col gap-1">
              <span className={partLabel}>{asLabel(words.year, wordsLocale)}</span>
              <Input
                data-part="year"
                inputMode="numeric"
                autoComplete={dateOnly ? "bday-year" : "off"}
                maxLength={4}
                value={parts.year}
                aria-invalid={shown ? true : undefined}
                onFocus={() => setYearFocused(true)}
                onBlur={() => setYearFocused(false)}
                onChange={(e) => commit({ ...parts, year: readYearPart(e.target.value) })}
              />
            </label>
            {showCalendar && (
              <Popover open={isOpen} onOpenChange={setIsOpen}>
                <PopoverTrigger asChild>
                  <IconButton
                    intent="outline"
                    type="button"
                    label="Open calendar"
                    icon={<CalendarIcon className="size-5" />}
                  />
                </PopoverTrigger>
                <PopoverContent className="p-0 w-auto" align="end">
                  <Calendar
                    mode="single"
                    selected={selectedDate}
                    onSelect={handleDateChange}
                    type={type}
                    minDate={minDate}
                  />
                </PopoverContent>
              </Popover>
            )}
          </div>
          {/* The names they know: the language's other set, or numbers only (PR-Q20). */}
          <label className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{monthNamesLabel(wordsLocale)}</span>
            <select
              data-part="month-names"
              dir={choicesDir}
              value={monthSet}
              onChange={(e) => switchMonthNames(e.target.value as MonthNameSet)}
              className="h-8 rounded-md border border-input bg-transparent px-2 text-xs text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            >
              {setChoices.map((choice) => (
                <option key={choice} value={choice}>
                  {monthNameSetSample(choice, setChoices)}
                </option>
              ))}
            </select>
          </label>
          {shown === "short-year" ? (
            <p role="status" dir="auto" data-date-message={shown} className="text-sm text-muted-foreground">
              {dateEntryMessage(shown, wordsLocale, { date: minDate })}
            </p>
          ) : shown ? (
            <p role="alert" dir="auto" data-date-message={shown} className="text-sm font-medium text-red-700 dark:text-red-400">
              {dateEntryMessage(shown, wordsLocale, { date: minDate })}
            </p>
          ) : (
            <FormMessage />
          )}
        </FormItem>
      )}
    />
  );
}
