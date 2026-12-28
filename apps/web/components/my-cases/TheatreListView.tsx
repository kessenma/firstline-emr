// Docs: https://docs.firstline.care/clinicians/my-cases/
// apps/web/components/my-cases/TheatreListView.tsx
"use client";
//
// The Theatre list (docs/features/my-cases README, Screens): every room of a mission by day,
// a week, or the whole mission with a column per day and the Waiting pool. Everyone on the
// mission sees it; planners edit it in the day's draft and publish from the bar that stays in
// view. Under Pick your own without a planner, changes are live at once.

import Link from "next/link";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, FileUp, Printer, Plus, Users } from "lucide-react";
import {
  ANESTHESIA_ROLES,
  ASSIGNMENT_ROLES,
  addDays,
  dayLabel,
  todayIn,
  type CaseListItem,
  type CasePatientSummary,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";
import {
  ITINERARY_WORDS,
  NO_FILTERS,
  NO_ROOM,
  STYLE_WORDS,
  anesthesiaQueueHint,
  anesthesiaQueueTitle,
  casesWithGap,
  daysOf,
  daysToPublish,
  dayWord,
  filterCases,
  filterOptions,
  groupByDay,
  groupDay,
  isLive,
  overlayDrafts,
  plannedTimes,
  publishLabel,
  rangeFor,
  unpublishedCount,
  type CaseFilters,
  type CaseView,
} from "./caseListView";
import { CaseRow } from "./CaseRow";
import { CaseActionsMenu, type RowDialogs } from "./CaseActionsMenu";
import { AddPersonDialog, CancelCaseDialog, EditCaseDialog, PlanCaseDialog, StartCaseDialog, personName, usePeople } from "./CaseDialogs";
import { FiltersRow, MissionPicker, ViewAndDay } from "./ListControls";
import { DayListDialog, DraftBar, HandOverDialog, ImportDialog, PublishDialog } from "./PlannerTools";
import { openCasesOf } from "./draftEdits";
import { useCaseActions, type PersonChoice } from "./useCaseActions";
import { useCaseList, useCaseMissions, useCaseSettings, useDraftEditor, usePatientSummaries, useRefreshCases, useViewer } from "./useCaseData";
// Planner tools, round 2 (package W2b): mounted here, built in their own files.
import { AssistantPanel } from "./AssistantPanel";
import { CaseNotes, PlannerToolbar, RoomTeamControl, SameTeamButton, SelectSeveralBar, SuggestBanner, WaitingCheck, WaitingReason, useWaitingSelection } from "./PlannerAssistUI";
import { usePlannerAssist } from "./usePlannerAssist";

const DRAG_CASE = "application/x-firstline-case";
const DRAG_PATIENT = "application/x-firstline-patient";

export default function TheatreListView({ initialMissionId, initialDay }: { initialMissionId?: string | null; initialDay?: string | null }) {
  const viewer = useViewer();
  const m = useCaseMissions();
  useEffect(() => {
    if (initialMissionId && m.ready && m.missions.some((x) => x.id === initialMissionId) && m.missionId !== initialMissionId) m.choose(initialMissionId);
    // Only once, when the missions arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.ready]);
  const missionId = m.missionId;
  const settingsQ = useCaseSettings(missionId, m.ready);
  const s = settingsQ.data;
  const zone = s?.settings.timeZone ?? null;
  const today = todayIn(zone);
  const [view, setView] = useState<CaseView | null>(null);
  const [day, setDay] = useState<string | null>(initialDay ?? null);
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);

  // The view a mission opens on follows how its list is built (D17).
  useEffect(() => {
    if (!s) return;
    setView((v) => v ?? (s.settings.itinerary === "before_arrival" ? "mission" : "day"));
    setDay((d) => d ?? today);
  }, [s, today]);

  const shownView: CaseView = view ?? "day";
  const shownDay = day ?? today;
  const range = rangeFor(shownView, shownDay, today, m.mission);
  const listQ = useCaseList(missionId, range.from, range.to, m.ready && !!s);
  const list = listQ.data;
  const refresh = useRefreshCases();

  const isPlannerish = !!s && (viewer?.isAdmin || s.mine.isPlanner || s.mine.isAnesthesiaLead);
  const draftMode = !!s && (s.settings.style !== "pick_own" || s.hasPlanner);
  const editsDrafts = draftMode && isPlannerish;
  const draftRange = { from: addDays(today, -1), to: addDays(today, 60) };
  const editor = useDraftEditor(missionId, draftRange.from, draftRange.to, m.ready && editsDrafts);

  // Patients of the draft's new cases that neither Waiting nor the loaded cases know (not
  // cleared, or on another day): their names come from the shared patient list.
  const unknownPatients = useMemo(() => {
    const known = new Set([...(list?.waiting ?? []).map((w) => w.id), ...(list?.cases ?? []).map((c) => c.patientId)]);
    const ids: string[] = [];
    for (const d of editsDrafts ? editor.drafts : [])
      for (const c of Object.values(d.data.cases)) if (c.new && !known.has(c.new.patientId)) ids.push(c.new.patientId);
    return ids;
  }, [editsDrafts, editor.drafts, list?.waiting, list?.cases]);
  const namesQ = usePatientSummaries(unknownPatients);
  const patients = useMemo(() => {
    const map = new Map<string, CasePatientSummary>(namesQ.data ?? []);
    for (const w of list?.waiting ?? []) map.set(w.id, { id: w.id, firstName: w.firstName, lastName: w.lastName, initials: w.initials, mrn: w.mrn, status: "Pre-Op / Cleared", dob: w.dob ?? null, weightKg: w.weightKg ?? null });
    return map;
  }, [list?.waiting, namesQ.data]);

  const drafted = useMemo(
    () =>
      editsDrafts
        ? overlayDrafts(list?.cases ?? [], editor.drafts, { now: new Date().toISOString(), patients, draftName: viewer?.name, onGround: s?.settings.itinerary === "on_ground" })
        : { cases: list?.cases ?? [], changed: new Set<string>(), skipped: [] },
    [editsDrafts, list?.cases, editor.drafts, patients, viewer?.name, s?.settings.itinerary],
  );
  // Waiting leaves out patients who already have a case in the draft (the server only knows
  // live cases).
  const waiting = useMemo(() => {
    const planned = new Set(drafted.cases.filter((c) => !c.cancelledAt).map((c) => c.patientId));
    return (list?.waiting ?? []).filter((w) => !planned.has(w.id));
  }, [drafted.cases, list?.waiting]);
  const inRange = drafted.cases.filter((c) => !c.plannedOn || (c.plannedOn >= range.from && c.plannedOn <= range.to));
  const shown = filterCases(inRange, filters, viewer?.userId);
  const options = filterOptions(inRange, s?.settings.rooms ?? []);

  const actions = useCaseActions({
    missionId,
    settings: s,
    viewer,
    shown: drafted.cases,
    live: list?.cases ?? [],
    editDraft: editor.edit,
    refresh,
    fallbackDay: shownDay,
  });

  // Dialogs.
  const [editing, setEditing] = useState<CaseListItem | null>(null);
  const [cancelling, setCancelling] = useState<CaseListItem | null>(null);
  const [adding, setAdding] = useState<CaseListItem | null>(null);
  const [starting, setStarting] = useState<CaseListItem | null>(null);
  const [planFor, setPlanFor] = useState<{ patient: WaitingPatient; day: string; room?: string | null } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  const dialogs: RowDialogs = { edit: setEditing, cancel: setCancelling, addPerson: setAdding, start: setStarting };
  const peopleQ = usePeople(missionId, isPlannerish || actions.mode === "live");
  const assist = usePlannerAssist({
    missionId,
    ready: m.ready,
    settings: s,
    mission: m.mission,
    today,
    viewer,
    isPlannerish: !!isPlannerish,
    editsDrafts,
    editor,
    shown: drafted.cases,
    live: list?.cases ?? [],
    waiting,
    patients,
    people: peopleQ.data ?? [],
    actions,
    refresh,
  });
  const [assistantOpen, setAssistantOpen] = useState(false);
  const waitingSel = useWaitingSelection(waiting);
  const canArrangeDay = editsDrafts || (actions.mode === "live" && actions.can("arrange", null));

  const drafts = editor.drafts;
  const count = unpublishedCount(drafts);
  const pubDays = daysToPublish(drafts);
  const label = publishLabel(s?.settings.itinerary ?? "on_ground", pubDays, today);
  const canPublish = editsDrafts && actions.can("publish", null);
  const canChat = !!s && actions.can("chat_post", null);
  const canImport = !!s && actions.can("import", null);
  const markToConfirm = s?.settings.itinerary === "before_arrival";
  const rooms = s?.settings.rooms ?? [];
  const addRoles = viewer?.isAdmin || s?.mine.isPlanner || actions.mode === "live" ? [...ASSIGNMENT_ROLES] : [...ANESTHESIA_ROLES];

  // Drag and drop (planners, and in live mode whoever may arrange the case).
  const dragFor = (c: CaseListItem) =>
    c.status === "planned" && !c.cancelledAt && actions.can("arrange", c)
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            e.dataTransfer.setData(DRAG_CASE, c.id);
            e.dataTransfer.effectAllowed = "move";
          },
        }
      : undefined;
  const dropOn = (targetDay: string, room: string | null, index: number) => ({
    onDragOver: (e: React.DragEvent) => {
      if (e.dataTransfer.types.includes(DRAG_CASE) || e.dataTransfer.types.includes(DRAG_PATIENT)) e.preventDefault();
    },
    onDrop: (e: React.DragEvent) => {
      const caseId = e.dataTransfer.getData(DRAG_CASE);
      const patientId = e.dataTransfer.getData(DRAG_PATIENT);
      e.preventDefault();
      e.stopPropagation();
      if (caseId) void actions.place(caseId, targetDay, room === NO_ROOM ? null : room, index);
      else if (patientId) {
        const w = list?.waiting.find((x) => x.id === patientId);
        if (w) setPlanFor({ patient: w, day: targetDay, room: room === NO_ROOM ? null : room });
      }
    },
  });

  const row = (c: CaseListItem, opts: { time?: string | null; index?: number; place?: boolean; day?: string | null; room?: string; showDay?: boolean; compact?: boolean } = {}) => (
    <div key={c.id} {...(opts.day && opts.index !== undefined ? dropOn(opts.day, opts.room ?? null, opts.index) : {})}>
      <CaseRow
        c={c}
        viewerId={viewer?.userId ?? null}
        time={opts.time}
        place={opts.place && opts.index !== undefined ? opts.index + 1 : null}
        showDay={opts.showDay && c.plannedOn ? dayLabel(c.plannedOn) : null}
        drafted={drafted.changed.has(c.id)}
        markToConfirm={markToConfirm}
        compact={opts.compact}
        dragProps={dragFor(c)}
        actions={<CaseActionsMenu c={c} actions={actions} viewerId={viewer?.userId ?? null} settings={s} dialogs={dialogs} />}
      />
      {!opts.compact && <CaseNotes c={c} assist={assist} drafts={editor.drafts} />}
    </div>
  );

  // People on cases in view, for handing over.
  const onCasePeople = useMemo(() => {
    const map = new Map<string, PersonChoice & { key: string }>();
    for (const c of drafted.cases)
      for (const a of c.assignments) if (isLive(a)) map.set(a.userId ?? `name:${a.name}`, { key: a.userId ?? `name:${a.name}`, userId: a.userId, name: a.name });
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [drafted.cases]);
  const replacements = useMemo(
    () => [
      ...(peopleQ.data ?? []).map((p) => ({ key: p.id, userId: p.id, name: personName(p) })),
      ...(s?.localStaff ?? []).filter((x) => x.active).map((x) => ({ key: `local:${x.id}`, localStaffId: x.id, name: x.name })),
    ],
    [peopleQ.data, s?.localStaff],
  );

  // Room teams in the room headers, "Same team as yesterday" by the day (package W2b).
  const dayExtra = (d: string) => (assist.enabled ? <SameTeamButton assist={assist} day={d} /> : null);
  const roomExtra = (d: string, room: string) => (
    <RoomTeamControl assist={assist} day={d} room={room} people={peopleQ.data ?? []} localStaff={s?.localStaff ?? []} drafts={editor.drafts} />
  );

  const missingSurgeon = casesWithGap(inRange, "surgeon");
  const missingAnesthesia = casesWithGap(inRange, "anesthesia");
  const canPlanFromQueue = !!s && actions.can("plan_case", null);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 pt-24 pb-48 text-foreground">
      <PageHeader
        title="Theatre list"
        icon={<CalendarClock className="h-6 w-6 text-primary" aria-hidden />}
        description={
          s
            ? `${STYLE_WORDS[s.settings.style]} · ${ITINERARY_WORDS[s.settings.itinerary]}${s.settings.timeZone ? ` · ${s.settings.timeZone}` : ""}`
            : "Every room of the mission, by day."
        }
        actions={
          <>
            <MissionPicker missions={m.missions} missionId={missionId} onChange={m.choose} />
            <Link href="/my-cases" className={cn(buttonVariants({ intent: "outline", size: "sm" }))}>
              My cases
            </Link>
          </>
        }
      />

      <ViewAndDay view={shownView} onView={setView} day={shownDay} today={today} onDay={setDay} />
      <FiltersRow filters={filters} onChange={setFilters} options={options} />

      <div className="flex flex-wrap gap-2">
        <PlannerToolbar
          assist={assist}
          view={shownView}
          day={shownDay}
          today={today}
          dayCases={drafted.cases.filter((c) => c.plannedOn === shownDay)}
          canArrange={canArrangeDay}
          onOpenPanel={() => setAssistantOpen(true)}
        />
        <Button type="button" size="sm" intent="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => setPrinting(true)}>
          {`Print ${dayWord(shownDay, today).toLowerCase() === "today" ? "today" : dayLabel(shownDay)}`}
        </Button>
        {canImport && (
          <Button type="button" size="sm" intent="outline" leftIcon={<FileUp className="h-4 w-4" />} onClick={() => setImporting(true)}>
            Import from a spreadsheet
          </Button>
        )}
        {editsDrafts && actions.can("assign_other", null, { role: "surgeon" }) && (
          <Button type="button" size="sm" intent="outline" leftIcon={<Users className="h-4 w-4" />} onClick={() => setHandingOver(true)}>
            Hand over someone&apos;s cases
          </Button>
        )}
      </div>

      <SuggestBanner assist={assist} />

      {list?.reminder === "no_list_tomorrow" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {`Tomorrow (${dayLabel(addDays(today, 1))}) has no published list yet.`}
        </div>
      )}
      {(list?.warnings ?? []).map((w) => (
        <div key={`${w.kind}-${w.day}-${w.subjectId}`} className="flex items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {w.text.includes(dayLabel(w.day)) ? w.text : `${dayLabel(w.day)}: ${w.text}`}
        </div>
      ))}
      {drafted.skipped.length > 0 && (
        <p className="text-caption text-muted-foreground">{`${drafted.skipped.length} draft change${drafted.skipped.length === 1 ? "" : "s"} can't apply any more (a case started or an ask was withdrawn).`}</p>
      )}

      {(listQ.isError || settingsQ.isError) && (
        <p className="text-sm text-red-700 dark:text-red-400">{(listQ.error ?? settingsQ.error)?.message ?? "Couldn't load the list."}</p>
      )}
      {(!list || !s) && !listQ.isError && <p className="text-sm text-muted-foreground">Loading the list…</p>}

      {list && s && (
        <>
          <section aria-label="Queues" className="grid gap-3 md:grid-cols-2">
            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <h2 className="text-sm font-semibold">{`Needs a surgeon (${waiting.length + missingSurgeon.length})`}</h2>
              <p className="text-caption text-muted-foreground">Cleared patients with no case, and cases with no surgeon.</p>
              {waiting.length === 0 && missingSurgeon.length === 0 && <p className="text-caption text-muted-foreground">Nobody waiting.</p>}
              {canPlanFromQueue && assist.enabled && waiting.length > 0 && (
                <SelectSeveralBar sel={waitingSel} assist={assist} days={assist.planDays} rooms={rooms} defaultDay={shownView === "day" && shownDay >= today ? shownDay : (assist.planDays[0] ?? today)} total={waiting.length} />
              )}
              {waiting.slice(0, 30).map((w) => (
                <div
                  key={w.id}
                  draggable={canPlanFromQueue}
                  onDragStart={(e) => {
                    e.dataTransfer.setData(DRAG_PATIENT, w.id);
                    e.dataTransfer.effectAllowed = "copy";
                  }}
                  className={cn("flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1.5 text-sm", canPlanFromQueue && "cursor-grab")}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    {canPlanFromQueue && assist.enabled && <WaitingCheck sel={waitingSel} w={w} />}
                    <Link href={`/patient/${w.id}`} className="font-semibold hover:underline">
                      {w.initials}
                    </Link>
                    {w.mrn && <span className="font-mono text-caption text-muted-foreground">{`#${w.mrn}`}</span>}
                    <span className="text-caption text-muted-foreground">{w.specialties.join(", ")}</span>
                    <WaitingReason assist={assist} patientId={w.id} />
                  </span>
                  {canPlanFromQueue && (
                    <Button type="button" size="sm" intent="ghost" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setPlanFor({ patient: w, day: shownView === "mission" ? today : shownDay })}>
                      Plan a case
                    </Button>
                  )}
                </div>
              ))}
              {missingSurgeon.slice(0, 20).map((c) => row(c, { showDay: true, compact: true }))}
            </div>
            <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <h2 className="text-sm font-semibold">{`${anesthesiaQueueTitle(s.settings.anesthesiaSource)} (${missingAnesthesia.length})`}</h2>
              <p className="text-caption text-muted-foreground">{anesthesiaQueueHint(s.settings.anesthesiaSource)}</p>
              {missingAnesthesia.length === 0 && <p className="text-caption text-muted-foreground">No case is missing anesthesia.</p>}
              {missingAnesthesia.slice(0, 20).map((c) => row(c, { showDay: true, compact: true }))}
            </div>
          </section>

          {shownView === "day" && (
            <DayBlock
              day={shownDay}
              today={today}
              cases={shown.filter((c) => c.plannedOn === shownDay)}
              rooms={rooms}
              row={row}
              dropOn={dropOn}
              dayExtra={dayExtra}
              roomExtra={roomExtra}
            />
          )}
          {shownView === "week" &&
            daysOf(range.from, range.to).map((d) => (
              <DayBlock key={d} day={d} today={today} cases={shown.filter((c) => c.plannedOn === d)} rooms={rooms} row={row} dropOn={dropOn} small dayExtra={dayExtra} roomExtra={roomExtra} />
            ))}
          {shownView === "mission" && (
            <MissionBoard
              days={daysOf(range.from, range.to)}
              today={today}
              cases={shown}
              waiting={waiting}
              canPlan={canPlanFromQueue}
              row={row}
              dropOn={dropOn}
              onPlan={(w, d) => setPlanFor({ patient: w, day: d })}
            />
          )}
          {shownView !== "mission" && groupByDay(shown.filter((c) => !c.plannedOn)).map((g) => (
            <section key="unplanned" className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">No day yet</h2>
              {g.cases.map((c) => row(c))}
            </section>
          ))}
        </>
      )}

      {canPublish && (
        <DraftBar count={count} label={label} saving={editor.saving} alsoEditing={editor.alsoEditing} error={editor.error} onPublish={() => setPublishing(true)} />
      )}

      <PublishDialog
        open={publishing}
        onOpenChange={setPublishing}
        missionId={missionId}
        days={pubDays}
        count={count}
        label={label}
        canPostToChat={canChat}
        flush={editor.flush}
        onPublished={() => {
          void editor.refetch();
          refresh();
        }}
      />
      <DayListDialog open={printing} onOpenChange={setPrinting} missionId={missionId} day={shownDay} canPostToChat={canChat} />
      <ImportDialog open={importing} onOpenChange={setImporting} missionId={missionId} rooms={rooms} onImported={() => { void editor.refetch(); refresh(); }} />
      <HandOverDialog
        open={handingOver}
        onOpenChange={setHandingOver}
        people={onCasePeople}
        replacements={replacements}
        countFor={(who) => openCasesOf(drafted.cases, who, today).length}
        onSubmit={(from, to) => actions.handOver(from, to, today)}
      />
      <PlanCaseDialog
        open={!!planFor}
        onOpenChange={(o) => !o && setPlanFor(null)}
        patient={planFor ? { id: planFor.patient.id, label: `${planFor.patient.initials}${planFor.patient.mrn ? ` #${planFor.patient.mrn}` : ""}` } : null}
        defaultDay={planFor?.day ?? shownDay}
        defaultRoom={planFor?.room ?? null}
        rooms={rooms}
        offerMyRole={!!viewer?.isClinician && actions.mode === "live"}
        onSubmit={actions.planNew}
      />
      <EditCaseDialog c={editing} onOpenChange={(o) => !o && setEditing(null)} rooms={rooms} onSubmit={(f) => editing && void actions.arrange(editing, f)} />
      <CancelCaseDialog c={cancelling} onOpenChange={(o) => !o && setCancelling(null)} onSubmit={(reason, moveUp) => cancelling && void actions.cancel(cancelling, reason, moveUp)} />
      <AddPersonDialog
        c={adding}
        onOpenChange={(o) => !o && setAdding(null)}
        people={peopleQ.data ?? []}
        localStaff={s?.localStaff ?? []}
        roles={addRoles}
        onSubmit={(who, role) => adding && void actions.addPerson(adding, who, role)}
      />
      <StartCaseDialog c={starting} onOpenChange={(o) => !o && setStarting(null)} onSubmit={() => starting && void actions.start(starting)} />
      {s && <AssistantPanel open={assistantOpen} onOpenChange={setAssistantOpen} missionId={missionId} settings={s.settings} canEdit={!!viewer?.isAdmin} />}
    </div>
  );
}

type RowFn = (c: CaseListItem, opts?: { time?: string | null; index?: number; place?: boolean; day?: string | null; room?: string; showDay?: boolean; compact?: boolean }) => React.ReactNode;
type DropFn = (day: string, room: string | null, index: number) => React.HTMLAttributes<HTMLElement>;

function DayBlock({
  day,
  today,
  cases,
  rooms,
  row,
  dropOn,
  small,
  dayExtra,
  roomExtra,
}: {
  day: string;
  today: string;
  cases: CaseListItem[];
  rooms: readonly string[];
  row: RowFn;
  dropOn: DropFn;
  small?: boolean;
  dayExtra?: (day: string) => React.ReactNode;
  roomExtra?: (day: string, room: string) => React.ReactNode;
}) {
  const g = groupDay(cases, { missionRooms: rooms });
  // No mission has a day start time yet, so rows show their place and planned minutes, no clock.
  const times = plannedTimes(g.rooms, null);
  const roomNames = g.rooms.map((r) => r.room);
  // Empty mission rooms stay as drop targets.
  const empties = rooms.filter((r) => !roomNames.includes(r));
  return (
    <section aria-label={dayLabel(day)} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={cn("font-semibold", small ? "text-sm" : "text-lg")}>{`${dayWord(day, today)}${dayWord(day, today) !== dayLabel(day) ? ` · ${dayLabel(day)}` : ""}`}</h2>
        {dayExtra?.(day)}
      </div>
      {cases.length === 0 && empties.length === 0 && <p className="text-sm text-muted-foreground">No cases on this day.</p>}
      <div className={cn("grid gap-3", !small && "lg:grid-cols-2")}>
        {g.rooms.map((r) => (
          <div key={r.room} className="flex flex-col gap-2 rounded-lg border border-border p-2" {...dropOn(day, r.room, r.cases.length)}>
            <h3 className="px-1 text-sm font-semibold">{`${r.room} · ${r.cases.length}`}</h3>
            {roomExtra?.(day, r.room)}
            {r.cases.map((c, i) => row(c, { time: times.get(c.id), index: i, place: true, day, room: r.room }))}
          </div>
        ))}
        {!small &&
          empties.map((room) => (
            <div key={room} className="flex min-h-20 flex-col gap-2 rounded-lg border border-dashed border-border p-2" {...dropOn(day, room, 0)}>
              <h3 className="px-1 text-sm font-semibold text-muted-foreground">{`${room} · empty`}</h3>
              {roomExtra?.(day, room)}
            </div>
          ))}
      </div>
      {g.standby.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Standby</h3>
          {g.standby.map((c) => row(c, { compact: small }))}
        </div>
      )}
      {g.cancelled.length > 0 && (
        <details className="flex flex-col gap-2">
          <summary className="cursor-pointer text-sm font-semibold text-muted-foreground">{`Cancelled (${g.cancelled.length})`}</summary>
          <div className="mt-2 flex flex-col gap-2">{g.cancelled.map((c) => row(c, { compact: true }))}</div>
        </details>
      )}
    </section>
  );
}

function MissionBoard({
  days,
  today,
  cases,
  waiting,
  canPlan,
  row,
  dropOn,
  onPlan,
}: {
  days: string[];
  today: string;
  cases: CaseListItem[];
  waiting: WaitingPatient[];
  canPlan: boolean;
  row: RowFn;
  dropOn: DropFn;
  onPlan: (w: WaitingPatient, day: string) => void;
}) {
  // A mission under way opens on today's column, not its first day; Plan defaults to the
  // first day not yet past. The Waiting pool sits outside the scrolling strip, so the day
  // columns start right of it and never slide under it.
  const strip = useRef<HTMLDivElement | null>(null);
  const firstOpen = days.find((d) => d >= today) ?? days[0] ?? today;
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>(`[data-day="${firstOpen}"]`);
    if (strip.current && el) strip.current.scrollLeft = Math.max(0, el.offsetLeft);
  }, [firstOpen, days.length]);
  return (
    <section aria-label="Mission" className="flex gap-3">
      <div className="flex w-56 shrink-0 flex-col gap-2 rounded-lg border border-border bg-background p-2 mb-2">
        <h2 className="px-1 text-sm font-semibold">{`Waiting (${waiting.length})`}</h2>
        <p className="px-1 text-caption text-muted-foreground">Cleared patients with no case. Drag one onto a day.</p>
        {waiting.map((w) => (
          <div
            key={w.id}
            draggable={canPlan}
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_PATIENT, w.id);
              e.dataTransfer.effectAllowed = "copy";
            }}
            className={cn("flex items-center justify-between gap-1 rounded-md border border-border bg-card px-2 py-1.5 text-sm", canPlan && "cursor-grab")}
          >
            <span>
              <span className="font-semibold">{w.initials}</span>
              {w.mrn && <span className="ml-1 font-mono text-caption text-muted-foreground">{`#${w.mrn}`}</span>}
            </span>
            {canPlan && (
              <Button type="button" intent="link" size="sm" className="h-auto px-0" onClick={() => onPlan(w, firstOpen)}>
                Plan
              </Button>
            )}
          </div>
        ))}
      </div>
      <div ref={strip} className="relative flex min-w-0 flex-1 gap-3 overflow-x-auto pb-2">
        {days.map((d) => {
          const dayCases = cases.filter((c) => c.plannedOn === d);
          const g = groupDay(dayCases);
          return (
            <div key={d} data-day={d} className="flex w-72 shrink-0 flex-col gap-2 rounded-lg border border-border p-2" {...dropOn(d, null, 999)}>
              <h2 className="px-1 text-sm font-semibold">{`${dayWord(d, today)}${dayWord(d, today) !== dayLabel(d) ? ` · ${dayLabel(d)}` : ""} · ${dayCases.filter((c) => !c.cancelledAt).length}`}</h2>
              {g.rooms.map((r) => (
                <div key={r.room} className="flex flex-col gap-1.5" {...dropOn(d, r.room, r.cases.length)}>
                  <h3 className="px-1 text-caption font-semibold text-muted-foreground">{r.room}</h3>
                  {r.cases.map((c, i) => row(c, { index: i, place: true, day: d, room: r.room, compact: true }))}
                </div>
              ))}
              {g.standby.map((c) => row(c, { compact: true }))}
              {g.cancelled.length > 0 && <p className="px-1 text-caption text-muted-foreground">{`${g.cancelled.length} cancelled`}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
