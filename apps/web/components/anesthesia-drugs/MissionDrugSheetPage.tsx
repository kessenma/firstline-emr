// apps/web/components/anesthesia-drugs/MissionDrugSheetPage.tsx
//
// The working half of a mission's drugs sheet page: it loads the sheet, keeps the form of the
// row being changed, and saves. What the caller may do is the server's answer (`may`); this
// file only shows it. A save sends only the parts of the row the person changed, each whole,
// with the time it was typed and the values the form was opened on, so the server can tell
// when someone else changed the same part meanwhile.
//
// Nothing here works anything out of what was typed. While the anesthesia record is off (the
// modules seam) nothing is drawn and nothing is asked.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  samePartValues,
  type DrugSheetResponse,
  type DrugSheetRowView,
  type DrugSheetSaveResponse,
  type SheetFilter,
  type SheetKeepers,
  type SheetPart,
  type SheetPartOutcome,
} from "@firstline/shared/anesthesia";
import { t } from "@firstline/shared/i18n";
import { formatWhen } from "@/components/anesthesia-settings/MissionAnesthesiaSettingsPage";
import { saveSettings } from "@/components/anesthesia-settings/settingsApi";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { SheetApiError, addFromList, loadRowHistory, loadSheet, saveRow, type SheetSaveBody } from "./drugSheetApi";
import { loadMissionDrugs } from "./MissionDrugsButton";
import {
  MissionDrugSheetView,
  partValueWords,
  partWord,
  type RowHistory,
  type SheetDraft,
  type SheetLoad,
  type SheetNotice,
} from "./MissionDrugSheetView";
import { MissionDrugsView, type MissionDrugsState } from "./MissionDrugsView";

export interface MissionDrugSheetPageProps {
  mission: { id: string | null; name: string };
  /** The caller is an admin, as the server's session says: only decides whether part 1 of the page (used, asked for) is asked for. */
  isAdmin: boolean;
}

const draftOf = (row: DrugSheetRowView): SheetDraft => ({
  rowId: row.id,
  name: row.name,
  strength: row.strength ?? "",
  onSite: row.onSite,
  amountNote: row.amountNote ?? "",
  needed: row.needed,
  neededNote: row.neededNote ?? "",
  note: row.note ?? "",
});

const EMPTY_DRAFT: SheetDraft = { rowId: null, name: "", strength: "", onSite: "not_known", amountNote: "", needed: false, neededNote: "", note: "" };

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());

/** The three parts as the form holds them. */
function partsOfDraft(draft: SheetDraft, row: DrugSheetRowView | null) {
  return {
    on_site: { onSite: draft.onSite, amount: row?.amount ?? null, amountNote: orNull(draft.amountNote) },
    needed: { needed: draft.needed, neededAmount: row?.neededAmount ?? null, neededNote: orNull(draft.neededNote) },
    row: { amountUnit: row?.amountUnit ?? null, note: orNull(draft.note) },
  };
}

/** The body of a save: only the parts that differ from the row the form was opened on. */
export function saveBodyOf(draft: SheetDraft, row: DrugSheetRowView | null, typedAt: string): SheetSaveBody | null {
  const parts = partsOfDraft(draft, row);
  const body: SheetSaveBody = row ? { rowId: row.id, add: null } : { rowId: null, add: { drugKey: null, name: draft.name.trim(), strength: orNull(draft.strength) } };
  let changed = !row;
  const blank = { onSite: "not_known", amount: null, amountNote: null, needed: false, neededAmount: null, neededNote: null, amountUnit: null, note: null };
  const before = row ?? blank;
  if (!samePartValues("on_site", parts.on_site, before)) {
    body.onSite = { onSite: parts.on_site.onSite, amountNote: parts.on_site.amountNote, typedAt, seen: row ? { onSite: row.onSite, amountNote: row.amountNote } : null };
    changed = true;
  }
  if (!samePartValues("needed", parts.needed, before)) {
    body.needed = { needed: parts.needed.needed, neededNote: parts.needed.neededNote, typedAt, seen: row ? { needed: row.needed, neededNote: row.neededNote } : null };
    changed = true;
  }
  if (!samePartValues("row", parts.row, before)) {
    body.rest = { note: parts.row.note, typedAt, seen: row ? { note: row.note } : null };
    changed = true;
  }
  return changed ? body : null;
}

/** What a save's answer says in words, part by part. Empty when every part was simply stored. */
export function outcomeLines(outcomes: SheetPartOutcome[], formatWhenFn: (iso: string) => string): string[] {
  const lines: string[] = [];
  for (const o of outcomes) {
    const part: SheetPart = o.part;
    if (o.outcome === "not_kept") {
      lines.push(
        t("{part}: your change was not kept. {name} typed a later one ({value}, {when}). Yours is in the history.", {
          part: partWord(part),
          name: o.stands.byName ?? t("Someone"),
          value: partValueWords(part, o.stands.values),
          when: o.stands.at ? formatWhenFn(o.stands.at) : "",
        }),
      );
    } else if (o.outcome === "saved" && o.replaced) {
      lines.push(
        t("{part}: {name} had changed this while you were typing ({value}, {when}). Yours was typed later and is kept. Theirs is in the history.", {
          part: partWord(part),
          name: o.replaced.byName ?? t("Someone"),
          value: partValueWords(part, o.replaced.values),
          when: o.replaced.at ? formatWhenFn(o.replaced.at) : "",
        }),
      );
    }
  }
  return lines;
}

function problemLines(error: unknown): string[] {
  if (error instanceof SheetApiError) {
    if (error.status === 0) return [t("Could not save. Check the connection and try again: what you typed is still here.")];
    if (error.details.length > 0) return error.details;
    if (error.message) return [error.message];
  }
  return [t("Could not save. What you typed is still here.")];
}

export function MissionDrugSheetPage({ mission, isAdmin }: MissionDrugSheetPageProps) {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  const [load, setLoad] = useState<SheetLoad>({ phase: "loading" });
  const [filter, setFilter] = useState<SheetFilter>("all");
  const [draft, setDraft] = useState<SheetDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<SheetNotice | null>(null);
  const [history, setHistory] = useState<RowHistory | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [used, setUsed] = useState<MissionDrugsState>({ status: "loading" });

  useEffect(() => {
    if (!on) return;
    let live = true;
    setLoad({ phase: "loading" });
    loadSheet(mission.id)
      .then((sheet) => {
        if (live) {
          setLoad({ phase: "ready", sheet });
          setNow(new Date());
        }
      })
      .catch(() => {
        if (live) setLoad({ phase: "failed" });
      });
    return () => {
      live = false;
    };
  }, [on, mission.id, attempt]);

  // Part 1 of the page (what the records say was used, what was asked for) is an admin's read:
  // the route answers nobody else, so nobody else asks it. Only a mission has records to read.
  useEffect(() => {
    if (!on || !isAdmin || !mission.id) return;
    let live = true;
    setUsed({ status: "loading" });
    loadMissionDrugs(mission.id)
      .then((drugs) => {
        if (live) setUsed({ status: "loaded", drugs });
      })
      .catch(() => {
        if (live) setUsed({ status: "failed" });
      });
    return () => {
      live = false;
    };
  }, [on, isAdmin, mission.id]);

  const sheet = load.phase === "ready" ? load.sheet : null;
  const put = useCallback((change: (sheet: DrugSheetResponse) => DrugSheetResponse) => {
    setLoad((was) => (was.phase === "ready" ? { phase: "ready", sheet: change(was.sheet) } : was));
    setNow(new Date());
  }, []);

  const afterSave = useCallback(
    (saved: DrugSheetSaveResponse) => {
      put((was) => {
        const known = was.rows.some((r) => r.id === saved.row.id);
        return { ...was, may: saved.may, rows: known ? was.rows.map((r) => (r.id === saved.row.id ? saved.row : r)) : [...was.rows, saved.row] };
      });
      const lines = outcomeLines(saved.outcomes, formatWhen);
      setNotice(lines.length > 0 ? { rowId: saved.row.id, problem: false, lines } : null);
      setDraft(null);
      setHistory(null);
    },
    [put],
  );

  const onSave = useCallback(async () => {
    if (!sheet || !draft || busy) return;
    const row = draft.rowId ? (sheet.rows.find((r) => r.id === draft.rowId) ?? null) : null;
    if (draft.rowId && !row) return;
    const body = saveBodyOf(draft, row, new Date().toISOString());
    if (!body) {
      setDraft(null);
      return;
    }
    setBusy(true);
    try {
      afterSave(await saveRow(mission.id, body));
    } catch (error) {
      setNotice({ rowId: draft.rowId, problem: true, lines: problemLines(error) });
      // The right ended while the page was open: ask again what the caller may do.
      if (error instanceof SheetApiError && (error.status === 403 || error.status === 404)) setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }, [sheet, draft, busy, mission.id, afterSave]);

  const onFromList = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await addFromList(mission.id);
      put(() => answer.sheet);
      setNotice({
        rowId: null,
        problem: false,
        lines: [answer.added === 0 ? t("Every drug of the list is already on the sheet.") : t("Added from the drug list. Every new row is not known and not needed until someone says so.")],
      });
    } catch (error) {
      setNotice({ rowId: null, problem: true, lines: problemLines(error) });
    } finally {
      setBusy(false);
    }
  }, [busy, mission.id, put]);

  const onKeepers = useCallback(
    async (keepers: SheetKeepers) => {
      if (busy || !sheet || sheet.keepers === keepers) return;
      setBusy(true);
      try {
        await saveSettings(mission.id, { sheetKeepers: keepers });
        // What the caller may do can change with the choice: the sheet is asked again.
        put(() => ({ ...sheet, keepers }));
        setAttempt((n) => n + 1);
        setNotice(null);
      } catch (error) {
        setNotice({ rowId: null, problem: true, lines: error instanceof Error && error.message ? [error.message] : problemLines(error) });
      } finally {
        setBusy(false);
      }
    },
    [busy, sheet, mission.id, put],
  );

  const onHistory = useCallback(
    (rowId: string | null) => {
      if (rowId === null) {
        setHistory(null);
        return;
      }
      setHistory({ rowId, load: "loading" });
      loadRowHistory(mission.id, rowId)
        .then((answer) => setHistory((was) => (was?.rowId === rowId ? { rowId, load: answer } : was)))
        .catch(() => setHistory((was) => (was?.rowId === rowId ? { rowId, load: "failed" } : was)));
      setNow(new Date());
    },
    [mission.id],
  );

  if (!on) return null;
  return (
    <MissionDrugSheetView
      mission={mission}
      load={load}
      filter={filter}
      draft={draft}
      busy={busy}
      notice={notice}
      history={history}
      now={now}
      formatWhen={formatWhen}
      used={isAdmin && mission.id ? <MissionDrugsView missionName={mission.name} state={used} /> : null}
      on={{
        retry: () => setAttempt((n) => n + 1),
        filter: setFilter,
        edit: (rowId) => {
          const row = sheet?.rows.find((r) => r.id === rowId);
          if (row) {
            setDraft(draftOf(row));
            setNotice(null);
          }
        },
        addTyped: () => {
          setDraft(EMPTY_DRAFT);
          setNotice(null);
        },
        change: (patch) => setDraft((was) => (was ? { ...was, ...patch } : was)),
        cancel: () => setDraft(null),
        save: () => void onSave(),
        history: onHistory,
        keepers: (keepers) => void onKeepers(keepers),
        fromList: () => void onFromList(),
      }}
    />
  );
}

export default MissionDrugSheetPage;
