// apps/web/components/adminDashboard/sections/chart-access/ChartAccessRecordView.tsx
//
// Admin: the record of chart access (who opened which chart, when, from the web or a phone,
// and the reasons for 24-hour looks). Filter by person, patient and date, export as CSV, and
// choose how long the record is kept. Rules: @firstline/shared/care-team chart-access-record.ts.
"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Download, Smartphone, Monitor, X } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  CHART_ACCESS_ACTIONS,
  CHART_ACCESS_ACTION_LABELS,
  CHART_ACCESS_NOTE_ACTIONS,
  CHART_ACCESS_RETENTION_CHOICES,
  lookTimeLeft,
  type ChartAccessAction,
  type ChartAccessRecordRow,
} from "@firstline/shared/care-team";
import { useChartAccessRecordViewModel, type AdminLook } from "./ChartAccessRecordViewModel";

const ANY = "__any";

function personLabel(p: { name: string | null; email: string | null; id: string }) {
  return p.name || p.email || `Account ${p.id.slice(0, 8)}`;
}

function actionVariant(action: ChartAccessAction): "default" | "secondary" | "destructive" | "outline" {
  if (action === "look") return "default";
  if (action === "delete" || action === "look-ended") return "destructive";
  if (action === "export") return "secondary";
  return "outline";
}

export default function ChartAccessRecordView() {
  const vm = useChartAccessRecordViewModel();
  const { filters, setFilters } = vm;
  const [ending, setEnding] = useState<{ id: string; reason: string } | null>(null);

  // A plain function, not a component: the reason input must keep its focus while typing.
  const lookRow = (look: AdminLook) => (
    <tr key={look.id} className="border-b border-border align-top">
      <td className="py-2 pr-3 text-sm">{personLabel(look.user)}</td>
      <td className="py-2 pr-3 text-sm">
        {look.patient.displayName}
        <div className="text-xs text-muted-foreground font-mono">{look.patient.id.slice(0, 8)}</div>
      </td>
      <td className="py-2 pr-3 text-sm max-w-[24rem] break-words">{look.reason}</td>
      <td className="py-2 pr-3 text-sm whitespace-nowrap">{lookTimeLeft(look.endsAt)}</td>
      <td className="py-2 text-sm">
        {ending?.id === look.id ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-56">
              <Input
                aria-label="Why the look ends early"
                placeholder="Reason (optional)"
                value={ending.reason}
                onChange={(e) => setEnding({ id: look.id, reason: e.target.value })}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={vm.endingLook}
              onClick={() =>
                void vm
                  .endLook({ lookId: look.id, reason: ending.reason })
                  .then(() => setEnding(null))
                  .catch(() => undefined)
              }
            >
              End now
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEnding(null)}>
              Keep
            </Button>
          </div>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setEnding({ id: look.id, reason: "" })}>
            End early
          </Button>
        )}
      </td>
    </tr>
  );
  const filtered =
    !!filters.userId || !!filters.patientId || !!filters.patient || !!filters.from || !!filters.to || !!filters.action;

  const Row = ({ r }: { r: ChartAccessRecordRow }) => (
    <tr className="border-b border-border align-top">
      <td className="py-2 pr-3 whitespace-nowrap text-sm">
        {format(new Date(r.occurredAt), "d MMM yyyy, HH:mm")}
      </td>
      <td className="py-2 pr-3 text-sm">
        <button
          type="button"
          className="text-left hover:underline"
          title="Show only this person"
          onClick={() => setFilters({ userId: r.user.id })}
        >
          {personLabel(r.user)}
        </button>
        {r.user.name && r.user.email && (
          <div className="text-xs text-muted-foreground">{r.user.email}</div>
        )}
      </td>
      <td className="py-2 pr-3 text-sm">
        <button
          type="button"
          className="text-left hover:underline"
          title="Show only this patient"
          onClick={() => setFilters({ patientId: r.patient.id, patient: "" })}
        >
          {r.patient.displayName ?? "Deleted patient"}
        </button>
        <div className="text-xs text-muted-foreground font-mono">{r.patient.id.slice(0, 8)}</div>
      </td>
      <td className="py-2 pr-3 text-sm">
        <Badge variant={actionVariant(r.action)}>{CHART_ACCESS_ACTION_LABELS[r.action] ?? r.action}</Badge>
        {r.reason && (
          <div className="mt-1 text-xs text-muted-foreground max-w-[28rem] break-words">
            {CHART_ACCESS_NOTE_ACTIONS.includes(r.action) ? r.reason : `Reason: ${r.reason}`}
          </div>
        )}
      </td>
      <td className="py-2 text-sm text-muted-foreground whitespace-nowrap">
        <span className="inline-flex items-center gap-1">
          {r.source === "phone" ? <Smartphone className="h-3.5 w-3.5" /> : <Monitor className="h-3.5 w-3.5" />}
          {r.source === "phone" ? "Phone" : "Web"}
        </span>
      </td>
    </tr>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Every chart opened on the web or in the phone app, every export, and every 24-hour look
        (with the reason given). Phones send their opens when they are online; opens made
        offline arrive when the phone reconnects. The record can&apos;t be changed.
      </p>

      {/* 24-hour looks running now */}
      <div className="space-y-2">
        <h3 className="text-sm font-semibold">24-hour looks running now</h3>
        {vm.looksError ? (
          <p className="text-sm text-destructive">{vm.looksError}</p>
        ) : vm.looks.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody is looking at a chart outside their care team right now.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Person</th>
                  <th className="py-2 pr-3 font-medium">Patient</th>
                  <th className="py-2 pr-3 font-medium">Reason</th>
                  <th className="py-2 pr-3 font-medium">Time left</th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {vm.looks.map((look) => lookRow(look))}
              </tbody>
            </table>
          </div>
        )}
        {vm.endLookError && <p className="text-sm text-destructive">{vm.endLookError}</p>}
      </div>

      <h3 className="text-sm font-semibold pt-2">The record</h3>
      {/* Filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <label className="text-xs text-muted-foreground" htmlFor="ca-person">Person</label>
          <Select
            value={filters.userId || ANY}
            onValueChange={(v) => setFilters({ userId: v === ANY ? "" : v })}
          >
            <SelectTrigger id="ca-person" className="h-9">
              <SelectValue placeholder="Everyone" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Everyone</SelectItem>
              {vm.people.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {personLabel(p)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="w-56">
          <label className="text-xs text-muted-foreground" htmlFor="ca-patient">Patient name</label>
          <Input
            id="ca-patient"
            value={filters.patient}
            placeholder={filters.patientId ? `Patient ${filters.patientId.slice(0, 8)}` : "Any patient"}
            onChange={(e) => setFilters({ patient: e.target.value, patientId: "" })}
          />
        </div>
        <div className="w-40">
          <label className="text-xs text-muted-foreground" htmlFor="ca-from">From</label>
          <Input id="ca-from" type="date" value={filters.from} onChange={(e) => setFilters({ from: e.target.value })} />
        </div>
        <div className="w-40">
          <label className="text-xs text-muted-foreground" htmlFor="ca-to">To</label>
          <Input id="ca-to" type="date" value={filters.to} onChange={(e) => setFilters({ to: e.target.value })} />
        </div>
        <div className="w-52">
          <label className="text-xs text-muted-foreground" htmlFor="ca-action">What</label>
          <Select
            value={filters.action || ANY}
            onValueChange={(v) => setFilters({ action: v === ANY ? "" : (v as ChartAccessAction) })}
          >
            <SelectTrigger id="ca-action" className="h-9">
              <SelectValue placeholder="Anything" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Anything</SelectItem>
              {CHART_ACCESS_ACTIONS.map((a) => (
                <SelectItem key={a} value={a}>
                  {CHART_ACCESS_ACTION_LABELS[a]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {filtered && (
          <Button type="button" variant="ghost" size="sm" onClick={vm.clearFilters}>
            <X className="h-4 w-4 mr-1" />
            Clear
          </Button>
        )}
        <a
          href={vm.exportUrl}
          className={`${buttonVariants({ variant: "outline", size: "sm" })} text-sm ml-auto`}
          download
        >
          <Download className="h-4 w-4 mr-1" />
          Export CSV
        </a>
      </div>

      {/* Rows */}
      {vm.error ? (
        <p className="text-sm text-destructive">{vm.error}</p>
      ) : vm.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : vm.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {filtered ? "Nothing matches these filters." : "No chart has been opened since the record started."}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="py-2 pr-3 font-medium">When</th>
                <th className="py-2 pr-3 font-medium">Person</th>
                <th className="py-2 pr-3 font-medium">Patient</th>
                <th className="py-2 pr-3 font-medium">What</th>
                <th className="py-2 font-medium">From</th>
              </tr>
            </thead>
            <tbody>
              {vm.rows.map((r) => (
                <Row key={r.id} r={r} />
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between pt-3">
            <span className="text-xs text-muted-foreground">{`${vm.total} ${vm.total === 1 ? "entry" : "entries"}`}</span>
            {vm.totalPages > 1 && (
              <Pagination currentPage={vm.page} totalPages={vm.totalPages} onPageChange={vm.setPage} />
            )}
          </div>
        </div>
      )}

      {/* Retention */}
      <div className="border-t border-border pt-4 flex flex-wrap items-center gap-3">
        <span className="text-sm">Keep the record for</span>
        <div className="w-36">
          <Select
            value={vm.retentionDays ? String(vm.retentionDays) : undefined}
            onValueChange={(v) => void vm.setRetention(Number(v)).catch(() => undefined)}
            disabled={vm.savingRetention || vm.retentionDays === null}
          >
            <SelectTrigger className="h-9" aria-label="How long the record is kept">
              <SelectValue placeholder="…" />
            </SelectTrigger>
            <SelectContent>
              {CHART_ACCESS_RETENTION_CHOICES.map((c) => (
                <SelectItem key={c.days} value={String(c.days)}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground">
          Older entries are removed for good once a day.
        </span>
        {vm.retentionError && <span className="text-xs text-destructive">{vm.retentionError}</span>}
      </div>
    </div>
  );
}
