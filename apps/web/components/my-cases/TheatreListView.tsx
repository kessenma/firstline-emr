// Docs: https://docs.firstline.care/clinicians/my-cases/
// apps/web/components/my-cases/TheatreListView.tsx
"use client";
//
// The Theatre list (docs/features/my-cases README, Screens; next.md §1-2): every room of a
// mission by Month, Week or Day, and the whole mission as a quick jump, with the Waiting pool.
// Everyone on the mission sees it; planners edit it in the day's draft and publish from the
// bar that stays in view. Under Pick your own without a planner, changes are live at once.
// The views live in MonthGrid, WeekBoard and DayBoard; this file wires data and actions.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type React from "react";
import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, FileUp, Printer, Users } from "lucide-react";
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
  casesWithGap,
  daysOf,
  daysToPublish,
  dayWord,
  filterCases,
  filterOptions,
  groupByDay,
  isLive,
  monthWord,
  overlayDrafts,
  publishLabel,
  rangeFor,
  unpublishedCount,
  type CaseFilters,
  type CaseView,
} from "./caseListView";
import { CaseRow } from "./CaseRow";
import { CaseActionsMenu, type RowDialogs } from "./CaseActionsMenu";
import { AddPersonDialog, CancelCaseDialog, EditCaseDialog, PlanCaseDialog, StartCaseDialog, personName, usePeople } from "./CaseDialogs";
import { DayBoard, timingFrom, type CardKit } from "./DayBoard";
import { DayQueues } from "./DayQueues";
import { PeopleRail } from "./Faces";
import { DrugSheetLink } from "@/components/anesthesia-drugs/DrugSheetLink";
import { AnesthesiaSettingsLink } from "@/components/anesthesia-settings/AnesthesiaSettingsLink";
import { useRequestsQueue } from "@/components/anesthesia-list/RequestsQueue";
import { FiltersRow, MissionPicker, ViewAndDay } from "./ListControls";
import { MonthGrid } from "./MonthGrid";
import { DayListDialog, DraftBar, HandOverDialog, ImportDialog, PublishDialog } from "./PlannerTools";
import { StepsInfoSheet } from "./StepsInfoSheet";
import { DRAG_PATIENT } from "./WaitingList";
import { WeekBoard, type BoardSlots } from "./WeekBoard";
import { openCasesOf } from "./draftEdits";
import { readTheatreUrl, shownMission, theatreHref, type TheatreUrl } from "./theatreUrl";
import { teamFillOf } from "./teamEdits";
import { movedInto, withMovedIn } from "./movedIn";
import { useCaseActions, type PersonChoice } from "./useCaseActions";
import { useCaseList, useCaseMissions, useCaseSettings, useDraftEditor, usePatientSummaries, useRefreshCases, useViewer } from "./useCaseData";
import { usePeopleRail } from "./usePeopleRail";
// The anesthesia record's line under a running case (its own folder; mounted through CaseRow's `facts`).
import { CaseFactsList, CaseFactsNote, caseFactsLine } from "@/components/anesthesia-list/CaseFactsLine";
import { useCaseFacts } from "@/components/anesthesia-list/useCaseFacts";
// Planner tools, round 2 (package W2b): built in their own files, mounted through the boards' slots.
import { AssistantPanel } from "./AssistantPanel";
import { CaseNotes, CaseWhy, DayTools, PlannerToolbar, RoomTeamControl, SelectAllLink, SelectSeveralBar, SuggestBanner, WaitingCheck, WaitingReason, useWaitingSelection } from "./PlannerAssistUI";
import { usePlannerAssist } from "./usePlannerAssist";
import { t, plural } from "@firstline/shared/i18n";

const DRAG_CASE = "application/x-firstline-case";
// One empty value each while the lists load, so memos and hooks fed from them don't see a
// "new" array on every render.
const NO_CASES: CaseListItem[] = [];
const NOBODY_WAITING: WaitingPatient[] = [];
const NO_ROOMS: string[] = [];

export default function TheatreListView() {
  const viewer = useViewer();
  const m = useCaseMissions();
  // Mission, day and view come from the address on every change (links, back and forward);
  // picks write the address (theatreUrl.ts). No effect copies one into the other.
  const url = readTheatreUrl(useSearchParams());
  const missionId = m.ready ? shownMission(url, m.missions, m.missionId) : null;
  const mission = m.missions.find((x) => x.id === missionId) ?? null;
  const settingsQ = useCaseSettings(missionId, m.ready);
  const s = settingsQ.data;
  // The anesthesia record's queue of requests for this mission: nothing when it has nothing to draw.
  const requestsQueue = useRequestsQueue(missionId, m.ready && !!s);
  const zone = s?.settings.timeZone ?? null;
  const today = todayIn(zone);
  const [filters, setFilters] = useState<CaseFilters>(NO_FILTERS);
  const goTo = (next: Partial<TheatreUrl>, mode: "push" | "replace" = "replace") => {
    const href = theatreHref({ ...url, ...next });
    if (mode === "push") window.history.pushState(null, "", href);
    else window.history.replaceState(null, "", href);
  };
  const setView = (view: CaseView) => goTo({ view });
  const setDay = (day: string) => goTo({ day });
  // Stable for the memoised mission button; reads the address when called, not when made.
  const choose = m.choose;
  const pickMission = useCallback(
    (id: string | null) => {
      choose(id);
      const now = readTheatreUrl(new URLSearchParams(window.location.search));
      window.history.pushState(null, "", theatreHref({ ...now, mission: id ?? "org" }));
    },
    [choose],
  );

  // The view a mission opens on follows how its list is built (D17).
  const shownView: CaseView = url.view ?? (s?.settings.itinerary === "before_arrival" ? "mission" : "day");
  const shownDay = url.day ?? today;
  const range = rangeFor(shownView, shownDay, today, mission);

  const isPlannerish = !!s && (viewer?.isAdmin || s.mine.isPlanner || s.mine.isAnesthesiaLead);
  const draftMode = !!s && (s.settings.style !== "pick_own" || s.hasPlanner);
  const editsDrafts = draftMode && isPlannerish;
  const draftRange = { from: addDays(today, -1), to: addDays(today, 60) };
  const editor = useDraftEditor(missionId, draftRange.from, draftRange.to, m.ready && editsDrafts);
  const listQ = useCaseList(missionId, range.from, range.to, m.ready && !!s);
  const anesthesiaFacts = useCaseFacts({ missionId, from: range.from, to: range.to, missionZone: s?.settings.timeZone }, m.ready && !!s);
  const refresh = useRefreshCases();
  // Live cases a draft moved here from a day outside the range (Move what didn't happen).
  const moved = useMemo(() => movedInto(editsDrafts ? editor.drafts : [], { from: range.from, to: range.to }), [editsDrafts, editor.drafts, range.from, range.to]);
  const movedQ = useCaseList(missionId, moved.from, moved.to, m.ready && !!s && !!moved.from);
  const list = useMemo(
    () => (listQ.data && moved.ids.size > 0 ? { ...listQ.data, cases: withMovedIn(listQ.data.cases, movedQ.data?.cases, moved.ids) } : listQ.data),
    [listQ.data, movedQ.data, moved.ids],
  );

  // Patients of the draft's new cases that neither Waiting nor the loaded cases know (not
  // cleared, or on another day): their names come from the shared patient list.
  const unknownPatients = useMemo(() => {
    const known = new Set([...(list?.waiting ?? NOBODY_WAITING).map((w) => w.id), ...(list?.cases ?? NO_CASES).map((c) => c.patientId)]);
    const ids: string[] = [];
    for (const d of editsDrafts ? editor.drafts : [])
      for (const c of Object.values(d.data.cases)) if (c.new && !known.has(c.new.patientId)) ids.push(c.new.patientId);
    return ids;
  }, [editsDrafts, editor.drafts, list?.waiting, list?.cases]);
  const namesQ = usePatientSummaries(unknownPatients);
  const patients = useMemo(() => {
    const map = new Map<string, CasePatientSummary>(namesQ.data ?? []);
    for (const w of list?.waiting ?? NOBODY_WAITING) map.set(w.id, { id: w.id, firstName: w.firstName, lastName: w.lastName, initials: w.initials, mrn: w.mrn, status: "Pre-Op / Cleared", dob: w.dob ?? null, weightKg: w.weightKg ?? null });
    return map;
  }, [list?.waiting, namesQ.data]);

  const drafted = useMemo(
    () =>
      editsDrafts
        ? overlayDrafts(list?.cases ?? NO_CASES, editor.drafts, { now: new Date().toISOString(), patients, draftName: viewer?.name, onGround: s?.settings.itinerary === "on_ground" })
        : { cases: list?.cases ?? NO_CASES, changed: new Set<string>(), skipped: [] },
    [editsDrafts, list?.cases, editor.drafts, patients, viewer?.name, s?.settings.itinerary],
  );
  // Waiting leaves out patients who already have a case in the draft (the server only knows
  // live cases).
  const waiting = useMemo(() => {
    const planned = new Set(drafted.cases.filter((c) => !c.cancelledAt).map((c) => c.patientId));
    return (list?.waiting ?? NOBODY_WAITING).filter((w) => !planned.has(w.id));
  }, [drafted.cases, list?.waiting]);
  const inRange = drafted.cases.filter((c) => !c.plannedOn || (c.plannedOn >= range.from && c.plannedOn <= range.to));
  const shown = filterCases(inRange, filters, viewer?.userId);
  const options = filterOptions(inRange, s?.settings.rooms ?? NO_ROOMS);

  const actions = useCaseActions({
    missionId,
    settings: s,
    viewer,
    shown: drafted.cases,
    live: list?.cases ?? NO_CASES,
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
    mission,
    today,
    viewer,
    isPlannerish: !!isPlannerish,
    editsDrafts,
    editor,
    shown: drafted.cases,
    live: list?.cases ?? NO_CASES,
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
  const rooms = s?.settings.rooms ?? NO_ROOMS;
  const addRoles = viewer?.isAdmin || s?.mine.isPlanner || actions.mode === "live" ? [...ASSIGNMENT_ROLES] : [...ANESTHESIA_ROLES];
  // The people rail and dropping a face onto a case (planners; live missions too).
  const people = usePeopleRail({
    enabled: !!isPlannerish,
    missionId,
    cases: inRange,
    people: peopleQ.data,
    localStaff: s?.localStaff,
    canPut: !!s && (editsDrafts || actions.mode === "live") && actions.can("assign_other", null, { role: "surgeon" }),
    inDraft: editsDrafts,
    addPerson: actions.addPerson,
  });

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
    <div key={c.id} className="flex flex-col" {...(opts.day && opts.index !== undefined ? dropOn(opts.day, opts.room ?? null, opts.index) : {})}>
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
        dropProps={people.personDrop(c)}
        actions={<CaseActionsMenu c={c} actions={actions} viewerId={viewer?.userId ?? null} settings={s} dialogs={dialogs} />}
        facts={caseFactsLine(anesthesiaFacts, c.id)}
      />
      {opts.compact ? <CaseWhy c={c} assist={assist} drafts={editor.drafts} line /> : <CaseNotes c={c} assist={assist} drafts={editor.drafts} />}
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

  // A role the room's team fills (draft or published) is not a gap (package W2c).
  const teamFills = (c: CaseListItem, role: "surgeon" | "anesthesia") => teamFillOf(c, assist.byDay).some((a) => a.teamRole === role);
  const surgeonGaps = casesWithGap(inRange, "surgeon");
  const anesthesiaGaps = casesWithGap(inRange, "anesthesia");
  const missingSurgeon = surgeonGaps.filter((c) => !teamFills(c, "surgeon"));
  const missingAnesthesia = anesthesiaGaps.filter((c) => !teamFills(c, "anesthesia"));
  const teamFilled = surgeonGaps.length - missingSurgeon.length + anesthesiaGaps.length - missingAnesthesia.length;
  const canPlanFromQueue = !!s && actions.can("plan_case", null);
  const { rail, canPut: canPutPeople } = people;
  const rangeWord = shownView === "day" ? `on ${dayLabel(shownDay)}` : shownView === "month" ? `in ${monthWord(shownDay)}` : shownView === "week" ? "this week" : "on this mission";
  // Month: days whose draft holds changes not yet published.
  const draftDays = useMemo(() => {
    const set = new Set(daysToPublish(drafts));
    for (const c of drafted.cases) if (drafted.changed.has(c.id) && c.plannedOn) set.add(c.plannedOn);
    return set;
  }, [drafts, drafted]);
  // What a Day view block needs (the same pieces a row gets).
  const cardKit: CardKit = {
    viewerId: viewer?.userId ?? null,
    drafted: drafted.changed,
    markToConfirm,
    dragFor,
    personDrop: people.personDrop,
    actionsFor: (c) => <CaseActionsMenu c={c} actions={actions} viewerId={viewer?.userId ?? null} settings={s} dialogs={dialogs} />,
    canArrange: (c) => c.status === "planned" && !c.cancelledAt && actions.can("arrange", c),
    caseExtra: (c) => <CaseWhy c={c} assist={assist} drafts={editor.drafts} />,
  };
  // Planner tools on the boards (package W2b): the room's team, Same team as yesterday and
  // Move what didn't happen by each day, select several and why a patient waits in Waiting.
  const picking = canPlanFromQueue && assist.enabled;
  const slots: BoardSlots = {
    roomExtra: (d, room) => <RoomTeamControl assist={assist} day={d} room={room} people={peopleQ.data ?? []} localStaff={s?.localStaff ?? []} drafts={editor.drafts} />,
    dayExtra: (d, dayCases) => <DayTools assist={assist} day={d} today={today} dayCases={dayCases} canArrange={canArrangeDay} />,
    headerExtra: picking ? <SelectAllLink sel={waitingSel} total={waiting.length} /> : undefined,
    itemLead: picking ? (w) => <WaitingCheck sel={waitingSel} w={w} /> : undefined,
    itemExtra: (w) => <WaitingReason assist={assist} patientId={w.id} />,
  };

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
            <MissionPicker missions={m.missions} missionId={missionId} ready={m.ready} onChange={pickMission} />
            <AnesthesiaSettingsLink missionId={missionId} show={!!s} />
            <DrugSheetLink missionId={missionId} show={!!s} />
            <Link href="/my-cases" className={cn(buttonVariants({ intent: "outline", size: "sm" }))}>
              My cases
            </Link>
            <StepsInfoSheet />
          </>
        }
      />
      <CaseFactsNote facts={anesthesiaFacts} shown={shownView === "month" ? [] : shown} />
      {shownView === "day" && <CaseFactsList facts={anesthesiaFacts} shown={shown} />}

      <ViewAndDay view={shownView} onView={setView} day={shownDay} today={today} onDay={setDay} onMission={mission ? () => setView("mission") : null} />
      <FiltersRow filters={filters} onChange={setFilters} options={options} />

      <div className="flex flex-wrap gap-2">
        <PlannerToolbar
          assist={assist}
          view={shownView}
          day={shownDay}
          dayCases={drafted.cases.filter((c) => c.plannedOn === shownDay)}
          canArrange={canArrangeDay}
          onOpenPanel={() => setAssistantOpen(true)}
        />
        <Button type="button" size="sm" intent="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => setPrinting(true)}>
          {dayWord(shownDay, today).toLowerCase() === "today" ? t("Print today") : t("Print {day}", { day: dayLabel(shownDay) })}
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
      {picking && <SelectSeveralBar sel={waitingSel} assist={assist} days={assist.planDays} rooms={rooms} defaultDay={shownView === "day" && shownDay >= today ? shownDay : (assist.planDays[0] ?? today)} />}

      {list?.reminder === "no_list_tomorrow" && (
        <div role="status" className="flex items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {t("Tomorrow ({day}) has no published list yet.", { day: dayLabel(addDays(today, 1)) })}
        </div>
      )}
      {(list?.warnings ?? []).map((w) => (
        <div key={`${w.kind}-${w.day}-${w.subjectId}`} className="flex items-center gap-2 rounded-lg border border-amber-600/40 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {w.text.includes(dayLabel(w.day)) ? w.text : `${dayLabel(w.day)}: ${w.text}`}
        </div>
      ))}
      {drafted.skipped.length > 0 && (
        <p className="text-caption text-muted-foreground">{plural(drafted.skipped.length, { one: "# draft change can't apply any more (a case started or an ask was withdrawn).", other: "# draft changes can't apply any more (a case started or an ask was withdrawn)." })}</p>
      )}

      {(listQ.isError || settingsQ.isError) && (
        <p className="text-sm text-red-700 dark:text-red-400">{(listQ.error ?? settingsQ.error)?.message ?? "Couldn't load the list."}</p>
      )}
      {(!list || !s) && !listQ.isError && <p className="text-sm text-muted-foreground">Loading the list…</p>}

      {list && s && (
        <>
          {/* Planner tools mount through these slots (package W2b). */}
          {rail.length > 0 && shownView !== "month" && <PeopleRail people={rail} canDrag={canPutPeople} rangeWord={rangeWord} />}
          {shownView !== "month" && (
            <DayQueues
              waiting={waiting}
              showWaiting={shownView === "day"}
              missingSurgeon={missingSurgeon}
              missingAnesthesia={missingAnesthesia}
              teamFilled={teamFilled}
              anesthesiaSource={s.settings.anesthesiaSource}
              canPlan={canPlanFromQueue}
              onPlan={(w) => setPlanFor({ patient: w, day: shownDay })}
              slots={slots}
              underAnesthesia={requestsQueue}
            />
          )}
          {shownView === "month" && (
            <MonthGrid
              day={shownDay}
              today={today}
              cases={shown}
              mission={mission}
              draftDays={editsDrafts ? draftDays : undefined}
              onPick={(d) => {
                goTo({ day: d, view: "day" });
              }}
            />
          )}
          {shownView === "day" && (
            <DayBoard
              day={shownDay}
              today={today}
              cases={shown.filter((c) => c.plannedOn === shownDay)}
              rooms={rooms}
              row={row}
              dropOn={dropOn}
              kit={cardKit}
              timing={timingFrom(s.settings)}
              onPlace={(id, d, room, index) => void actions.place(id, d, room, index)}
              onMinutes={(c, plannedMinutes) => void actions.arrange(c, { plannedMinutes })}
              slots={slots}
            />
          )}
          {(shownView === "week" || shownView === "mission") && (
            <WeekBoard
              days={daysOf(range.from, range.to)}
              today={today}
              cases={shown}
              waiting={waiting}
              rooms={rooms}
              canPlan={canPlanFromQueue}
              row={row}
              dropOn={dropOn}
              onPlan={(w, d) => setPlanFor({ patient: w, day: d })}
              slots={slots}
            />
          )}
          {shownView === "day" && groupByDay(shown.filter((c) => !c.plannedOn)).map((g) => (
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
