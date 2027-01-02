// apps/web/components/anesthesia-settings/ListHistory.tsx
//
// The History under the drug list and under the case templates: what changed, who, when, and
// whether they acted as an admin or as the mission's lead. It is drawn only for a caller the
// server answers (GET /api/anesthesia/list-changes): the state comes in, and `none` draws
// nothing. The words are from @firstline/shared/anesthesia (listHistory.ts).
//
// Also here: what the two editors show when a save was refused.
"use client";

import React, { useState } from "react";
import {
  LISTS_LOCKED_KEPT,
  LIST_CHANGES_MAX,
  LIST_HISTORY_DEMO_NOTE,
  LIST_HISTORY_EMPTY,
  LIST_HISTORY_FAILED,
  LIST_HISTORY_HIDE,
  LIST_HISTORY_NOTE,
  LIST_HISTORY_SHOW,
  LIST_HISTORY_TITLE,
  STALE_SAVE_KEPT,
  byAsWords,
  changesOfList,
  listChangeWords,
  listHistoryCapped,
  staleSaveWords,
  type LeadEditableList,
  type ListSaveRefusal,
} from "@firstline/shared/anesthesia";
import type { ListHistoryState } from "@/components/adminDashboard/sections/beta-features/anesthesia/listsEditor";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/button";
import { t } from "@firstline/shared/i18n";

/** How many lines show before "Show all". */
export const LIST_HISTORY_FIRST = 10;

/** "19 Dec 2026, 14:05" in the browser's own language and zone; "" for a time that cannot be read. */
export function historyWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";
  const date = when.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const time = when.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return `${date}, ${time}`;
}

export interface ListHistoryProps {
  list: LeadEditableList;
  state: ListHistoryState;
  /** On a demo the lines are the seed's samples, and the History says so. */
  demo?: boolean;
  /** Open from the start (tests, and a page that wants it so). */
  defaultOpen?: boolean;
  formatWhen?: (iso: string) => string;
}

export function ListHistory({ list, state, demo = false, defaultOpen = false, formatWhen = historyWhen }: ListHistoryProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [all, setAll] = useState(false);
  if (state.phase === "none") return null;
  const id = `list-history-${list}`;
  const lines = state.phase === "ready" ? changesOfList(state.changes, list) : [];
  const shown = all ? lines : lines.slice(0, LIST_HISTORY_FIRST);
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4" aria-labelledby={`${id}-title`} data-list-history={list} data-history-state={state.phase}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={`${id}-title`} className="text-sm font-semibold text-foreground">
          {state.phase === "ready" ? `${LIST_HISTORY_TITLE} (${lines.length})` : LIST_HISTORY_TITLE}
        </h4>
        <Button type="button" intent="outline" size="sm" aria-expanded={open} aria-controls={`${id}-lines`} onClick={() => setOpen((now) => !now)} data-list-history-toggle>
          {open ? LIST_HISTORY_HIDE : LIST_HISTORY_SHOW}
        </Button>
      </div>
      {open && (
        <div id={`${id}-lines`} className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">{LIST_HISTORY_NOTE}</p>
          {demo && (
            <p className="text-xs text-muted-foreground" data-list-history-demo>
              {LIST_HISTORY_DEMO_NOTE}
            </p>
          )}
          {state.phase === "loading" && <p className="text-sm text-muted-foreground">Loading the history…</p>}
          {state.phase === "failed" && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {LIST_HISTORY_FAILED}
            </p>
          )}
          {state.phase === "ready" && lines.length === 0 && (
            <p className="text-sm text-muted-foreground" data-list-history-empty>
              {LIST_HISTORY_EMPTY}
            </p>
          )}
          {shown.length > 0 && (
            <ol className="flex flex-col divide-y divide-border">
              {shown.map((change) => {
                const words = listChangeWords(change);
                return (
                  <li key={change.id} className="flex flex-col gap-1 py-2" data-list-change={change.change} data-list-change-as={change.byAs}>
                    <span className="text-sm font-medium text-foreground">{words.what}</span>
                    <span className="text-xs text-muted-foreground">
                      {t("{name}, {as} · {when}", { name: change.byName?.trim() || t("Name not kept"), as: byAsWords(change.byAs), when: formatWhen(change.at) })}
                    </span>
                    {words.details.length > 0 && (
                      <ul className="flex flex-col gap-0.5 text-sm text-foreground">
                        {words.details.map((detail) => (
                          <li key={detail} className="break-words">
                            {detail}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
          {lines.length >= LIST_CHANGES_MAX && (
            <p className="text-xs text-muted-foreground" data-list-history-capped>
              {listHistoryCapped(lines.length)}
            </p>
          )}
          {!all && lines.length > shown.length && (
            <div>
              <Button type="button" intent="outline" size="sm" onClick={() => setAll(true)} data-list-history-all>
                {`Show all ${lines.length}`}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * What an editor shows when its last save was refused, and when the editors are locked. The
 * sentences are the server's or the shared file's; nothing here decides anything.
 */
export function ListSaveProblem({
  refusal,
  locked,
  formOpen,
  formatWhen = historyWhen,
}: {
  refusal: ListSaveRefusal | null;
  /** The server's sentence once the right ended; it outlasts the refusal of one save. */
  locked: string | null;
  formOpen: boolean;
  formatWhen?: (iso: string) => string;
}) {
  if (locked !== null) {
    return (
      <Alert variant="destructive" data-list-problem="locked">
        <AlertDescription>
          <span className="block">{locked}</span>
          {formOpen && <span className="block">{LISTS_LOCKED_KEPT}</span>}
        </AlertDescription>
      </Alert>
    );
  }
  if (!refusal || refusal.kind === "locked") return null;
  if (refusal.kind === "stale") {
    return (
      <Alert variant="destructive" data-list-problem="stale">
        <AlertDescription>
          <span className="block">{staleSaveWords(refusal.who, refusal.at ? formatWhen(refusal.at) : null)}</span>
          {formOpen && <span className="block">{STALE_SAVE_KEPT}</span>}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="destructive" data-list-problem={refusal.kind}>
      <AlertDescription>
        {(refusal.kind === "invalid" ? refusal.messages : [refusal.message]).map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </AlertDescription>
    </Alert>
  );
}

export default ListHistory;
