// apps/web/components/anesthesia-drugs/MissionDrugSheetPage.tsx
//
// The working half of a mission's drugs sheet page: it loads the sheet, keeps the form of the
// row being changed, and saves. What the caller may do is the server's answer (`may`); this
// file only shows it. A save sends only the parts of the row the person changed, each whole,
// with the time it was typed and the values the form was opened on, so the server can tell
// when someone else changed the same part meanwhile.
//
// "Add names" (phase DR4) loads three lists of names, keeps what the person ticked, and puts
// each ticked name on the sheet through the same save, one row at a time: the ticks are the
// person's, and no save carries a number. "Print or save the list" is made in the browser from
// the sheet that was read.
//
// Nothing here works anything out of what was typed. While the anesthesia record is off (the
// modules seam) nothing is drawn and nothing is asked.
"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  SHEET_NEEDED_NUMBER_MESSAGE,
  SHEET_NUMBER_MESSAGE,
  SHEET_NUMBER_NEEDS_UNIT_MESSAGE,
  SHEET_ON_SITE_NUMBER_MESSAGE,
  readSheetNumber,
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
import { tickedAfter, tickedNameSave, type Ticked } from "./addNames";
import { DrugReportsPanel } from "./DrugReportsPanel";
import { AddNamesView, type NamesLoad } from "./AddNamesView";
import { SheetApiError, addFromList, loadDrugNames, loadRowHistory, loadSheet, saveRow, type SheetSaveBody } from "./drugSheetApi";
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
import { NeededListPanel } from "./NeededListView";

export interface MissionDrugSheetPageProps {
  mission: { id: string | null; name: string };
  /** The caller is an admin, as the server's session says: only decides whether part 1 of the page (used, asked for) is asked for. */
  isAdmin: boolean;
  /** The font classes of the page, handed to the printed list (app/fonts). */
  printFontClass?: string;
}

/** "Add names" while it is open: the lists, what the person ticked, and the templates they picked. */
interface NamesPanel {
  load: NamesLoad;
  ticked: Ticked;
  templates: ReadonlySet<string>;
  problem: string[] | null;
}

/** The panel as it opens: nothing ticked, no template picked. */
const CLOSED_TICKS: Pick<NamesPanel, "ticked" | "templates" | "problem"> = { ticked: new Map(), templates: new Set(), problem: null };

/** The sheet's rows with one saved row put in its place, or added. */
export function rowsWith(rows: readonly DrugSheetRowView[], saved: DrugSheetRowView): DrugSheetRowView[] {
  return rows.some((r) => r.id === saved.id) ? rows.map((r) => (r.id === saved.id ? saved : r)) : [...rows, saved];
}

const draftOf = (row: DrugSheetRowView): SheetDraft => ({
  rowId: row.id,
  name: row.name,
  strength: row.strength ?? "",
  amountUnit: row.amountUnit ?? "",
  onSite: row.onSite,
  amount: numberText(row.amount),
  amountNote: row.amountNote ?? "",
  needed: row.needed,
  neededAmount: numberText(row.neededAmount),
  neededNote: row.neededNote ?? "",
  note: row.note ?? "",
});

const EMPTY_DRAFT: SheetDraft = { rowId: null, name: "", strength: "", amountUnit: "", onSite: "not_known", amount: "", amountNote: "", needed: false, neededAmount: "", neededNote: "", note: "" };

const orNull = (text: string) => (text.trim() === "" ? null : text.trim());
/** A stored number as the field shows it: its own digits. */
const numberText = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

/** What the form cannot send yet, in the server's own sentences. Empty when it can be sent. */
export function draftProblems(draft: SheetDraft): string[] {
  const problems: string[] = [];
  const amount = readSheetNumber(draft.amount);
  const neededAmount = readSheetNumber(draft.neededAmount);
  if (amount === undefined || neededAmount === undefined) problems.push(SHEET_NUMBER_MESSAGE);
  if ((amount || neededAmount) && draft.amountUnit.trim() === "") problems.push(SHEET_NUMBER_NEEDS_UNIT_MESSAGE);
  if (amount && draft.onSite !== "yes") problems.push(SHEET_ON_SITE_NUMBER_MESSAGE);
  if (neededAmount && !draft.needed) problems.push(SHEET_NEEDED_NUMBER_MESSAGE);
  return problems;
}

/** The three things the form asks before it takes a typed number away. */
export type DraftQuestion = "unit" | "on_site" | "needed";

/** Puts one of the form's questions to the person, in words, and answers yes or no. */
function askThePerson(question: DraftQuestion): boolean {
  if (question === "unit") return window.confirm(t("Changing the unit clears both numbers of this row. The history keeps them. Change the unit?"));
  if (question === "on_site") return window.confirm(t("A number on site goes with Yes only. Clear the number?"));
  return window.confirm(t("A needed number goes with the Needed tick. Clear the number?"));
}

/**
 * The form after one change by the person. Where a change would take a typed number away, the
 * person is asked first (`ask`, by the question's name); a "no" leaves the form as it was (null).
 */
export function draftAfter(draft: SheetDraft, patch: Partial<SheetDraft>, ask: (question: DraftQuestion) => boolean): SheetDraft | null {
  const next = { ...draft, ...patch };
  const numbered = draft.amount.trim() !== "" || draft.neededAmount.trim() !== "";
  // Another unit on a row that has a unit and numbers: both numbers were counted in the old unit.
  // A first unit on a row without one clears nothing: a number typed before its unit stays.
  if (patch.amountUnit !== undefined && draft.amountUnit.trim() !== "" && patch.amountUnit.trim() !== draft.amountUnit.trim() && numbered) {
    if (!ask("unit")) return null;
    next.amount = "";
    next.neededAmount = "";
  }
  // On site away from Yes while it has a number: the number goes with Yes only.
  if (patch.onSite !== undefined && patch.onSite !== "yes" && draft.amount.trim() !== "") {
    if (!ask("on_site")) return null;
    next.amount = "";
  }
  // A needed number is typed for a drug that is needed: the tick goes on, where the person sees it.
  if (patch.neededAmount !== undefined && patch.neededAmount.trim() !== "") next.needed = true;
  // Taking the tick off a row with a needed number: the number goes with the tick.
  if (patch.needed === false && draft.neededAmount.trim() !== "") {
    if (!ask("needed")) return null;
    next.neededAmount = "";
  }
  return next;
}

/** The three parts as the form holds them. A number is sent as the digits that were typed. */
function partsOfDraft(draft: SheetDraft) {
  return {
    on_site: { onSite: draft.onSite, amount: readSheetNumber(draft.amount) ?? null, amountNote: orNull(draft.amountNote) },
    needed: { needed: draft.needed, neededAmount: readSheetNumber(draft.neededAmount) ?? null, neededNote: orNull(draft.neededNote) },
    row: { amountUnit: orNull(draft.amountUnit), note: orNull(draft.note) },
  };
}

/** The body of a save: only the parts that differ from the row the form was opened on. */
export function saveBodyOf(draft: SheetDraft, row: DrugSheetRowView | null, typedAt: string): SheetSaveBody | null {
  const parts = partsOfDraft(draft);
  const unit = parts.row.amountUnit;
  const body: SheetSaveBody = row ? { rowId: row.id, add: null } : { rowId: null, add: { drugKey: null, name: draft.name.trim(), strength: orNull(draft.strength) } };
  let changed = !row;
  const blank = { onSite: "not_known", amount: null, amountNote: null, needed: false, neededAmount: null, neededNote: null, amountUnit: null, note: null };
  const before = row ?? blank;
  if (!samePartValues("on_site", parts.on_site, before)) {
    body.onSite = { ...parts.on_site, unit, typedAt, seen: row ? { onSite: row.onSite, amount: row.amount, amountNote: row.amountNote } : null };
    changed = true;
  }
  if (!samePartValues("needed", parts.needed, before)) {
    body.needed = { ...parts.needed, unit, typedAt, seen: row ? { needed: row.needed, neededAmount: row.neededAmount, neededNote: row.neededNote } : null };
    changed = true;
  }
  if (!samePartValues("row", parts.row, before)) {
    body.rest = { ...parts.row, typedAt, seen: row ? { amountUnit: row.amountUnit, note: row.note } : null };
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
    } else if (o.outcome === "unit_changed") {
      lines.push(
        o.unit
          ? t("{part}: the unit of this row is now {unit}. Your number was not stored. Type it again in that unit. What you typed is in the history.", { part: partWord(part), unit: o.unit })
          : t("{part}: this row has no unit any more. Your number was not stored. What you typed is in the history.", { part: partWord(part) }),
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

export function MissionDrugSheetPage({ mission, isAdmin, printFontClass }: MissionDrugSheetPageProps) {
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
  const [names, setNames] = useState<NamesPanel | null>(null);
  const [namesAttempt, setNamesAttempt] = useState(0);
  /** The moment "Print or save the list" was opened, while it is open. */
  const [listAt, setListAt] = useState<Date | null>(null);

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
  // What the server's answer says: only someone who keeps the sheet is drawn "Add names".
  const canKeep = sheet?.may.includes("keep") === true;

  // The names to tick are asked for when the panel opens, and again when the person asks. The
  // route answers only the people who keep the sheet, so nobody else asks it.
  const namesOpen = names !== null;
  useEffect(() => {
    if (!on || !namesOpen || !canKeep) return;
    let live = true;
    setNames((was) => (was ? { ...was, load: { phase: "loading" } } : was));
    loadDrugNames(mission.id)
      .then((answer) => {
        if (live) setNames((was) => (was ? { ...was, load: { phase: "ready", names: answer } } : was));
      })
      .catch((error) => {
        if (!live) return;
        setNames((was) => (was ? { ...was, load: { phase: "failed" } } : was));
        // The right ended while the page was open: ask again what the caller may do.
        if (error instanceof SheetApiError && (error.status === 403 || error.status === 404)) setAttempt((n) => n + 1);
      });
    return () => {
      live = false;
    };
  }, [on, namesOpen, canKeep, mission.id, namesAttempt]);
  const put = useCallback((change: (sheet: DrugSheetResponse) => DrugSheetResponse) => {
    setLoad((was) => (was.phase === "ready" ? { phase: "ready", sheet: change(was.sheet) } : was));
    setNow(new Date());
  }, []);

  const afterSave = useCallback(
    (saved: DrugSheetSaveResponse) => {
      put((was) => ({ ...was, may: saved.may, rows: rowsWith(was.rows, saved.row) }));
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
    const problems = draftProblems(draft);
    if (problems.length > 0) {
      setNotice({ rowId: draft.rowId, problem: true, lines: problems });
      return;
    }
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

  // Every ticked name goes through the sheet's own save, one row at a time, in the order it was
  // ticked. A name that is stored leaves the ticks; when a save is refused the rest stay ticked.
  const onSaveNames = useCallback(async () => {
    if (!sheet || !names || busy || names.ticked.size === 0) return;
    setBusy(true);
    let rows: readonly DrugSheetRowView[] = sheet.rows;
    let left: Ticked = names.ticked;
    try {
      for (const offer of names.ticked.values()) {
        const body = tickedNameSave(offer, rows, new Date().toISOString());
        if (body) {
          const saved = await saveRow(mission.id, body);
          rows = rowsWith(rows, saved.row);
          put((was) => ({ ...was, may: saved.may, rows: rowsWith(was.rows, saved.row) }));
        }
        left = tickedAfter(left, offer, false);
      }
      setNames(null);
      setNotice({ rowId: null, problem: false, lines: [t("The ticked names are on the sheet as needed. No number was filled in.")] });
      // The rows again in the server's own order (by name).
      loadSheet(mission.id)
        .then((fresh) => put(() => fresh))
        .catch(() => undefined);
    } catch (error) {
      setNames((was) => (was ? { ...was, ticked: left, problem: [t("Not every ticked name was saved. The names that are still ticked were not."), ...problemLines(error)] } : was));
      // The sheet or the right changed while the panel was open: ask again how it stands.
      setAttempt((n) => n + 1);
    } finally {
      setBusy(false);
    }
  }, [sheet, names, busy, mission.id, put]);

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
      used={isAdmin && mission.id ? <MissionDrugsView missionId={mission.id} missionName={mission.name} state={used} /> : null}
      // Handed to the view only for someone who keeps the sheet: nobody else is drawn the button.
      names={!canKeep ? undefined : {
        open: () => {
          setNames((was) => was ?? { load: { phase: "loading" }, ...CLOSED_TICKS });
          setDraft(null);
          setNotice(null);
        },
        panel:
          names && sheet ? (
            <AddNamesView
              load={names.load}
              rows={sheet.rows}
              ticked={names.ticked}
              templates={names.templates}
              busy={busy}
              problem={names.problem}
              on={{
                retry: () => setNamesAttempt((n) => n + 1),
                tick: (offer, ticked) => setNames((was) => (was ? { ...was, ticked: tickedAfter(was.ticked, offer, ticked), problem: null } : was)),
                pickTemplate: (key, picked) =>
                  setNames((was) => {
                    if (!was) return was;
                    const templates = new Set(was.templates);
                    if (picked) templates.add(key);
                    else templates.delete(key);
                    return { ...was, templates };
                  }),
                save: () => void onSaveNames(),
                cancel: () => setNames(null),
              }}
            />
          ) : null,
      }}
      // "Ask the clinic": only for someone who keeps the sheet. A taken line changed the sheet, so it is read again.
      reports={
        !canKeep ? undefined : (
          <DrugReportsPanel
            mission={mission}
            formatWhen={formatWhen}
            onSheetChanged={() => {
              loadSheet(mission.id)
                .then((fresh) => put(() => fresh))
                .catch(() => undefined);
            }}
          />
        )
      }
      packing={{
        open: () => setListAt((was) => (was ? null : new Date())),
        list: listAt && sheet ? <NeededListPanel mission={mission} rows={sheet.rows} now={listAt} formatWhen={formatWhen} fontClass={printFontClass} onClose={() => setListAt(null)} /> : null,
      }}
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
        change: (patch) => {
          if (!draft) return;
          const next = draftAfter(draft, patch, askThePerson);
          if (next) setDraft(next);
        },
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
