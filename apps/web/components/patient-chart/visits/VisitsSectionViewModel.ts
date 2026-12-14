// apps/web/components/patient-chart/visits/VisitsSectionViewModel.ts
"use client";
// State and actions for the Visits section: the list, one open visit, the visit form, the
// vitals and labs forms, editing and removing a measurement, removing a visit.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import type {
  EncounterClass,
  EncounterStatus,
  EncounterSummary,
  ObservationRow,
} from "@firstline/shared/visits";
import { observationRestoreDeadline, restoreDeadline } from "@firstline/shared/visits";
import { useToast } from "@/components/hooks/useToast";
import { useUnitSystem } from "@/hooks/useUnitSystem";
import { useVisits } from "./VisitsContext";
import {
  buildLabItems,
  buildLabUpdate,
  buildVitalUpdate,
  buildVitalsItems,
  dayVisitFor,
  emptyLabsDraft,
  emptyVitalsDraft,
  instantFromLocal,
  linkableVisits,
  localDateOf,
  localTimeOf,
  vitalEditDraftOf,
  vitalKeyOf,
  type LabsDraft,
  type VitalEditDraft,
  type VitalsDraft,
} from "./visitsHelpers";

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;

/** "day": no visit chosen; the server uses the day's open visit or makes one (Q73). */
export const DAY_VISIT = "day";

export interface VisitDraft {
  class: EncounterClass;
  status: Exclude<EncounterStatus, "entered_in_error">;
  date: string;
  time: string;
  reason: string;
  note: string;
}

function emptyVisitDraft(now = new Date()): VisitDraft {
  return { class: "AMB", status: "in_progress", date: localDateOf(now), time: localTimeOf(now), reason: "", note: "" };
}

function draftFromVisit(v: EncounterSummary): VisitDraft {
  const d = new Date(v.startAt);
  return {
    class: v.class,
    status: v.status === "entered_in_error" ? "finished" : v.status,
    date: localDateOf(d),
    time: localTimeOf(d),
    reason: v.reasonText ?? "",
    note: v.note ?? "",
  };
}

export interface MeasureForm<D> {
  kind: "vitals" | "labs";
  /** DAY_VISIT or a visit id. */
  target: string;
  /** Where the form shows: "top" (section header) or the id of the visit it was opened in. */
  anchor: string;
  date: string;
  time: string;
  draft: D;
}

/**
 * Anyone who can open the chart may add and change visits, vitals and labs: the routes check
 * the same access as the clinical lists (an approved account; doctors outside the care team are
 * stopped by the chart's access gate before this section renders). Kept as one place to narrow.
 */
export function canEditVisits(signedIn: boolean): boolean {
  return signedIn;
}

export function useVisitsSection() {
  const visits = useVisits();
  const { setToast } = useToast();
  const { status } = useSession();
  const canEdit = canEditVisits(status === "authenticated");
  // The viewer's units (Q74): values show in them and new vitals forms start in them.
  const { unitSystem } = useUnitSystem();

  const [openVisitId, setOpenVisitId] = useState<string | null>(null);
  const [visitForm, setVisitForm] = useState<{ mode: "add" | "edit"; id?: string; draft: VisitDraft } | null>(null);
  const [vitalsForm, setVitalsForm] = useState<MeasureForm<VitalsDraft> | null>(null);
  const [labsForm, setLabsForm] = useState<MeasureForm<LabsDraft> | null>(null);
  const [editing, setEditing] = useState<{ obs: ObservationRow; draft: VitalEditDraft } | null>(null);
  const [pendingRemoveObs, setPendingRemoveObs] = useState<ObservationRow | null>(null);
  const [pendingRemoveVisit, setPendingRemoveVisit] = useState<EncounterSummary | null>(null);
  /**
   * A visit (Q95) or a single reading (Q108) this person just removed, while it can still be
   * brought back. `when` is the visit's start or the reading's time; `label` names the reading.
   */
  const [undo, setUndo] = useState<{ kind: "visit" | "reading"; id: string; when: string; label: string; deadline: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Another part of the chart asked to show a visit (a call's or a note's).
  useEffect(() => {
    if (visits.focus) setOpenVisitId(visits.focus.visitId);
  }, [visits.focus]);

  const observationsBy = useMemo(() => {
    const m = new Map<string, ObservationRow[]>();
    for (const o of visits.observations) {
      if (!o.encounterId) continue;
      const list = m.get(o.encounterId) ?? [];
      list.push(o);
      m.set(o.encounterId, list);
    }
    return m;
  }, [visits.observations]);

  /** Lab results that came without a visit (imports). */
  const unfiledObservations = useMemo(
    () => visits.observations.filter((o) => !o.encounterId),
    [visits.observations],
  );

  const choosable = useMemo(() => linkableVisits(visits.encounters), [visits.encounters]);
  const dayVisit = useMemo(() => dayVisitFor(visits.encounters, new Date()), [visits.encounters]);

  const fail = useCallback(
    (title: string, err: unknown) =>
      setToast({ title, description: err instanceof Error ? err.message : undefined, variant: "destructive" }),
    [setToast],
  );

  const closeForms = () => {
    setVisitForm(null);
    setVitalsForm(null);
    setLabsForm(null);
    setEditing(null);
    setFormError(null);
  };

  // --- visits ---------------------------------------------------------------------------------

  const startAddVisit = useCallback(() => {
    closeForms();
    setVisitForm({ mode: "add", draft: emptyVisitDraft() });
  }, []);

  const startEditVisit = useCallback((v: EncounterSummary) => {
    closeForms();
    setOpenVisitId(v.id);
    setVisitForm({ mode: "edit", id: v.id, draft: draftFromVisit(v) });
  }, []);

  const setVisitDraft = useCallback((draft: VisitDraft) => {
    setVisitForm((f) => (f ? { ...f, draft } : f));
  }, []);

  const submitVisit = useCallback(async () => {
    if (!visitForm) return;
    const d = visitForm.draft;
    const startAt = instantFromLocal(d.date, d.time);
    if (!startAt) {
      setFormError("Enter the visit's date and time");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (visitForm.mode === "add") {
        const id = newId();
        const row = await visits.createEncounter({
          ...(id ? { id } : {}),
          class: d.class,
          status: d.status,
          startAt,
          reasonText: d.reason.trim() || null,
          note: d.note.trim() || null,
        });
        setOpenVisitId(row.id);
      } else if (visitForm.id) {
        await visits.updateEncounter(visitForm.id, {
          class: d.class,
          status: d.status,
          startAt,
          reasonText: d.reason.trim() || null,
          note: d.note.trim() || null,
        });
      }
      setVisitForm(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Couldn't save the visit");
    } finally {
      setSaving(false);
    }
  }, [visitForm, visits]);

  const askRemoveVisit = useCallback((v: EncounterSummary) => setPendingRemoveVisit(v), []);
  const cancelRemoveVisit = useCallback(() => setPendingRemoveVisit(null), []);
  const confirmRemoveVisit = useCallback(async () => {
    const v = pendingRemoveVisit;
    if (!v) return;
    setBusyId(v.id);
    try {
      const removed = await visits.removeEncounter(v.id);
      if (openVisitId === v.id) setOpenVisitId(null);
      if (visitForm?.id === v.id) setVisitForm(null);
      setPendingRemoveVisit(null);
      // Offer Undo until the server's window closes (Q95); an older server sends no removedAt.
      const deadline = restoreDeadline(removed);
      if (deadline) setUndo({ kind: "visit", id: v.id, when: v.startAt, label: "Visit", deadline: Date.parse(deadline) });
    } catch (err) {
      fail("Couldn't remove the visit", err);
    } finally {
      setBusyId(null);
    }
  }, [fail, openVisitId, pendingRemoveVisit, visitForm?.id, visits]);

  // The Undo offer disappears when its window closes.
  useEffect(() => {
    if (!undo) return;
    const ms = undo.deadline - Date.now();
    if (ms <= 0) {
      setUndo(null);
      return;
    }
    const t = setTimeout(() => setUndo((u) => (u?.id === undo.id ? null : u)), Math.min(ms, 2_147_000_000));
    return () => clearTimeout(t);
  }, [undo]);

  const undoRemove = useCallback(async () => {
    const u = undo;
    if (!u) return;
    const isVisit = u.kind === "visit";
    setBusyId(u.id);
    try {
      if (isVisit) await visits.restoreEncounter(u.id);
      else await visits.restoreObservation(u.id);
      setUndo(null);
      if (isVisit) setOpenVisitId(u.id);
      setToast({ title: isVisit ? "Visit brought back" : "Reading brought back", variant: "success" });
    } catch (err) {
      // 403/409: the server says why (someone else removed it, the window has passed, or the
      // reading's visit was removed).
      setUndo(null);
      fail(isVisit ? "Couldn't bring the visit back" : "Couldn't bring the reading back", err);
    } finally {
      setBusyId(null);
    }
  }, [fail, setToast, undo, visits]);

  // --- vitals and labs ------------------------------------------------------------------------

  /** When a new reading is taken: now, or the visit's start when the visit is of another day. */
  const whenFor = useCallback(
    (target: string) => {
      const now = new Date();
      const v = visits.encounters.find((e) => e.id === target);
      const start = v ? new Date(v.startAt) : null;
      return start && localDateOf(start) !== localDateOf(now) ? start : now;
    },
    [visits.encounters],
  );

  const startVitals = useCallback((target: string = DAY_VISIT) => {
    closeForms();
    const now = whenFor(target);
    if (target !== DAY_VISIT) setOpenVisitId(target);
    setVitalsForm({ kind: "vitals", target, anchor: target === DAY_VISIT ? "top" : target, date: localDateOf(now), time: localTimeOf(now), draft: emptyVitalsDraft(unitSystem) });
  }, [whenFor, unitSystem]);

  const startLabs = useCallback((target: string = DAY_VISIT) => {
    closeForms();
    const now = whenFor(target);
    if (target !== DAY_VISIT) setOpenVisitId(target);
    setLabsForm({ kind: "labs", target, anchor: target === DAY_VISIT ? "top" : target, date: localDateOf(now), time: localTimeOf(now), draft: emptyLabsDraft() });
  }, [whenFor]);

  const cancelMeasure = useCallback(() => {
    setVitalsForm(null);
    setLabsForm(null);
    setFormError(null);
  }, []);

  const submitMeasure = useCallback(
    async (form: MeasureForm<VitalsDraft> | MeasureForm<LabsDraft>) => {
      const effectiveAt = instantFromLocal(form.date, form.time);
      if (!effectiveAt) {
        setFormError("Enter when it was measured");
        return;
      }
      const opts = {
        effectiveAt,
        encounterId: form.target === DAY_VISIT ? null : form.target,
        newId,
      };
      const built =
        form.kind === "vitals"
          ? buildVitalsItems((form as MeasureForm<VitalsDraft>).draft, opts)
          : buildLabItems((form as MeasureForm<LabsDraft>).draft, opts);
      if (!built.ok) {
        setFormError(built.error);
        return;
      }
      setSaving(true);
      setFormError(null);
      try {
        const res = await visits.createObservations(built.value, new Date(effectiveAt));
        const usedVisit = res.encounters[0]?.id ?? res.observations[0]?.encounterId ?? null;
        if (usedVisit) setOpenVisitId(usedVisit);
        setVitalsForm(null);
        setLabsForm(null);
        setToast({
          title: form.kind === "vitals" ? "Vitals saved" : "Lab results saved",
          variant: "success",
        });
      } catch (err) {
        setFormError(err instanceof Error ? err.message : "Couldn't save");
      } finally {
        setSaving(false);
      }
    },
    [setToast, visits],
  );

  const startEditObs = useCallback((obs: ObservationRow) => {
    closeForms();
    setEditing({ obs, draft: vitalEditDraftOf(obs) });
  }, []);
  const setEditDraft = useCallback((draft: VitalEditDraft) => {
    setEditing((e) => (e ? { ...e, draft } : e));
  }, []);
  const cancelEditObs = useCallback(() => {
    setEditing(null);
    setFormError(null);
  }, []);
  const submitEditObs = useCallback(async () => {
    if (!editing) return;
    const { obs, draft } = editing;
    const built = vitalKeyOf(obs) || obs.category === "vital_signs" ? buildVitalUpdate(obs, draft) : buildLabUpdate(obs, draft.value);
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    if (!built.value) {
      setEditing(null);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await visits.updateObservation(obs.id, built.value);
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Couldn't update");
    } finally {
      setSaving(false);
    }
  }, [editing, visits]);

  const askRemoveObs = useCallback((obs: ObservationRow) => setPendingRemoveObs(obs), []);
  const cancelRemoveObs = useCallback(() => setPendingRemoveObs(null), []);
  const confirmRemoveObs = useCallback(async () => {
    const obs = pendingRemoveObs;
    if (!obs) return;
    setBusyId(obs.id);
    try {
      const removed = await visits.removeObservation(obs.id);
      if (editing?.obs.id === obs.id) setEditing(null);
      setPendingRemoveObs(null);
      // Offer Undo as for a visit (Q108); an older server sends no removedAt.
      const deadline = observationRestoreDeadline(removed);
      if (deadline) setUndo({ kind: "reading", id: obs.id, when: obs.effectiveAt, label: obs.text, deadline: Date.parse(deadline) });
    } catch (err) {
      fail("Couldn't remove it", err);
    } finally {
      setBusyId(null);
    }
  }, [editing?.obs.id, fail, pendingRemoveObs, visits]);

  const toggleOpen = useCallback((id: string) => {
    setOpenVisitId((cur) => (cur === id ? null : id));
  }, []);

  return {
    ...visits,
    canEdit,
    unitSystem,
    observationsBy,
    unfiledObservations,
    choosable,
    dayVisit,
    openVisitId,
    toggleOpen,
    visitForm,
    startAddVisit,
    startEditVisit,
    setVisitDraft,
    submitVisit,
    cancelVisitForm: () => {
      setVisitForm(null);
      setFormError(null);
    },
    pendingRemoveVisit,
    askRemoveVisit,
    cancelRemoveVisit,
    confirmRemoveVisit,
    undo,
    undoRemove,
    dismissUndo: () => setUndo(null),
    vitalsForm,
    setVitalsForm,
    labsForm,
    setLabsForm,
    startVitals,
    startLabs,
    cancelMeasure,
    submitMeasure,
    editing,
    startEditObs,
    setEditDraft,
    cancelEditObs,
    submitEditObs,
    pendingRemoveObs,
    askRemoveObs,
    cancelRemoveObs,
    confirmRemoveObs,
    saving,
    formError,
    busyId,
  };
}

export type VisitsSectionModel = ReturnType<typeof useVisitsSection>;
