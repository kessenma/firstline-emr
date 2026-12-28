// apps/web/components/my-cases/useCaseActions.ts
"use client";
//
// Every change a person makes on a list, routed the way the shared rule says (`decide` in
// @firstline/shared/my-cases): a live change goes to its route at once, a draft change goes into
// the day's draft (Publish makes it live). Buttons ask `can(action, case)` before they show.

import { useCallback, useMemo } from "react";
import {
  decide,
  planningMode,
  type AssignmentRole,
  type AssignmentRow,
  type CallGap,
  type CallRow,
  type CaseActor,
  type CaseListItem,
  type CaseSettingsResponse,
  type DraftCaseFields,
  type DraftData,
  type RuleAction,
} from "@firstline/shared/my-cases";
import { useToast } from "@/components/hooks/useToast";
import * as api from "./casesApi";
import { myRoles } from "./caseListView";
import {
  acceptAsk,
  addNewCase,
  addPerson as draftAddPerson,
  cancelCase as draftCancel,
  closeGap,
  draftDayFor,
  openCasesOf,
  placeCase,
  removePerson as draftRemovePerson,
  setFields,
  stampOf,
  type PlaceChange,
} from "./draftEdits";
import type { Viewer } from "./useCaseData";

export interface PersonChoice {
  userId?: string | null;
  localStaffId?: string | null;
  name: string;
}

export interface NewCaseInput {
  patientId: string;
  operation: string;
  plannedOn: string;
  room?: string | null;
  listPosition?: number | null;
  plannedMinutes?: number | null;
  standby?: boolean;
  hospital?: string | null;
  /** Put the viewer on in this role (a clinician planning their own case). */
  myRole?: AssignmentRole | null;
}

interface Options {
  missionId: string | null;
  settings: CaseSettingsResponse | null | undefined;
  viewer: Viewer | null;
  /** The list as shown (drafts laid over): placing works on what the planner sees. */
  shown: readonly CaseListItem[];
  /** The published list (a draft change is measured against it). */
  live: readonly CaseListItem[];
  editDraft: (day: string, change: (d: DraftData) => DraftData) => void;
  refresh: () => void;
  /** The day a new case lands on when it has none. */
  fallbackDay: string;
}

const newId = () => crypto.randomUUID();

export function useCaseActions(o: Options) {
  const { setToast } = useToast();
  const s = o.settings;
  const mode = s ? planningMode(s.settings, s.hasPlanner) : "live";

  const actor = useCallback(
    (c: CaseListItem | null, extra: Partial<CaseActor> = {}): CaseActor => {
      const roles = c && o.viewer ? myRoles(c, o.viewer.userId) : [];
      return {
        userId: o.viewer?.userId ?? "",
        isAdmin: !!o.viewer?.isAdmin,
        isClinician: !!o.viewer?.isClinician,
        isPlanner: !!s?.mine.isPlanner,
        isAnesthesiaLead: !!s?.mine.isAnesthesiaLead,
        onCase: roles.length > 0,
        onCaseRoles: roles,
        ...extra,
      };
    },
    [o.viewer, s],
  );

  /** What the rule says for this action (null while settings load). */
  const rule = useCallback(
    (action: RuleAction, c: CaseListItem | null, ctx: { role?: AssignmentRole; gap?: CallGap; sentCall?: boolean } = {}) => {
      if (!s || !o.viewer) return null;
      return decide(action, actor(c, ctx.sentCall ? { sentCall: true } : {}), {
        settings: s.settings,
        hasPlanner: s.hasPlanner,
        role: ctx.role,
        gap: ctx.gap,
      });
    },
    [s, o.viewer, actor],
  );

  /** May the viewer do this, live or in the draft? */
  const can = useCallback(
    (action: RuleAction, c: CaseListItem | null, ctx: { role?: AssignmentRole; gap?: CallGap; sentCall?: boolean } = {}) => {
      const d = rule(action, c, ctx);
      if (!d) return false;
      if (d.allowed) return true;
      // "Use the draft": allowed, through the draft.
      return d.code === "use_draft";
    },
    [rule],
  );

  const viaDraft = useCallback(
    (action: RuleAction, c: CaseListItem | null, ctx: { role?: AssignmentRole } = {}) => {
      const d = rule(action, c, ctx);
      return !!d && ((!d.allowed && d.code === "use_draft") || (d.allowed && d.via === "draft"));
    },
    [rule],
  );

  const fail = useCallback(
    (e: unknown, title: string) => {
      setToast({ title, description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    },
    [setToast],
  );

  const done = useCallback(
    (title: string, description?: string) => {
      setToast({ title, description, variant: "success" });
      o.refresh();
    },
    [setToast, o],
  );

  const stamp = useCallback(() => stampOf(o.viewer?.userId ?? "", o.viewer?.name ?? ""), [o.viewer]);
  const liveOf = useCallback((id: string) => o.live.find((c) => c.id === id) ?? null, [o.live]);
  const dayOf = useCallback(
    (c: Pick<CaseListItem, "id" | "plannedOn">) => draftDayFor(liveOf(c.id) ?? c, o.fallbackDay),
    [liveOf, o.fallbackDay],
  );

  const draftFields = useCallback(
    (changes: PlaceChange[]) => {
      for (const ch of changes) {
        const shownCase = o.shown.find((c) => c.id === ch.caseId);
        if (!shownCase) continue;
        o.editDraft(dayOf(shownCase), (d) => setFields(d, liveOf(ch.caseId), ch.caseId, ch.fields, stamp()));
      }
    },
    [o, dayOf, liveOf, stamp],
  );

  const liveFields = useCallback(
    async (changes: PlaceChange[]) => {
      for (const ch of changes) await api.patchCase(ch.caseId, ch.fields);
    },
    [],
  );

  // ── People ────────────────────────────────────────────────────────────────────────────────

  const putMeOn = useCallback(
    async (c: CaseListItem, role: AssignmentRole) => {
      try {
        const res = await api.assign(c.id, { role });
        done(res.assignment.state === "asked" ? "Asked for" : "You're on the case", res.assignment.state === "asked" ? "A planner will look at it." : undefined);
      } catch (e) {
        fail(e, "Couldn't put you on");
      }
    },
    [done, fail],
  );

  const takeMeOff = useCallback(
    async (c: CaseListItem) => {
      const mine = c.assignments.find((a) => a.userId === o.viewer?.userId && !a.removedAt);
      if (!mine) return;
      try {
        await api.removeAssignment(mine.id);
        done(mine.state === "asked" ? "Ask withdrawn" : "You're off the case");
      } catch (e) {
        fail(e, "Couldn't take you off");
      }
    },
    [o.viewer, done, fail],
  );

  const addPerson = useCallback(
    async (c: CaseListItem, who: PersonChoice, role: AssignmentRole) => {
      if (viaDraft("assign_other", c, { role })) {
        o.editDraft(dayOf(c), (d) =>
          draftAddPerson(d, newId(), { caseId: c.id, role, userId: who.userId ?? null, localStaffId: who.localStaffId ?? null, name: who.name }, stamp()),
        );
        return;
      }
      try {
        await api.assign(c.id, {
          role,
          ...(who.userId ? { userId: who.userId } : {}),
          ...(who.localStaffId ? { localStaffId: who.localStaffId } : {}),
          ...(!who.userId && !who.localStaffId ? { name: who.name } : {}),
        });
        done(`${who.name} is on the case`);
      } catch (e) {
        fail(e, "Couldn't add the person");
      }
    },
    [viaDraft, o, dayOf, stamp, done, fail],
  );

  const removePerson = useCallback(
    async (c: CaseListItem, a: AssignmentRow) => {
      const own = a.userId && a.userId === o.viewer?.userId;
      if (!own && viaDraft("remove_other", c, { role: a.role })) {
        o.editDraft(dayOf(c), (d) => draftRemovePerson(d, a.id, c.id, stamp()));
        return;
      }
      // A person added in the draft only (not on the server yet).
      if (!liveOf(c.id)?.assignments.some((x) => x.id === a.id)) {
        o.editDraft(dayOf(c), (d) => draftRemovePerson(d, a.id, c.id, stamp()));
        return;
      }
      try {
        await api.removeAssignment(a.id);
        done(own ? "You're off the case" : `${a.name} is off the case`);
      } catch (e) {
        fail(e, "Couldn't take the person off");
      }
    },
    [o, viaDraft, dayOf, stamp, liveOf, done, fail],
  );

  const accept = useCallback(
    (c: CaseListItem, a: AssignmentRow) => {
      o.editDraft(dayOf(c), (d) => acceptAsk(d, a.id, c.id, stamp()));
    },
    [o, dayOf, stamp],
  );

  // ── Plan ──────────────────────────────────────────────────────────────────────────────────

  const arrange = useCallback(
    async (c: CaseListItem, fields: DraftCaseFields) => {
      if (viaDraft("arrange", c)) return draftFields([{ caseId: c.id, fields }]);
      try {
        await liveFields([{ caseId: c.id, fields }]);
        done("Saved");
      } catch (e) {
        fail(e, "Couldn't change the case");
      }
    },
    [viaDraft, draftFields, liveFields, done, fail],
  );

  const place = useCallback(
    async (caseId: string, day: string, room: string | null, index: number) => {
      const c = o.shown.find((x) => x.id === caseId);
      if (!c) return;
      const changes = placeCase(o.shown, caseId, day, room, index);
      if (changes.length === 0) return;
      if (viaDraft("arrange", c)) return draftFields(changes);
      try {
        await liveFields(changes);
        o.refresh();
      } catch (e) {
        fail(e, "Couldn't move the case");
        o.refresh();
      }
    },
    [o, viaDraft, draftFields, liveFields, fail],
  );

  const cancel = useCallback(
    async (c: CaseListItem, reason: string, moveUp: boolean) => {
      const gaps = moveUp ? closeGap(o.shown, c.id) : [];
      if (viaDraft("cancel", c)) {
        o.editDraft(dayOf(c), (d) => draftCancel(d, c.id, reason, stamp()));
        draftFields(gaps);
        return;
      }
      try {
        await api.cancelCaseLive(c.id, reason);
        await liveFields(gaps);
        done("Case cancelled");
      } catch (e) {
        fail(e, "Couldn't cancel the case");
      }
    },
    [o, viaDraft, dayOf, stamp, draftFields, liveFields, done, fail],
  );

  const planNew = useCallback(
    async (input: NewCaseInput): Promise<boolean> => {
      const d = rule("plan_case", null);
      if (!d) return false;
      if (!d.allowed && d.code === "use_draft") {
        const id = newId();
        o.editDraft(input.plannedOn, (dr) => {
          let next = addNewCase(dr, id, input, stamp());
          if (input.myRole && o.viewer) {
            next = draftAddPerson(next, newId(), { caseId: id, role: input.myRole, userId: o.viewer.userId, name: o.viewer.name }, stamp());
          }
          return next;
        });
        setToast({ title: "Added to the draft", description: "Publish when the day is ready." });
        return true;
      }
      if (!d.allowed) {
        setToast({ title: "Not on this mission", description: d.reason, variant: "destructive" });
        return false;
      }
      try {
        await api.planCase({
          missionId: o.missionId,
          patientId: input.patientId,
          plannedOn: input.plannedOn,
          operation: input.operation,
          room: input.room ?? null,
          listPosition: input.listPosition ?? null,
          plannedMinutes: input.plannedMinutes ?? null,
          standby: !!input.standby,
          hospital: input.hospital ?? null,
          ...(input.myRole ? { myRole: input.myRole } : {}),
        });
        done("Case planned");
        return true;
      } catch (e) {
        fail(e, "Couldn't plan the case");
        return false;
      }
    },
    [rule, o, stamp, setToast, done, fail],
  );

  // ── Confirm, start ────────────────────────────────────────────────────────────────────────

  const confirm = useCallback(
    async (c: CaseListItem) => {
      try {
        await api.confirmCase(c.id);
        done("Confirmed");
      } catch (e) {
        fail(e, "Couldn't confirm");
      }
    },
    [done, fail],
  );

  const start = useCallback(
    async (c: CaseListItem) => {
      try {
        await api.startCase(c.id, { deviceId: "web" });
        done("Case started", "The patient is now Peri-Op / In Surgery.");
      } catch (e) {
        fail(e, "Couldn't start the case");
      }
    },
    [done, fail],
  );

  // ── Calls ─────────────────────────────────────────────────────────────────────────────────

  const call = useCallback(
    async (c: CaseListItem, gap: CallGap) => {
      try {
        const res = await api.sendCall(c.id, gap);
        done("Asked", res.recipients === 1 ? "1 person was told." : `${res.recipients} people were told.`);
      } catch (e) {
        fail(e, "No call sent");
      }
    },
    [done, fail],
  );

  const answer = useCallback(
    async (callRow: CallRow) => {
      try {
        const res = await api.answerCall(callRow.id);
        done(res.outcome === "on" ? "You're on the case" : "Offer sent", res.outcome === "on" ? undefined : "A planner will look at it.");
      } catch (e) {
        fail(e, (e as api.MyCasesApiError)?.code === "taken" ? "Taken" : "Couldn't answer");
      }
    },
    [done, fail],
  );

  const closeCallRow = useCallback(
    async (callRow: CallRow) => {
      try {
        await api.closeCall(callRow.id);
        done("Call closed");
      } catch (e) {
        fail(e, "Couldn't close the call");
      }
    },
    [done, fail],
  );

  // ── Hand someone's cases over (a surgeon leaves early) ────────────────────────────────────

  const handOver = useCallback(
    (from: PersonChoice, to: PersonChoice | null, fromDay: string): number => {
      const list = openCasesOf(o.shown, from, fromDay);
      for (const c of list) {
        const rows = c.assignments.filter((a) => !a.removedAt && (from.userId ? a.userId === from.userId : a.name === from.name));
        o.editDraft(dayOf(c), (d) => {
          let next = d;
          for (const a of rows) {
            next = draftRemovePerson(next, a.id, c.id, stamp());
            if (to) next = draftAddPerson(next, newId(), { caseId: c.id, role: a.role, userId: to.userId ?? null, localStaffId: to.localStaffId ?? null, name: to.name }, stamp());
          }
          return next;
        });
      }
      return list.length;
    },
    [o, dayOf, stamp],
  );

  return useMemo(
    () => ({
      mode,
      can,
      rule,
      viaDraft,
      putMeOn,
      takeMeOff,
      addPerson,
      removePerson,
      accept,
      arrange,
      place,
      cancel,
      planNew,
      confirm,
      start,
      call,
      answer,
      closeCall: closeCallRow,
      handOver,
    }),
    [mode, can, rule, viaDraft, putMeOn, takeMeOff, addPerson, removePerson, accept, arrange, place, cancel, planNew, confirm, start, call, answer, closeCallRow, handOver],
  );
}

export type CaseActions = ReturnType<typeof useCaseActions>;
