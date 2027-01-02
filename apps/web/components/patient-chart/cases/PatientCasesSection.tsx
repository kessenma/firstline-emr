// apps/web/components/patient-chart/cases/PatientCasesSection.tsx
"use client";
//
// The chart's Cases section (docs/features/my-cases, Screens: Patient chart): this patient's
// planned operations with day, room and people, and, by the mission's style, Plan a case,
// Put me on or Ask to be on this case. Planners' changes go into the day's draft.

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { addDays, dayLabel, todayIn, type AssignmentRole, type CaseListItem } from "@firstline/shared/my-cases";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CaseRow } from "@/components/my-cases/CaseRow";
import { PlanCaseDialog } from "@/components/my-cases/CaseDialogs";
import { ROLE_WORDS, dayWord, myAsk, myRoles, overlayDrafts } from "@/components/my-cases/caseListView";
import { useCaseActions } from "@/components/my-cases/useCaseActions";
import { useCaseList, useCaseMissions, useCaseSettings, useDraftEditor, usePatientSummaries, useRefreshCases, useViewer } from "@/components/my-cases/useCaseData";
import { t } from "@firstline/shared/i18n";
import { shown } from "@/lib/i18n/labels";

const PICK_ROLES: AssignmentRole[] = ["surgeon", "assistant", "anesthesia_provider", "nurse"];

export default function PatientCasesSection({ patientId, patientMissionId, patientLabel }: { patientId: string; patientMissionId: string | null; patientLabel: string }) {
  const viewer = useViewer();
  const m = useCaseMissions();
  // The patient's own mission; a patient without one is planned on the mission picked on the lists.
  const missionId = patientMissionId ?? m.missionId;
  const ready = !!patientMissionId || m.ready;
  const settingsQ = useCaseSettings(missionId, ready);
  const s = settingsQ.data;
  const today = todayIn(s?.settings.timeZone ?? null);
  const from = addDays(today, -30);
  const to = addDays(today, 31);
  const listQ = useCaseList(missionId, from, to, ready && !!s);
  const refresh = useRefreshCases();
  const isPlannerish = !!s && (viewer?.isAdmin || s.mine.isPlanner || s.mine.isAnesthesiaLead);
  const editsDrafts = !!s && (s.settings.style !== "pick_own" || s.hasPlanner) && isPlannerish;
  const editor = useDraftEditor(missionId, addDays(today, -1), addDays(today, 60), ready && editsDrafts);
  // A case drafted for this patient before any of theirs is loaded takes their name from the
  // shared patient list (else it would show "?").
  const namesQ = usePatientSummaries(editsDrafts ? [patientId] : []);
  const all = useMemo(
    () =>
      editsDrafts
        ? overlayDrafts(listQ.data?.cases ?? [], editor.drafts, {
            now: new Date().toISOString(),
            onGround: s?.settings.itinerary === "on_ground",
            patients: namesQ.data,
          }).cases
        : listQ.data?.cases ?? [],
    [editsDrafts, listQ.data?.cases, editor.drafts, s?.settings.itinerary, namesQ.data],
  );
  const cases = all.filter((c) => c.patientId === patientId).sort((a, b) => (a.plannedOn ?? "").localeCompare(b.plannedOn ?? ""));
  const [planning, setPlanning] = useState(false);

  const actions = useCaseActions({
    missionId,
    settings: s,
    viewer,
    shown: all,
    live: listQ.data?.cases ?? [],
    editDraft: editor.edit,
    refresh,
    fallbackDay: addDays(today, 1),
  });

  const canPlan = !!s && actions.can("plan_case", null);
  const askWord = s?.settings.style === "picks_need_ok" ? t("Ask to be on this case") : t("Put me on");
  const outsideMission = !patientMissionId && !!m.mission;

  const pickButtons = (c: CaseListItem) => {
    if (c.status !== "planned" || c.cancelledAt) return null;
    if (myRoles(c, viewer?.userId).length || myAsk(c, viewer?.userId)) {
      return (
        <Button type="button" size="sm" intent="ghost" onClick={() => void actions.takeMeOff(c)}>
          {myAsk(c, viewer?.userId) && !myRoles(c, viewer?.userId).length ? "Withdraw my ask" : "Take me off"}
        </Button>
      );
    }
    if (!actions.can("put_me_on", c)) return null;
    return (
      <div className="flex flex-wrap justify-end gap-1">
        {PICK_ROLES.map((r) => (
          <Button key={r} type="button" size="sm" intent="outline" onClick={() => void actions.putMeOn(c, r)}>
            {t("{ask}: {role}", { ask: askWord, role: shown(ROLE_WORDS[r]) })}
          </Button>
        ))}
      </div>
    );
  };

  return (
    <section aria-label="Cases" className="flex flex-col gap-3 p-4 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {s ? "Planned operations for this patient, with their day, room and people." : "Loading the cases…"}
        </p>
        <div className="flex flex-wrap gap-2">
          {canPlan && (
            <Button type="button" size="sm" intent="primary" leftIcon={<CalendarPlus className="h-4 w-4" />} onClick={() => setPlanning(true)}>
              Plan a case
            </Button>
          )}
          <Link href={`/theatre-list?mission=${missionId ?? "org"}`} className={cn(buttonVariants({ intent: "outline", size: "sm" }))}>
            Theatre list
          </Link>
        </div>
      </div>
      {listQ.isError && <p className="text-sm text-red-700 dark:text-red-400">{listQ.error.message}</p>}
      {listQ.data && cases.length === 0 && <p className="text-sm text-muted-foreground">No case planned for this patient in the 30 days either side of today.</p>}
      {cases.map((c) => (
        <CaseRow
          key={c.id}
          c={c}
          viewerId={viewer?.userId ?? null}
          showRoom
          showDay={c.plannedOn ? `${dayWord(c.plannedOn, today)}${dayWord(c.plannedOn, today) !== dayLabel(c.plannedOn) ? ` · ${dayLabel(c.plannedOn)}` : ""}` : "No day yet"}
          markToConfirm={s?.settings.itinerary === "before_arrival"}
          actions={pickButtons(c)}
        />
      ))}
      <PlanCaseDialog
        open={planning}
        onOpenChange={setPlanning}
        patient={{ id: patientId, label: patientLabel }}
        defaultDay={addDays(today, 1)}
        rooms={s?.settings.rooms ?? []}
        offerMyRole={!!viewer?.isClinician && actions.mode === "live"}
        note={outsideMission ? `This patient isn't on a mission's list. The case goes on ${m.mission?.name ?? "the picked mission"}; you can still plan it.` : null}
        onSubmit={actions.planNew}
      />
    </section>
  );
}
