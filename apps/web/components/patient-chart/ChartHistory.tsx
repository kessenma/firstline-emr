// apps/web/components/patient-chart/ChartHistory.tsx
"use client";
// The chart's History (patient portal D13): who changed the patient's details or a list item,
// when, through what, and each field before and after, newest first, for staff and patient
// changes alike (GET /api/patient/{id}/chart-changes). Also the "From patient" mark, shown
// where the newest change was the patient's own.
//
// ChartChangesProvider loads the patient's changes once (the list sections and the details
// block read the newest actor from it); a History dialog loads its own rows when it opens.
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { History as HistoryIcon } from "lucide-react";
import { useSession } from "next-auth/react";
import { accountTypeWord } from "@firstline/shared/patient";
import type { ChartChangeActor, ChartChangeRow } from "@firstline/shared/patient-portal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  actionText,
  actorText,
  fieldChangeText,
  newestActors,
} from "@/lib/patient/chartChangeText";

/** A row as the route answers it: the shared shape plus the staff member's account type now. */
export type ChartHistoryRow = ChartChangeRow & { actorRole?: string | null };

const changesUrl = (patientId: string, target?: string) =>
  `/api/patient/${encodeURIComponent(patientId)}/chart-changes` +
  (target ? `?target=${encodeURIComponent(target)}` : "");

async function fetchChanges(patientId: string, target?: string): Promise<ChartHistoryRow[]> {
  const res = await fetch(changesUrl(patientId, target), { credentials: "include", cache: "no-store" });
  if (!res.ok) throw new Error("Couldn't load the history");
  const data = (await res.json()) as { changes?: ChartHistoryRow[] };
  return Array.isArray(data?.changes) ? data.changes : [];
}

// ---------------------------------------------------------------------------------------------
// The newest actor per item, for "From patient"
// ---------------------------------------------------------------------------------------------

interface ChartChangesValue {
  /** Who made the newest change, per list item id and "patient" (the details block). */
  newest: Map<string, ChartChangeActor>;
  refresh: () => Promise<void>;
}

const ChartChangesContext = createContext<ChartChangesValue | null>(null);

export function ChartChangesProvider({
  patientId,
  children,
}: {
  patientId: string;
  children: ReactNode;
}) {
  const [newest, setNewest] = useState<Map<string, ChartChangeActor>>(() => new Map());

  const refresh = useCallback(async () => {
    if (!patientId) return;
    try {
      setNewest(newestActors(await fetchChanges(patientId)));
    } catch {
      // The mark is a hint; the chart works without it.
    }
  }, [patientId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ newest, refresh }), [newest, refresh]);
  return <ChartChangesContext.Provider value={value}>{children}</ChartChangesContext.Provider>;
}

/** Null outside a chart (e.g. a preview without the provider). */
export function useOptionalChartChanges(): ChartChangesValue | null {
  return useContext(ChartChangesContext);
}

/** "From patient", when the newest change of this item (or of the details) was the patient's. */
export function FromPatientChip({ historyKey }: { historyKey: string }) {
  const changes = useOptionalChartChanges();
  if (changes?.newest.get(historyKey) !== "patient") return null;
  return (
    <Badge
      variant="outline"
      className="whitespace-nowrap border-primary/40 text-xs font-normal text-primary"
      title="The patient made the latest change to this"
    >
      From patient
    </Badge>
  );
}

// ---------------------------------------------------------------------------------------------
// The list of changes
// ---------------------------------------------------------------------------------------------

function whenText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The changes, newest first (as given). */
export function ChartHistoryList({ rows }: { rows: readonly ChartHistoryRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No changes recorded yet.</p>;
  }
  return (
    <ol className="flex flex-col gap-3" data-chart-history>
      {rows.map((row) => {
        const roleWord = row.actorRole ? accountTypeWord(row.actorRole) : null;
        return (
          <li key={row.id} className="flex flex-col gap-1 rounded-md border border-border bg-background p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-foreground">
                {actorText({ actor: row.actor, actorName: row.actorName, roleWord, via: row.via })}
              </span>
              <time dateTime={row.occurredAt} className="text-xs text-muted-foreground">
                {whenText(row.occurredAt)}
              </time>
            </div>
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {actionText(row.action)}
            </span>
            <ul className="flex flex-col gap-0.5">
              {row.changes.map((change) => (
                <li key={change.field} className="text-sm break-words text-foreground">
                  {fieldChangeText(change)}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

// ---------------------------------------------------------------------------------------------
// The History link and its dialog
// ---------------------------------------------------------------------------------------------

/**
 * "History" for one list item (`target` = its id) or the details block (`target` = "patient"):
 * opens a dialog with that target's changes, loaded when it opens.
 */
export function ChartHistoryButton({
  patientId,
  target,
  title,
  className,
}: {
  patientId: string;
  target: string;
  /** The dialog's title, e.g. "History of Penicillin". */
  title: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { data: session } = useSession();
  const isAdmin = !!session?.user?.isAdmin;
  const [rows, setRows] = useState<ChartHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !patientId) return;
    let cancelled = false;
    setRows(null);
    setError(null);
    fetchChanges(patientId, target)
      .then((r) => !cancelled && setRows(r))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : "Couldn't load the history"));
    return () => {
      cancelled = true;
    };
  }, [open, patientId, target]);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={className}
        onClick={() => setOpen(true)}
        disabled={!patientId}
      >
        <HistoryIcon className="mr-1 h-3.5 w-3.5" aria-hidden />
        History
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              Every change, newest first: who made it, when, and each field before and after. Staff
              changes from the web and the phone app and the patient&apos;s own changes are listed
              alike.
            </DialogDescription>
          </DialogHeader>
          {isAdmin && (
            <a
              className="text-sm underline underline-offset-2"
              href={`/admin?patientId=${encodeURIComponent(patientId)}#chart-access-record`}
            >
              Who opened this chart: Chart Access Record
            </a>
          )}
          <div className="max-h-[60vh] overflow-y-auto pr-1">
            {error ? (
              <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
            ) : rows === null ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : (
              <ChartHistoryList rows={rows} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
