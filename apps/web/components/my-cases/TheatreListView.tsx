// Docs: https://docs.firstline.care/clinicians/my-cases/
// apps/web/components/my-cases/TheatreListView.tsx
"use client";
//
// The Theatre list (docs/features/my-cases README, Screens; next.md for Month, faces and
// Suggest a plan): every room of a mission by Month, Week or Day, and the whole mission as a
// quick jump, with the Waiting pool beside the days. Everyone on the mission sees it; planners
// edit it in the day's draft and publish from the bar that stays in view. Under Pick your own
// without a planner, changes are live at once.

import Link from "next/link";
import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CalendarClock, FileUp, ListOrdered, Printer, Plus, Sparkles, Users } from "lucide-react";
import {
  ANESTHESIA_ROLES,
  ASSIGNMENT_ROLES,
  addDays,
  dayLabel,
  orderRoomDay,
  suggestPlan,
  todayIn,
  type CaseListItem,
  type CasePatientSummary,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/hooks/useToast";
import { cn } from "@/lib/utils";
import {
  ITINERARY_WORDS,
  NO_FILTERS,
  NO_ROOM,
  ROLE_WORDS,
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
  monthWord,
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
import { DRAG_PERSON, FaceRow, PeopleRail, peopleOn, personKeyOf, roleForDrop, type RailPerson } from "./Faces";
import { FiltersRow, MissionPicker, ViewAndDay } from "./ListControls";
import { MonthGrid } from "./MonthGrid";
import { DayListDialog, DraftBar, HandOverDialog, ImportDialog, PublishDialog } from "./PlannerTools";
import { addNewCase, addPerson as draftAddPerson, openCasesOf, revertCase, stampOf } from "./draftEdits";
import { EMPTY_NOTES, readNotes, suggestInputFrom, suggestedLine, writeNotes, type SuggestNotes } from "./suggestInput";
import { useCaseActions, type PersonChoice } from "./useCaseActions";
import { useCaseList, useCaseMissions, useCaseSettings, useDraftEditor, usePatientSummaries, useRefreshCases, useViewer } from "./useCaseData";

const DRAG_CASE = "application/x-firstline-case";
const DRAG_PATIENT = "application/x-firstline-patient";

export default function TheatreListView({ initialMissionId, initialDay }: { initialMissionId?: string | null; initialDay?: string | null }) {
  const viewer = useViewer();
  const { setToast } = useToast();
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

  // The whole mission, for Suggest a plan (it packs every day, whatever the view shows).
  const missionRange = rangeFor("mission", today, today, m.mission);
  const missionListQ = useCaseList(missionId, missionRange.from, missionRange.to, m.ready && !!s && editsDrafts);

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
    for (const w of [...(missionListQ.data?.waiting ?? []), ...(list?.waiting ?? [])])
      map.set(w.id, { id: w.id, firstName: w.firstName, lastName: w.lastName, initials: w.initials, mrn: w.mrn, status: "Pre-Op / Cleared", dob: w.dob ?? null, weightKg: w.weightKg ?? null });
    return map;
  }, [list?.waiting, missionListQ.data?.waiting, namesQ.data]);

  const peopleQ = usePeople(missionId, !!s && (isPlannerish || planningLive(s)));
  // Photos for people a draft puts on (the server only knows published rows).
  const imageOf = useMemo(() => new Map((peopleQ.data ?? []).map((p) => [p.id, p.image ?? null])), [peopleQ.data]);
  const withFaces = (cases: CaseListItem[]): CaseListItem[] =>
    cases.map((c) =>
      c.assignments.some((a) => a.userId && a.image === undefined)
        ? { ...c, assignments: c.assignments.map((a) => (a.userId && a.image === undefined ? { ...a, image: imageOf.get(a.userId) ?? null } : a)) }
        : c,
    );

  const overlay = (items: readonly CaseListItem[]) =>
    editsDrafts
      ? overlayDrafts(items, editor.drafts, { now: new Date().toISOString(), patients, draftName: viewer?.name, onGround: s?.settings.itinerary === "on_ground" })
      : { cases: [...items], changed: new Set<string>(), skipped: [] };
  const drafted = useMemo(() => {
    const o = overlay(list?.cases ?? []);
    return { ...o, cases: withFaces(o.cases) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editsDrafts, list?.cases, editor.drafts, patients, viewer?.name, s?.settings.itinerary, imageOf]);
  const missionDrafted = useMemo(
    () => overlay(missionListQ.data?.cases ?? []).cases,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editsDrafts, missionListQ.data?.cases, editor.drafts, patients, viewer?.name, s?.settings.itinerary],
  );
  // Waiting leaves out patients who already have a case in the draft (the server only knows
  // live cases).
  const waiting = useMemo(() => {
    const planned = new Set([...drafted.cases, ...missionDrafted].filter((c) => !c.cancelledAt).map((c) => c.patientId));
    return (list?.waiting ?? []).filter((w) => !planned.has(w.id));
  }, [drafted.cases, missionDrafted, list?.waiting]);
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

  // Why Suggest a plan or Order this day put a case where it is (this browser only).
  const [notes, setNotes] = useState<SuggestNotes>(EMPTY_NOTES);
  useEffect(() => setNotes(readNotes(missionId)), [missionId]);
  const saveNotes = (n: SuggestNotes) => {
    setNotes(n);
    writeNotes(missionId, n);
  };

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
  const canPutPeople = !!s && (editsDrafts || actions.mode === "live") && actions.can("assign_other", null, { role: "surgeon" });
  const missionStart = m.mission?.startDate ? m.mission.startDate.slice(0, 10) : null;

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
      if (!caseId && !patientId) return;
      e.preventDefault();
      e.stopPropagation();
      if (caseId) void actions.place(caseId, targetDay, room === NO_ROOM ? null : room, index);
      else if (patientId) {
        const w = list?.waiting.find((x) => x.id === patientId);
        if (w) setPlanFor({ patient: w, day: targetDay, room: room === NO_ROOM ? null : room });
      }
    },
  });
  // A face from the people rail dropped on a case puts that person on it (draft or live, as the
  // rule says), in the role their face carries.
  const personDrop = (c: CaseListItem) =>
    canPutPeople && c.status === "planned" && !c.cancelledAt
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (e.dataTransfer.types.includes(DRAG_PERSON)) e.preventDefault();
          },
          onDrop: (e: React.DragEvent) => {
            const raw = e.dataTransfer.getData(DRAG_PERSON);
            if (!raw) return;
            e.preventDefault();
            e.stopPropagation();
            try {
              const who = JSON.parse(raw) as PersonChoice & { role: string };
              const role = roleForDrop(who, c);
              if (c.assignments.some((a) => isLive(a) && personKeyOf({ userId: who.userId ?? null, name: who.name, localStaffId: who.localStaffId ?? null }) === personKeyOf(a))) {
                setToast({ title: `${who.name} is already on this case` });
                return;
              }
              void actions.addPerson(c, { userId: who.userId ?? null, localStaffId: who.localStaffId ?? null, name: who.name }, role);
              setToast({ title: `${who.name} put on as ${ROLE_WORDS[role].toLowerCase()}`, description: editsDrafts ? "In the draft until you publish." : undefined });
            } catch {
              // Not a face from this page.
            }
          },
        }
      : undefined;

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
        dropProps={personDrop(c)}
        reasons={drafted.changed.has(c.id) && !opts.showDay ? notes.cases[c.id] : null}
        actions={<CaseActionsMenu c={c} actions={actions} viewerId={viewer?.userId ?? null} settings={s} dialogs={dialogs} />}
      />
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

  // The mission's clinicians: its members, or every approved clinician when nobody is a member.
  const missionClinicians = useMemo(() => {
    const clinicians = (peopleQ.data ?? []).filter((p) => isClinician(p.accountType));
    const members = clinicians.filter((p) => missionId && (p.missions ?? []).includes(missionId));
    return members.length ? members : clinicians;
  }, [peopleQ.data, missionId]);

  // The people rail: the mission's clinicians (everyone approved when nobody is a member) and
  // its local staff, with their case count in the range shown.
  const rail = useMemo((): RailPerson[] => {
    if (!isPlannerish) return [];
    const counts = new Map<string, { n: number; roles: Map<string, number> }>();
    for (const c of inRange)
      for (const a of c.assignments)
        if (isLive(a) && !c.cancelledAt) {
          const k = personKeyOf(a);
          const cur = counts.get(k) ?? { n: 0, roles: new Map() };
          cur.n += 1;
          cur.roles.set(ROLE_WORDS[a.role], (cur.roles.get(ROLE_WORDS[a.role]) ?? 0) + 1);
          counts.set(k, cur);
        }
    const roleOf = (k: string, fallback: string) => {
      const r = counts.get(k)?.roles;
      return r && r.size ? [...r.entries()].sort((a, b) => b[1] - a[1])[0]![0] : fallback;
    };
    const staff = missionClinicians.map((p) => {
      const anesthesia = (p.doctorSpecialty ?? []).some((x) => /anesth/i.test(x));
      return { key: p.id, userId: p.id, name: personName(p), image: p.image ?? null, role: roleOf(p.id, anesthesia ? "Anesthesia" : "Surgeon"), count: counts.get(p.id)?.n ?? 0 };
    });
    const local = (s?.localStaff ?? [])
      .filter((x) => x.active)
      .map((x) => ({ key: `local:${x.id}`, localStaffId: x.id, name: x.name, image: null, role: roleOf(`local:${x.id}`, x.role?.trim() || "Local staff"), count: counts.get(`local:${x.id}`)?.n ?? 0 }));
    return [...staff, ...local].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [isPlannerish, inRange, missionClinicians, s?.localStaff]);

  const missingSurgeon = casesWithGap(inRange, "surgeon");
  const missingAnesthesia = casesWithGap(inRange, "anesthesia");
  const canPlanFromQueue = !!s && actions.can("plan_case", null);

  // ── Suggest a plan, Order this day ──────────────────────────────────────────────────────────
  const canSuggest = editsDrafts && canPlanFromQueue;
  const runSuggest = () => {
    if (!viewer) return;
    const pool = (missionListQ.data?.waiting ?? list?.waiting ?? []).filter((w) => !missionDrafted.some((c) => !c.cancelledAt && c.patientId === w.id));
    const input = suggestInputFrom({
      waiting: pool,
      cases: missionDrafted,
      missionDays: daysOf(missionRange.from, missionRange.to).filter((d) => d <= draftRange.to),
      today,
      rooms,
      firstMissionDay: missionStart,
      missionSurgeons: missionClinicians.map((p) => ({ userId: p.id, name: personName(p), specialties: p.doctorSpecialty ?? [] })),
    });
    const out = suggestPlan(input);
    const stamp = stampOf(viewer.userId, viewer.name);
    const caseIds: Array<{ id: string; day: string }> = [];
    const reasons: Record<string, string[]> = { ...notes.cases };
    for (const p of out.placements) {
      const id = crypto.randomUUID();
      editor.edit(p.day, (d) => {
        let next = addNewCase(
          d,
          id,
          { patientId: p.patientId, operation: p.operation ?? "Operation to confirm", plannedOn: p.day, room: p.room, listPosition: p.listPosition, plannedMinutes: p.minutes, standby: p.standby },
          stamp,
        );
        for (const who of p.people) next = draftAddPerson(next, crypto.randomUUID(), { caseId: id, role: who.role, userId: who.userId, name: who.name }, stamp);
        return next;
      });
      caseIds.push({ id, day: p.day });
      reasons[id] = p.reasons;
    }
    const left: Record<string, string> = {};
    for (const x of out.misses) left[x.patientId] = x.reason;
    saveNotes({ cases: reasons, waiting: left, last: { caseIds, left: out.misses.length, at: new Date().toISOString() } });
    if (out.placements.length === 0) setToast({ title: "Nothing to suggest", description: out.misses[0]?.reason ?? "Nobody is waiting." });
  };
  const undoSuggest = () => {
    const last = notes.last;
    if (!last) return;
    for (const { id, day: d } of last.caseIds) editor.edit(d, (dr) => revertCase(dr, id, dr.baseAt));
    const cases = { ...notes.cases };
    for (const { id } of last.caseIds) delete cases[id];
    saveNotes({ cases, waiting: {}, last: null });
  };
  const orderDay = (d: string, cases: readonly CaseListItem[]) => {
    const out = orderRoomDay(
      cases.map((c) => ({ id: c.id, status: c.status, standby: c.standby, cancelled: !!c.cancelledAt, listPosition: c.listPosition, createdAt: c.createdAt, dob: c.patient.dob ?? null, weightKg: c.patient.weightKg ?? null })),
      { firstOfMission: !!missionStart && d === missionStart, day: d },
    );
    const reasons = { ...notes.cases };
    for (const o of out) {
      const c = cases.find((x) => x.id === o.id);
      if (!c) continue;
      if (c.listPosition !== o.listPosition && c.status === "planned") void actions.arrange(c, { listPosition: o.listPosition });
      if (c.status === "planned") reasons[o.id] = [`Order this day: ${o.reason}`];
    }
    saveNotes({ ...notes, cases: reasons });
  };
  const suggestedCount = notes.last ? notes.last.caseIds.filter(({ id }) => drafted.changed.has(id) || missionDrafted.some((c) => c.id === id)).length : 0;
  const draftDays = useMemo(() => {
    const set = new Set(daysToPublish(drafts));
    for (const c of drafted.cases) if (drafted.changed.has(c.id) && c.plannedOn) set.add(c.plannedOn);
    return set;
  }, [drafts, drafted]);

  const boardDays = shownView === "week" || shownView === "mission" ? daysOf(range.from, range.to) : [];
  const rangeWord = shownView === "day" ? `on ${dayLabel(shownDay)}` : shownView === "month" ? `in ${monthWord(shownDay)}` : shownView === "week" ? "this week" : "on this mission";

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

      <ViewAndDay view={shownView} onView={setView} day={shownDay} today={today} onDay={setDay} onMission={m.mission ? () => setView("mission") : null} />
      <FiltersRow filters={filters} onChange={setFilters} options={options} />

      <div className="flex flex-wrap gap-2">
        {canSuggest && (
          <Button type="button" size="sm" intent="primary" leftIcon={<Sparkles className="h-4 w-4" />} disabled={waiting.length === 0 || !missionListQ.data} onClick={runSuggest}>
            Suggest a plan
          </Button>
        )}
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

      {notes.last && suggestedCount > 0 && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-2 border-foreground bg-card p-3 text-sm">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          <span className="font-semibold">{suggestedLine(suggestedCount)}</span>
          <span aria-hidden>·</span>
          <Button type="button" intent="link" size="sm" className="h-auto px-0" onClick={undoSuggest}>
            Undo
          </Button>
          <span className="text-muted-foreground">
            {`In the draft, nothing published. ${notes.last.left > 0 ? `${notes.last.left} left waiting, with the reason on each.` : "Nobody left waiting."} The surgeon stays open on each (no room teams yet).`}
          </span>
        </div>
      )}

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
          {rail.length > 0 && <PeopleRail people={rail} canDrag={canPutPeople} rangeWord={rangeWord} />}

          {shownView === "day" && (
            <section aria-label="Queues" className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <h2 className="text-sm font-semibold">{`Needs a surgeon (${waiting.length + missingSurgeon.length})`}</h2>
                <p className="text-caption text-muted-foreground">Cleared patients with no case, and cases with no surgeon.</p>
                {waiting.length === 0 && missingSurgeon.length === 0 && <p className="text-caption text-muted-foreground">Nobody waiting.</p>}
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
                    <span className="flex flex-col">
                      <span className="flex items-center gap-2">
                        <Link href={`/patient/${w.id}`} className="font-semibold hover:underline">
                          {w.initials}
                        </Link>
                        {w.mrn && <span className="font-mono text-caption text-muted-foreground">{`#${w.mrn}`}</span>}
                        <span className="text-caption text-muted-foreground">{w.specialties.join(", ")}</span>
                      </span>
                      {notes.waiting[w.id] && <span className="text-caption text-amber-800 dark:text-amber-300">{`Left waiting: ${notes.waiting[w.id]}`}</span>}
                    </span>
                    {canPlanFromQueue && (
                      <Button type="button" size="sm" intent="ghost" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setPlanFor({ patient: w, day: shownDay })}>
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
          )}

          {shownView === "month" && (
            <MonthGrid
              day={shownDay}
              today={today}
              cases={shown}
              mission={m.mission}
              draftDays={draftDays}
              onPick={(d) => {
                setDay(d);
                setView("day");
              }}
            />
          )}
          {shownView === "day" && (
            <DayBlock
              day={shownDay}
              today={today}
              cases={shown.filter((c) => c.plannedOn === shownDay)}
              rooms={rooms}
              row={row}
              dropOn={dropOn}
              onOrder={editsDrafts ? orderDay : null}
            />
          )}
          {(shownView === "week" || shownView === "mission") && (
            <MissionBoard
              days={boardDays}
              today={today}
              cases={shown}
              waiting={waiting}
              waitingReasons={notes.waiting}
              rooms={rooms}
              canPlan={canPlanFromQueue}
              row={row}
              dropOn={dropOn}
              onPlan={(w, d) => setPlanFor({ patient: w, day: d })}
              onOrder={editsDrafts ? orderDay : null}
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
      <ImportDialog open={importing} onOpenChange={setImporting} missionId={missionId} onImported={() => { void editor.refetch(); refresh(); }} />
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
    </div>
  );
}

/** Live mode lets the people on a case arrange it, so they need the staff list too. */
function planningLive(s: { settings: { style: string }; hasPlanner: boolean }): boolean {
  return s.settings.style === "pick_own" && !s.hasPlanner;
}

type RowFn = (c: CaseListItem, opts?: { time?: string | null; index?: number; place?: boolean; day?: string | null; room?: string; showDay?: boolean; compact?: boolean }) => React.ReactNode;
type DropFn = (day: string, room: string | null, index: number) => React.HTMLAttributes<HTMLElement>;
type OrderFn = ((day: string, cases: readonly CaseListItem[]) => void) | null;

function RoomHeader({ room, day, cases, onOrder, small }: { room: string; day: string; cases: CaseListItem[]; onOrder: OrderFn; small?: boolean }) {
  const team = peopleOn(cases);
  const canOrder = !!onOrder && cases.filter((c) => c.status === "planned" && !c.cancelledAt).length > 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
      <h3 className={cn("font-semibold", small ? "text-caption text-muted-foreground" : "text-sm")}>{`${room} · ${cases.length}`}</h3>
      <span className="flex items-center gap-2">
        <FaceRow people={team} max={4} label={`${room} team`} />
        {canOrder && (
          <Button type="button" intent="link" size="sm" className="h-auto px-0 text-caption" leftIcon={<ListOrdered className="h-3.5 w-3.5" />} onClick={() => onOrder!(day, cases)}>
            Order this day
          </Button>
        )}
      </span>
    </div>
  );
}

function DayBlock({ day, today, cases, rooms, row, dropOn, onOrder }: { day: string; today: string; cases: CaseListItem[]; rooms: readonly string[]; row: RowFn; dropOn: DropFn; onOrder: OrderFn }) {
  const g = groupDay(cases, { missionRooms: rooms });
  // No mission has a day start time yet, so rows show their place and planned minutes, no clock.
  const times = plannedTimes(g.rooms, null);
  const roomNames = g.rooms.map((r) => r.room);
  // Empty mission rooms stay as drop targets.
  const empties = rooms.filter((r) => !roomNames.includes(r));
  const columns = g.rooms.length + empties.length;
  return (
    <section aria-label={dayLabel(day)} className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{`${dayWord(day, today)}${dayWord(day, today) !== dayLabel(day) ? ` · ${dayLabel(day)}` : ""}`}</h2>
      {cases.length === 0 && empties.length === 0 && <p className="text-sm text-muted-foreground">No cases on this day.</p>}
      <div className={cn("grid gap-3", columns >= 3 ? "lg:grid-cols-3" : columns === 2 && "lg:grid-cols-2")}>
        {g.rooms.map((r) => (
          <div key={r.room} className="flex flex-col gap-2 rounded-lg border border-border p-2" {...dropOn(day, r.room, r.cases.length)}>
            <RoomHeader room={r.room} day={day} cases={r.cases} onOrder={onOrder} />
            {r.cases.map((c, i) => row(c, { time: times.get(c.id), index: i, place: true, day, room: r.room }))}
          </div>
        ))}
        {empties.map((room) => (
          <div key={room} className="flex min-h-20 flex-col gap-2 rounded-lg border border-dashed border-border p-2" {...dropOn(day, room, 0)}>
            <h3 className="px-1 text-sm font-semibold text-muted-foreground">{`${room} · empty`}</h3>
          </div>
        ))}
      </div>
      {g.standby.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Standby</h3>
          {g.standby.map((c) => row(c))}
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

/** Week and Mission: days as columns, rooms inside each day, the Waiting pool on the left. */
function MissionBoard({
  days,
  today,
  cases,
  waiting,
  waitingReasons,
  rooms,
  canPlan,
  row,
  dropOn,
  onPlan,
  onOrder,
}: {
  days: string[];
  today: string;
  cases: CaseListItem[];
  waiting: WaitingPatient[];
  waitingReasons: Record<string, string>;
  rooms: readonly string[];
  canPlan: boolean;
  row: RowFn;
  dropOn: DropFn;
  onPlan: (w: WaitingPatient, day: string) => void;
  onOrder: OrderFn;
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
    <section aria-label="Days" className="flex gap-3">
      <div className="mb-2 flex w-56 shrink-0 flex-col gap-2 rounded-lg border border-border bg-background p-2">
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
            className={cn("flex flex-col gap-0.5 rounded-md border border-border bg-card px-2 py-1.5 text-sm", canPlan && "cursor-grab")}
          >
            <span className="flex items-center justify-between gap-1">
              <span>
                <span className="font-semibold">{w.initials}</span>
                {w.mrn && <span className="ml-1 font-mono text-caption text-muted-foreground">{`#${w.mrn}`}</span>}
              </span>
              {canPlan && (
                <Button type="button" intent="link" size="sm" className="h-auto px-0" onClick={() => onPlan(w, firstOpen)}>
                  Plan
                </Button>
              )}
            </span>
            {w.specialties.length > 0 && <span className="text-caption text-muted-foreground">{w.specialties.join(", ")}</span>}
            {waitingReasons[w.id] && <span className="text-caption text-amber-800 dark:text-amber-300">{`Left waiting: ${waitingReasons[w.id]}`}</span>}
          </div>
        ))}
      </div>
      <div ref={strip} className="relative flex min-w-0 flex-1 gap-3 overflow-x-auto pb-2">
        {days.map((d) => {
          const dayCases = cases.filter((c) => c.plannedOn === d);
          const g = groupDay(dayCases, { missionRooms: rooms });
          return (
            <div key={d} data-day={d} className="flex w-72 shrink-0 flex-col gap-2 rounded-lg border border-border p-2" {...dropOn(d, null, 999)}>
              <h2 className="px-1 text-sm font-semibold">{`${dayWord(d, today)}${dayWord(d, today) !== dayLabel(d) ? ` · ${dayLabel(d)}` : ""} · ${dayCases.filter((c) => !c.cancelledAt).length}`}</h2>
              {g.rooms.map((r) => (
                <div key={r.room} className="flex flex-col gap-1.5" {...dropOn(d, r.room, r.cases.length)}>
                  <RoomHeader room={r.room} day={d} cases={r.cases} onOrder={onOrder} small />
                  {r.cases.map((c, i) => row(c, { index: i, place: true, day: d, room: r.room, compact: true }))}
                </div>
              ))}
              {g.standby.length > 0 && <h3 className="px-1 text-caption font-semibold text-muted-foreground">Standby</h3>}
              {g.standby.map((c) => row(c, { compact: true }))}
              {g.cancelled.length > 0 && <p className="px-1 text-caption text-muted-foreground">{`${g.cancelled.length} cancelled`}</p>}
              {dayCases.length === 0 && <p className="px-1 text-caption text-muted-foreground">No cases yet.</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
