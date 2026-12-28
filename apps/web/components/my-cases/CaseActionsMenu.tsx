// apps/web/components/my-cases/CaseActionsMenu.tsx
"use client";
//
// The "…" menu on a case row. It offers only what the shared rule allows this person on this
// mission (useCaseActions.can), and says which items go into the draft.

import type React from "react";
import { MoreHorizontal } from "lucide-react";
import {
  ANESTHESIA_ROLES,
  CALL_GAPS,
  type AssignmentRole,
  type CaseListItem,
  type CaseSettingsResponse,
} from "@firstline/shared/my-cases";
import { IconButton } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { GAP_WORDS, ROLE_WORDS, askedAssignments, liveAssignments, myAsk, myRoles } from "./caseListView";
import type { CaseActions } from "./useCaseActions";

export interface RowDialogs {
  edit: (c: CaseListItem) => void;
  cancel: (c: CaseListItem) => void;
  addPerson: (c: CaseListItem) => void;
  start: (c: CaseListItem) => void;
}

const PICK_ROLES: AssignmentRole[] = ["surgeon", "assistant", "anesthesia_provider", "nurse"];

export function CaseActionsMenu({
  c,
  actions,
  viewerId,
  settings,
  dialogs,
}: {
  c: CaseListItem;
  actions: CaseActions;
  viewerId: string | null;
  settings: CaseSettingsResponse | null | undefined;
  dialogs: RowDialogs;
}) {
  const planned = c.status === "planned" && !c.cancelledAt;
  const mine = myRoles(c, viewerId);
  const asked = myAsk(c, viewerId);
  const onIt = mine.length > 0 || !!asked;
  const style = settings?.settings.style ?? "pick_own";
  const askWord = style === "picks_need_ok" ? "Ask to be on it as" : "Put me on as";
  const draftNote = (action: Parameters<CaseActions["viaDraft"]>[0], role?: AssignmentRole) =>
    actions.viaDraft(action, c, role ? { role } : {}) ? " (draft)" : "";
  const items: React.ReactNode[] = [];

  if (planned && !onIt && actions.can("put_me_on", c)) {
    items.push(<DropdownMenuLabel key="pick-label">{askWord}</DropdownMenuLabel>);
    for (const r of PICK_ROLES) {
      items.push(
        <DropdownMenuItem key={`pick-${r}`} onSelect={() => void actions.putMeOn(c, r)}>
          {ROLE_WORDS[r]}
        </DropdownMenuItem>,
      );
    }
    items.push(<DropdownMenuSeparator key="pick-sep" />);
  }
  if (planned && onIt) {
    items.push(
      <DropdownMenuItem key="off" onSelect={() => void actions.takeMeOff(c)}>
        {asked && mine.length === 0 ? "Withdraw my ask" : "Take me off"}
      </DropdownMenuItem>,
    );
  }
  for (const call of c.openCalls) {
    const needed = call.gap === "anesthesia" ? ANESTHESIA_ROLES : [call.gap as AssignmentRole];
    if (planned && !onIt && needed.length && actions.can("answer_call", c, { gap: call.gap })) {
      items.push(
        <DropdownMenuItem key={`answer-${call.id}`} onSelect={() => void actions.answer(call)}>
          {`I can take it (${GAP_WORDS[call.gap]})`}
        </DropdownMenuItem>,
      );
    }
  }
  if (planned && (actions.can("assign_other", c, { role: "surgeon" }) || actions.can("assign_other", c, { role: "anesthesia_provider" }))) {
    items.push(
      <DropdownMenuItem key="add" onSelect={() => dialogs.addPerson(c)}>
        {`Put someone on…${draftNote("assign_other", "surgeon")}`}
      </DropdownMenuItem>,
    );
  }
  if (planned) {
    for (const a of askedAssignments(c)) {
      if (actions.can("accept", c, { role: a.role })) {
        items.push(
          <DropdownMenuItem key={`accept-${a.id}`} onSelect={() => actions.accept(c, a)}>
            {`Accept ${a.name} (${ROLE_WORDS[a.role]}) (draft)`}
          </DropdownMenuItem>,
        );
      }
    }
    for (const a of [...liveAssignments(c), ...askedAssignments(c)]) {
      if (a.userId && a.userId === viewerId) continue;
      if (actions.can("remove_other", c, { role: a.role })) {
        items.push(
          <DropdownMenuItem key={`rm-${a.id}`} onSelect={() => void actions.removePerson(c, a)}>
            {`Take ${a.name} off${draftNote("remove_other", a.role)}`}
          </DropdownMenuItem>,
        );
      }
    }
  }
  if (planned && actions.can("arrange", c)) {
    items.push(<DropdownMenuSeparator key="arr-sep" />);
    items.push(
      <DropdownMenuItem key="edit" onSelect={() => dialogs.edit(c)}>
        {`Change day, room, order…${draftNote("arrange")}`}
      </DropdownMenuItem>,
    );
    items.push(
      <DropdownMenuItem key="standby" onSelect={() => void actions.arrange(c, { standby: !c.standby })}>
        {`${c.standby ? "Take off standby" : "Make standby"}${draftNote("arrange")}`}
      </DropdownMenuItem>,
    );
  }
  if (planned && !c.confirmedAt && actions.can("confirm", c)) {
    items.push(
      <DropdownMenuItem key="confirm" onSelect={() => void actions.confirm(c)}>
        Confirm (seen the patient)
      </DropdownMenuItem>,
    );
  }
  if (planned) {
    for (const gap of CALL_GAPS) {
      if (gap === "assistant" && !c.gaps.includes("assistant")) continue;
      if (!c.gaps.includes(gap) && gap !== "assistant") continue;
      if (c.openCalls.some((k) => k.gap === gap)) continue;
      if (!actions.can("call", c, { gap })) continue;
      items.push(
        <DropdownMenuItem key={`call-${gap}`} onSelect={() => void actions.call(c, gap)}>
          {`Ask who can take this (${GAP_WORDS[gap]})`}
        </DropdownMenuItem>,
      );
    }
    for (const call of c.openCalls) {
      if (actions.can("close_call", c, { sentCall: call.sentById === viewerId })) {
        items.push(
          <DropdownMenuItem key={`close-${call.id}`} onSelect={() => void actions.closeCall(call)}>
            {`Close the call for ${GAP_WORDS[call.gap]}`}
          </DropdownMenuItem>,
        );
      }
    }
  }
  if (planned && actions.can("start", c)) {
    items.push(
      <DropdownMenuItem key="start" onSelect={() => dialogs.start(c)}>
        Start the case
      </DropdownMenuItem>,
    );
  }
  if (planned && actions.can("cancel", c)) {
    items.push(<DropdownMenuSeparator key="cancel-sep" />);
    items.push(
      <DropdownMenuItem key="cancel" className="text-red-700 dark:text-red-400" onSelect={() => dialogs.cancel(c)}>
        {`Cancel the case…${draftNote("cancel")}`}
      </DropdownMenuItem>,
    );
  }
  if (items.length === 0) return null;
  return (
    // Not modal: several items open a dialog, and a modal menu closing under an opening dialog
    // can leave the page unclickable (pointer-events stuck on the body).
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <IconButton type="button" label={`Actions for ${c.patient.initials}, ${c.operation}`} icon={<MoreHorizontal />} size="icon-sm" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[70vh] overflow-y-auto">
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
