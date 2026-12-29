// apps/web/components/my-cases/ListControls.tsx
"use client";
//
// The bar above both lists: mission, view (Month, Week, Day; Mission as a quick jump), the day,
// and the filters.

import { memo } from "react";
import { CalendarRange, ChevronLeft, ChevronRight, FilterX } from "lucide-react";
import { ASSIGNMENT_ROLES, addDays } from "@firstline/shared/my-cases";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  CALENDAR_VIEWS,
  ROLE_WORDS,
  ROW_STATUS_WORDS,
  VIEW_WORDS,
  activeFilterCount,
  addMonths,
  dayWord,
  monthWord,
  type CaseFilters,
  type CaseView,
  type RowStatus,
} from "./caseListView";
import type { CaseMission } from "./useCaseData";
import { missionFromPicker } from "./theatreUrl";

const ALL = "__all";

/** The mission button's choice for "no mission" (the organization's own cases). */
export const NO_MISSION_LABEL = "No mission";

export interface MissionPickerState {
  value: string;
  options: Array<{ value: string; label: string }>;
}

/**
 * What the mission button shows: nothing until the missions and the shown mission are known,
 * then a value that is always one of its options ("No mission" is an option when it is the
 * value). Before, the button mounted with a value it had no item for and changed it a moment
 * later, re-rendering its trigger while the page loaded. With @radix-ui/react-slot below 1.2.5
 * every trigger re-render made a new ref callback, which React 19 detaches and re-attaches,
 * setting the Select's state each time: "Maximum update depth exceeded". The root fix is the
 * Slot override in the root package.json; this keeps the button out of that churn too.
 */
export function missionPickerState(missions: readonly CaseMission[], missionId: string | null, ready: boolean): MissionPickerState | null {
  if (!ready || missions.length === 0) return null;
  const options = missions.map((m) => ({ value: m.id, label: `${m.name}${m.status === "completed" ? " (completed)" : ""}` }));
  if (missionId && missions.some((m) => m.id === missionId)) return { value: missionId, options };
  return { value: ALL, options: [{ value: ALL, label: NO_MISSION_LABEL }, ...options] };
}

/** Memoised: the Theatre list re-renders on every query that lands. Pass a stable `onChange`. */
export const MissionPicker = memo(function MissionPicker({
  missions,
  missionId,
  ready,
  onChange,
}: {
  missions: CaseMission[];
  missionId: string | null;
  ready: boolean;
  onChange: (id: string | null) => void;
}) {
  const state = missionPickerState(missions, missionId, ready);
  if (!state) return <div className="h-10 w-64" aria-hidden />;
  return (
    <div className="w-64">
      <Select
        value={state.value}
        onValueChange={(v) => {
          // Only one of the options: never "" from the hidden native select.
          const id = missionFromPicker(v, missions, ALL);
          if (id !== undefined && id !== missionId) onChange(id);
        }}
      >
        <SelectTrigger aria-label="Mission">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {state.options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
});

export function ViewAndDay({
  view,
  onView,
  day,
  today,
  onDay,
  views = CALENDAR_VIEWS,
  onMission,
  missionLabel,
}: {
  view: CaseView;
  onView: (v: CaseView) => void;
  day: string;
  today: string;
  onDay: (d: string) => void;
  views?: CaseView[];
  /** Mission as a quick jump: the range becomes the mission's dates. */
  onMission?: (() => void) | null;
  missionLabel?: string;
}) {
  const go = (n: number) => onDay(view === "month" ? addMonths(day, n) : addDays(day, n * (view === "week" ? 7 : 1)));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup label="View" value={view === "mission" ? null : view} onValueChange={onView} options={views.map((v) => ({ value: v, label: VIEW_WORDS[v] }))} />
      {onMission && (
        <Button type="button" size="sm" intent={view === "mission" ? "primary" : "outline"} leftIcon={<CalendarRange className="h-4 w-4" />} onClick={onMission}>
          {missionLabel ?? "Whole mission"}
        </Button>
      )}
      {view !== "mission" && (
        // The day bar wraps on a phone-width screen: the arrows and Today / Tomorrow stay together,
        // the date field and its word go to the next line instead of widening the page.
        <div data-day-bar className="flex min-w-0 max-w-full flex-wrap items-center gap-x-1 gap-y-2">
          <div className="flex items-center gap-1">
            <IconButton type="button" label="Earlier" icon={<ChevronLeft />} size="icon-sm" onClick={() => go(-1)} />
            <Button type="button" size="sm" intent={day === today ? "primary" : "outline"} onClick={() => onDay(today)}>
              Today
            </Button>
            {view !== "month" && (
              <Button type="button" size="sm" intent={day === addDays(today, 1) ? "primary" : "outline"} onClick={() => onDay(addDays(today, 1))}>
                Tomorrow
              </Button>
            )}
            <IconButton type="button" label="Later" icon={<ChevronRight />} size="icon-sm" onClick={() => go(1)} />
          </div>
          <div className="flex items-center gap-2">
            <div className="w-40">
              <Input type="date" aria-label="Day" value={day} onChange={(e) => e.target.value && onDay(e.target.value)} />
            </div>
            <span className="text-sm font-medium">{view === "month" ? monthWord(day) : dayWord(day, today)}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterSelect<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: Array<{ value: T; label: string }>; onChange: (v: T | null) => void }) {
  if (options.length === 0) return null;
  return (
    <div className="w-44">
      <Select value={value ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : (v as T))}>
        <SelectTrigger aria-label={label} className="h-8 text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{`${label}: all`}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function FiltersRow({
  filters,
  onChange,
  options,
  showRole = true,
}: {
  filters: CaseFilters;
  onChange: (f: CaseFilters) => void;
  options: { rooms: string[]; specialties: string[]; surgeons: Array<{ value: string; label: string }> };
  showRole?: boolean;
}) {
  const statuses = Object.keys(ROW_STATUS_WORDS) as RowStatus[];
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <FilterSelect label="Room" value={filters.room} options={options.rooms.map((r) => ({ value: r, label: r }))} onChange={(room) => onChange({ ...filters, room })} />
      {showRole && (
        <FilterSelect label="My role" value={filters.role} options={ASSIGNMENT_ROLES.map((r) => ({ value: r, label: ROLE_WORDS[r] }))} onChange={(role) => onChange({ ...filters, role })} />
      )}
      <FilterSelect label="Status" value={filters.status} options={statuses.map((s) => ({ value: s, label: ROW_STATUS_WORDS[s] }))} onChange={(status) => onChange({ ...filters, status })} />
      <FilterSelect label="Specialty" value={filters.specialty} options={options.specialties.map((s) => ({ value: s, label: s }))} onChange={(specialty) => onChange({ ...filters, specialty })} />
      <FilterSelect label="Surgeon" value={filters.surgeon} options={options.surgeons} onChange={(surgeon) => onChange({ ...filters, surgeon })} />
      {activeFilterCount(filters) > 0 && (
        <Button type="button" size="sm" intent="ghost" leftIcon={<FilterX className="h-4 w-4" />} onClick={() => onChange({ room: null, role: null, status: null, specialty: null, surgeon: null })}>
          Clear filters
        </Button>
      )}
    </div>
  );
}
