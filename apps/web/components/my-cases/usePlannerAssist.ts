// apps/web/components/my-cases/usePlannerAssist.ts
"use client";
//
// The planner tools of the Theatre list, round 2 (next.md §3-§4; Q34-Q37, Q40-Q42): Suggest a
// plan and its Undo, Order this day, room teams and "Same team as yesterday", Select several
// from the Waiting pool, and Move what didn't happen to tomorrow. Every change goes where the
// shared rule sends it: the day's draft in draft mode (nothing published), the routes in live
// mode. Suggestions carry their reasons on the draft, so anyone who opens it reads them.

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addDays,
  dayLabel,
  explainPlan,
  minutesFor,
  operationFor,
  orderRoomDay,
  resolveSuggestSettings,
  suggestPlan,
  DRAFT_REASONS_LIMITS,
  type CaseListItem,
  type CasePatientSummary,
  type CaseSettingsResponse,
  type DraftData,
  type RoomTeamMemberInput,
  type RoomTeamRole,
  type WaitingPatient,
} from "@firstline/shared/my-cases";
import { isClinician } from "@firstline/shared/user";
import { useToast } from "@/components/hooks/useToast";
import * as api from "./casesApi";
import * as plannerApi from "./plannerApi";
import { daysOf, groupDay, overlayDrafts, rangeFor, type MissionDates } from "./caseListView";
import { personName, type DirectoryPerson } from "./CaseDialogs";
import { addNewCase, addPerson as draftAddPerson, revertCase, setFields, stampOf, type PlaceChange } from "./draftEdits";
import { moveUnstartedToTomorrow, placesAfter, didNotHappen } from "./plannerMoves";
import { setTeamSlot, teamsByDay } from "./teamEdits";
import { SUGGESTED_OPERATION, suggestInputFrom, suggestTeams } from "./suggestInput";
import type { CaseActions } from "./useCaseActions";
import { useCaseList, type Viewer } from "./useCaseData";
import { t, plural } from "@firstline/shared/i18n";

type Editor = {
  drafts: Array<{ day: string; data: DraftData }>;
  edit: (day: string, change: (d: DraftData) => DraftData) => void;
  flush: () => Promise<void>;
  refetch: () => unknown;
};

export interface LastSuggestion {
  caseIds: Array<{ id: string; day: string }>;
  left: number;
  /** The plan in one sentence, from its reasons (explainPlan). */
  explain: string;
  at: string;
}

export function usePlannerAssist(o: {
  missionId: string | null;
  ready: boolean;
  settings: CaseSettingsResponse | null | undefined;
  mission: MissionDates | null | undefined;
  today: string;
  viewer: Viewer | null;
  /** Planners, anesthesia leads and admins of this mission. */
  isPlannerish: boolean;
  editsDrafts: boolean;
  editor: Editor;
  /** The list in view, drafts laid over (for live and in-view moves). */
  shown: readonly CaseListItem[];
  /** The published list in view. */
  live: readonly CaseListItem[];
  waiting: readonly WaitingPatient[];
  patients: ReadonlyMap<string, CasePatientSummary>;
  people: readonly DirectoryPerson[];
  actions: CaseActions;
  refresh: () => void;
}) {
  const { setToast } = useToast();
  const qc = useQueryClient();
  const s = o.settings;
  const settings = s?.settings;
  const enabled = o.ready && !!s && o.isPlannerish;

  // The whole mission (Suggest a plan packs every day, whatever the view shows).
  const missionRange = rangeFor("mission", o.today, o.today, o.mission ?? null);
  const missionDays = useMemo(() => daysOf(missionRange.from, missionRange.to), [missionRange.from, missionRange.to]);
  const missionListQ = useCaseList(o.missionId, missionRange.from, missionRange.to, enabled);
  const teamsQ = useQuery({
    queryKey: ["case-room-teams", o.missionId ?? "org", missionRange.from, missionRange.to],
    queryFn: () => plannerApi.getRoomTeams({ missionId: o.missionId, from: missionRange.from, to: missionRange.to }),
    enabled: o.ready && !!s,
    staleTime: 30_000,
  });
  const durationsQ = useQuery({
    queryKey: ["case-durations", o.missionId ?? "org"],
    queryFn: () => plannerApi.getDurations(o.missionId),
    enabled,
    staleTime: 5 * 60_000,
  });

  const missionDrafted = useMemo(() => {
    const items = missionListQ.data?.cases ?? [];
    if (!o.editsDrafts) return items;
    return overlayDrafts(items, o.editor.drafts, {
      now: new Date().toISOString(),
      patients: o.patients,
      draftName: o.viewer?.name,
      onGround: settings?.itinerary === "on_ground",
    }).cases;
  }, [missionListQ.data?.cases, o.editsDrafts, o.editor.drafts, o.patients, o.viewer?.name, settings?.itinerary]);

  // Room teams of every mission day after the drafts.
  const teamDays = useMemo(() => [...new Set([...missionDays, ...o.shown.map((c) => c.plannedOn).filter((d): d is string => !!d)])], [missionDays, o.shown]);
  const byDay = useMemo(
    () => teamsByDay(teamsQ.data?.teams ?? [], o.editsDrafts ? o.editor.drafts : [], teamDays),
    [teamsQ.data?.teams, o.editsDrafts, o.editor.drafts, teamDays],
  );

  const specialtiesOf = useCallback((userId: string) => o.people.find((p) => p.id === userId)?.doctorSpecialty ?? [], [o.people]);
  // The mission's clinicians: its members, or every approved clinician when nobody is a member.
  const missionClinicians = useMemo(() => {
    const clinicians = o.people.filter((p) => isClinician(p.accountType));
    const members = clinicians.filter((p) => o.missionId && (p.missions ?? []).includes(o.missionId));
    return members.length ? members : clinicians;
  }, [o.people, o.missionId]);

  const stamp = useCallback(() => stampOf(o.viewer?.userId ?? "", o.viewer?.name ?? ""), [o.viewer]);
  const sd = o.mission?.startDate;
  const missionStart = sd ? (typeof sd === "string" ? sd : sd.toISOString()).slice(0, 10) : null;

  // ── Suggest a plan, Undo ──────────────────────────────────────────────────────────────────
  const [last, setLast] = useState<LastSuggestion | null>(null);
  const [waitingReasons, setWaitingReasons] = useState<Record<string, string>>({});
  const canSuggest = o.editsDrafts && !!s && o.actions.can("plan_case", null);

  const suggest = useCallback(() => {
    if (!o.viewer || !settings) return;
    const pool = (missionListQ.data?.waiting ?? o.waiting).filter((w) => !missionDrafted.some((c) => !c.cancelledAt && c.patientId === w.id));
    const input = suggestInputFrom({
      waiting: pool,
      cases: missionDrafted,
      missionDays: missionDays.filter((d) => d <= addDays(o.today, 60)),
      today: o.today,
      rooms: settings.rooms,
      firstMissionDay: missionStart,
      settings,
      teams: suggestTeams(byDay, specialtiesOf),
      missionSurgeons: missionClinicians.map((p) => ({ userId: p.id, name: personName(p), specialties: p.doctorSpecialty ?? [] })),
      durations: durationsQ.data,
    });
    const out = suggestPlan(input);
    const st = stamp();
    const caseIds: LastSuggestion["caseIds"] = [];
    for (const p of out.placements) {
      const id = crypto.randomUUID();
      const reasons = p.reasons.map((r) => r.slice(0, DRAFT_REASONS_LIMITS.length)).slice(0, DRAFT_REASONS_LIMITS.count);
      o.editor.edit(p.day, (d) => {
        let next = addNewCase(
          d,
          id,
          { patientId: p.patientId, operation: p.operation ?? SUGGESTED_OPERATION, plannedOn: p.day, room: p.room, listPosition: p.listPosition, plannedMinutes: p.minutes, standby: p.standby, reasons },
          st,
        );
        for (const who of p.people) next = draftAddPerson(next, crypto.randomUUID(), { caseId: id, role: who.role, userId: who.userId, name: who.name }, st);
        return next;
      });
      caseIds.push({ id, day: p.day });
    }
    setWaitingReasons(Object.fromEntries(out.misses.map((x) => [x.patientId, x.reason])));
    const explain = explainPlan({ placements: out.placements, misses: out.misses, patients: input.pool, packing: resolveSuggestSettings(input.settings).packing });
    setLast(caseIds.length ? { caseIds, left: out.misses.length, explain, at: new Date().toISOString() } : null);
    if (out.placements.length === 0) setToast({ title: "Nothing to suggest", description: out.misses[0]?.reason ?? "Nobody is waiting." });
  }, [o.viewer, o.waiting, o.editor, o.today, settings, missionListQ.data?.waiting, missionDrafted, missionDays, missionStart, byDay, specialtiesOf, missionClinicians, durationsQ.data, stamp, setToast]);

  const undo = useCallback(() => {
    if (!last) return;
    for (const { id, day } of last.caseIds) o.editor.edit(day, (dr) => revertCase(dr, id, dr.baseAt));
    setLast(null);
    setWaitingReasons({});
  }, [last, o.editor]);

  // Suggested cases still in the draft (a planner may have removed some by hand).
  const suggestedCount = last ? last.caseIds.filter(({ id, day }) => !!o.editor.drafts.find((d) => d.day === day)?.data.cases[id]).length : 0;

  // ── Writing several plan changes (draft or live) ──────────────────────────────────────────
  const applyChanges = useCallback(
    async (changes: PlaceChange[], pool: readonly CaseListItem[], doneTitle: string, doneText?: string) => {
      if (changes.length === 0) return 0;
      const first = pool.find((c) => c.id === changes[0]!.caseId) ?? null;
      if (first && o.actions.viaDraft("arrange", first)) {
        for (const ch of changes) {
          const c = pool.find((x) => x.id === ch.caseId);
          if (!c) continue;
          const liveCase = o.live.find((x) => x.id === c.id) ?? missionListQ.data?.cases.find((x) => x.id === c.id) ?? null;
          o.editor.edit(liveCase?.plannedOn ?? c.plannedOn ?? o.today, (d) => setFields(d, liveCase, ch.caseId, ch.fields, stamp()));
        }
        setToast({ title: doneTitle, description: doneText ?? "In the draft until you publish." });
        return changes.length;
      }
      try {
        for (const ch of changes) await api.patchCase(ch.caseId, ch.fields);
        setToast({ title: doneTitle, description: doneText, variant: "success" });
      } catch (e) {
        setToast({ title: "Not all changes were saved", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
      }
      o.refresh();
      return changes.length;
    },
    [o, missionListQ.data?.cases, stamp, setToast],
  );

  // ── Order this day ────────────────────────────────────────────────────────────────────────
  const orderDay = useCallback(
    async (day: string, cases: readonly CaseListItem[]) => {
      const g = groupDay(
        cases.filter((c) => c.plannedOn === day),
        { missionRooms: settings?.rooms ?? [] },
      );
      const planned = g.rooms.flatMap((r) => r.cases).filter((c) => c.status === "planned");
      if (planned.length > 1 && !planned.some((c) => c.patient.dob)) {
        // Dates of birth reach planners and admins only (Q43); without them the rules can't order.
        setToast({ title: "Order kept", description: "No dates of birth in this list, so the age rules can't order it." });
        return;
      }
      const changes: PlaceChange[] = [];
      const why = new Map<string, number>();
      for (const room of g.rooms) {
        const out = orderRoomDay(
          room.cases.map((c) => ({ id: c.id, status: c.status, standby: c.standby, cancelled: !!c.cancelledAt, listPosition: c.listPosition, createdAt: c.createdAt, dob: c.patient.dob ?? null, weightKg: c.patient.weightKg ?? null })),
          { firstOfMission: !!missionStart && day === missionStart, day, settings },
        );
        for (const r of out) {
          const c = room.cases.find((x) => x.id === r.id);
          if (!c || c.status !== "planned") continue;
          why.set(r.reason, (why.get(r.reason) ?? 0) + 1);
          if (c.listPosition !== r.listPosition) changes.push({ caseId: c.id, fields: { listPosition: r.listPosition } });
        }
      }
      if (changes.length === 0) {
        setToast({ title: "Already in order", description: "This day follows the mission's rules." });
        return;
      }
      const reasons = [...why.entries()].map(([r, n]) => (n > 1 ? `${r} (${n})` : r)).join(" · ");
      await applyChanges(changes, cases, `${dayLabel(day)} ordered`, reasons);
    },
    [settings, missionStart, applyChanges, setToast],
  );

  // ── Move what didn't happen to tomorrow ───────────────────────────────────────────────────
  const unstartedOn = useCallback((day: string, cases: readonly CaseListItem[]) => cases.filter((c) => c.plannedOn === day && didNotHappen(c)).length, []);
  const moveToTomorrow = useCallback(
    async (day: string) => {
      const tomorrow = addDays(day, 1);
      // Both days, drafts laid over: the mission's list when it covers them, else what is in view.
      const pool = missionDrafted.some((c) => c.plannedOn === day || c.plannedOn === tomorrow) ? missionDrafted : o.shown;
      const changes = moveUnstartedToTomorrow(pool, day, tomorrow);
      const n = changes.filter((c) => c.fields.plannedOn === tomorrow).length;
      if (n === 0) {
        setToast({ title: "Nothing to move", description: t("Every case of {day} started or was cancelled.", { day: dayLabel(day) }) });
        return;
      }
      await applyChanges(changes, pool, `${n} case${n === 1 ? "" : "s"} moved to ${dayLabel(tomorrow)}`, "First in each room, in their order.");
    },
    [missionDrafted, o.shown, applyChanges, setToast],
  );

  // ── Select several → a day and room ───────────────────────────────────────────────────────
  const putSeveral = useCallback(
    async (patientIds: readonly string[], day: string, room: string | null) => {
      if (!settings || patientIds.length === 0) return;
      const pool = missionDrafted.length ? missionDrafted : o.shown;
      const places = placesAfter(pool, day, room, patientIds.length);
      const resolved = resolveSuggestSettings(settings);
      const items = patientIds
        .map((id, i) => ({ w: o.waiting.find((x) => x.id === id), pos: places[i]! }))
        .filter((x): x is { w: WaitingPatient; pos: number } => !!x.w)
        .map(({ w, pos }) => ({
          w,
          pos,
          operation: operationFor({ operation: SUGGESTED_OPERATION, clearingOperation: w.plannedOperation ?? null }, resolved.useClearingPlan) ?? SUGGESTED_OPERATION,
          minutes: minutesFor({ clearingMinutes: w.plannedMinutes ?? null, specialties: w.specialties }, resolved).minutes,
        }));
      const where = `${dayLabel(day)}${room ? ` · ${room}` : ""}`;
      if (o.editsDrafts) {
        const st = stamp();
        for (const it of items)
          o.editor.edit(day, (d) => addNewCase(d, crypto.randomUUID(), { patientId: it.w.id, operation: it.operation, plannedOn: day, room, listPosition: room ? it.pos : null, plannedMinutes: it.minutes }, st));
        setToast({ title: `${items.length} put on ${where}`, description: "In the draft until you publish." });
        return;
      }
      try {
        for (const it of items)
          await api.planCase({ missionId: o.missionId, patientId: it.w.id, plannedOn: day, operation: it.operation, room, listPosition: room ? it.pos : null, plannedMinutes: it.minutes });
        setToast({ title: `${items.length} put on ${where}`, variant: "success" });
      } catch (e) {
        setToast({ title: "Not all were planned", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
      }
      o.refresh();
    },
    [settings, missionDrafted, o, stamp, setToast],
  );

  // ── Room teams ────────────────────────────────────────────────────────────────────────────
  const canSetTeam = (role: RoomTeamRole) =>
    !!s && o.actions.can("set_room_team", null, { role: role === "anesthesia" ? "anesthesia_provider" : role === "assistant" ? "assistant" : "surgeon" });
  const refreshTeams = useCallback(() => void qc.invalidateQueries({ queryKey: ["case-room-teams"] }), [qc]);

  const setTeam = useCallback(
    async (day: string, room: string, roles: Partial<Record<RoomTeamRole, RoomTeamMemberInput | null>>) => {
      const entries = Object.entries(roles) as Array<[RoomTeamRole, RoomTeamMemberInput | null]>;
      if (entries.length === 0) return;
      if (o.editsDrafts) {
        const st = stamp();
        o.editor.edit(day, (d) =>
          entries.reduce(
            (next, [role, who]) => setTeamSlot(next, room, role, who ? { userId: who.userId ?? null, localStaffId: who.localStaffId ?? null, name: who.name ?? "" } : null, st),
            d,
          ),
        );
        setToast({ title: t("{room} team set for {day}", { room, day: dayLabel(day) }), description: "Its cases take the team when you publish." });
        return;
      }
      try {
        const res = await plannerApi.putRoomTeam({ missionId: o.missionId, day, room, ...roles });
        setToast({ title: `${room} team saved`, description: res.filled ? plural(res.filled, { one: "# place filled on its cases.", other: "# places filled on its cases." }) : undefined, variant: "success" });
      } catch (e) {
        setToast({ title: "Team not saved", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
      }
      refreshTeams();
      o.refresh();
    },
    [o, stamp, setToast, refreshTeams],
  );

  const sameAsYesterday = useCallback(
    async (day: string) => {
      try {
        if (o.editsDrafts) await o.editor.flush();
        const res = await plannerApi.copyPreviousTeams({ missionId: o.missionId, day });
        if (!res.copiedFrom) setToast({ title: "No earlier team to copy", description: "Set the rooms' teams on an earlier day first." });
        else
          setToast({
            title: t("Teams copied from {day}", { day: dayLabel(res.copiedFrom) }),
            description: res.via === "draft" ? "In the draft until you publish." : res.filled ? plural(res.filled, { one: "# place filled on the day's cases.", other: "# places filled on the day's cases." }) : undefined,
            variant: "success",
          });
        if (res.via === "draft") void o.editor.refetch();
      } catch (e) {
        setToast({ title: "Teams not copied", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
      }
      refreshTeams();
      o.refresh();
    },
    [o, setToast, refreshTeams],
  );

  // Days Select several offers: the mission's days from today (today alone without a mission).
  const planDays = useMemo(() => {
    const d = missionDays.filter((x) => x >= o.today);
    return d.length ? d : [o.today];
  }, [missionDays, o.today]);

  return {
    enabled,
    planDays,
    canSuggest,
    suggest,
    undo,
    last,
    suggestedCount,
    waitingReasons,
    loadingMission: enabled && (missionListQ.isLoading || teamsQ.isLoading),
    orderDay,
    moveToTomorrow,
    unstartedOn,
    putSeveral,
    byDay,
    canSetTeam,
    setTeam,
    sameAsYesterday,
    teamsError: teamsQ.error instanceof Error ? teamsQ.error.message : null,
  };
}

export type PlannerAssist = ReturnType<typeof usePlannerAssist>;
