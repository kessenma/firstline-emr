// apps/web/components/my-cases/ListControls.tsx
"use client";
//
// The bar above both lists: mission, view (Day, Week, Mission), the day, and the filters.

import { ChevronLeft, ChevronRight, FilterX } from "lucide-react";
import { ASSIGNMENT_ROLES, addDays } from "@firstline/shared/my-cases";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup } from "@/components/ui/toggle-group";
import {
  ROLE_WORDS,
  ROW_STATUS_WORDS,
  VIEW_WORDS,
  activeFilterCount,
  dayWord,
  type CaseFilters,
  type CaseView,
  type RowStatus,
} from "./caseListView";
import type { CaseMission } from "./useCaseData";

const ALL = "__all";

export function MissionPicker({ missions, missionId, onChange }: { missions: CaseMission[]; missionId: string | null; onChange: (id: string | null) => void }) {
  if (missions.length === 0) return null;
  return (
    <div className="w-64">
      <Select value={missionId ?? ALL} onValueChange={(v) => onChange(v === ALL ? null : v)}>
        <SelectTrigger aria-label="Mission">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {missions.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {`${m.name}${m.status === "completed" ? " (completed)" : ""}`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ViewAndDay({
  view,
  onView,
  day,
  today,
  onDay,
  views = ["day", "week", "mission"],
}: {
  view: CaseView;
  onView: (v: CaseView) => void;
  day: string;
  today: string;
  onDay: (d: string) => void;
  views?: CaseView[];
}) {
  const step = view === "week" ? 7 : 1;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup label="View" value={view} onValueChange={onView} options={views.map((v) => ({ value: v, label: VIEW_WORDS[v] }))} />
      {view !== "mission" && (
        <div className="flex items-center gap-1">
          <IconButton type="button" label="Earlier" icon={<ChevronLeft />} size="icon-sm" onClick={() => onDay(addDays(day, -step))} />
          <Button type="button" size="sm" intent={day === today ? "primary" : "outline"} onClick={() => onDay(today)}>
            Today
          </Button>
          <Button type="button" size="sm" intent={day === addDays(today, 1) ? "primary" : "outline"} onClick={() => onDay(addDays(today, 1))}>
            Tomorrow
          </Button>
          <IconButton type="button" label="Later" icon={<ChevronRight />} size="icon-sm" onClick={() => onDay(addDays(day, step))} />
          <div className="w-40">
            <Input type="date" aria-label="Day" value={day} onChange={(e) => e.target.value && onDay(e.target.value)} />
          </div>
          <span className="text-sm font-medium">{dayWord(day, today)}</span>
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
