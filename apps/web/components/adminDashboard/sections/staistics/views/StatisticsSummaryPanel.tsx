// Docs: https://docs.firstline.care/admin/analytics/
// apps/web/components/adminDashboard/sections/staistics/views/StatisticsSummaryPanel.tsx
//
// The top of the Statistics section, as on the phone's Statistics screen: summary cards, the
// user distribution, users by type, the top 5 clinician specialties and the activity numbers.
// Plain props, no data fetching (StatisticsSummaryView feeds it), so it renders in tests.
"use client";

import React from "react";
import { Download, RefreshCw, ShieldCheck, UserCheck, UserX, Users } from "lucide-react";
import type { SpecialtyBreakdownItem, StatisticsData } from "@firstline/shared/admin";
import { Button } from "@/components/ui/button";
import { accountTabLabel } from "@/lib/admin/accountTabs";

export interface StatisticsSummaryPanelProps {
  summary: StatisticsData | null;
  topSpecialties: SpecialtyBreakdownItem[];
  isLoading: boolean;
  error: string | null;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  onExport?: () => void;
}

interface BarRow {
  label: string;
  value: number;
}

function SummaryCard({ icon: Icon, label, value, tone }: { icon: React.ElementType; label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-4" data-testid="statistics-card">
      <Icon className={`h-5 w-5 ${tone}`} aria-hidden="true" />
      <span className="text-2xl font-semibold text-foreground">{String(value)}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}

/** Horizontal bars with the number written beside each, so nothing relies on colour alone. */
function Bars({ title, rows, testId, empty }: { title: string; rows: BarRow[]; testId: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4" data-testid={testId}>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty ?? "No data yet."}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.label} className="flex items-center gap-3 text-sm">
              <span className="w-40 shrink-0 truncate text-foreground" title={row.label}>
                {row.label}
              </span>
              <span className="h-3 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${Math.round((row.value / max) * 100)}%` }}
                />
              </span>
              <span className="w-10 shrink-0 text-right font-medium tabular-nums text-foreground">
                {String(row.value)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function StatisticsSummaryPanel({
  summary,
  topSpecialties,
  isLoading,
  error,
  isRefreshing = false,
  onRefresh,
  onExport,
}: StatisticsSummaryPanelProps) {
  if (isLoading && !summary) {
    return <p className="text-sm text-muted-foreground">Loading statistics…</p>;
  }
  if (error && !summary) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-destructive">{error}</p>
        {onRefresh ? (
          <Button type="button" intent="outline" size="sm" onClick={onRefresh}>
            Try again
          </Button>
        ) : null}
      </div>
    );
  }
  if (!summary) return null;

  const u = summary.userCounts;
  const a = summary.activityMetrics;
  const updated = new Date(summary.lastUpdated).toLocaleString();

  return (
    <div className="flex flex-col gap-4" data-testid="statistics-summary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{`Updated: ${updated}`}</p>
        <div className="flex gap-2">
          {onRefresh ? (
            <Button type="button" intent="outline" size="sm" onClick={onRefresh} disabled={isRefreshing}>
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
              Refresh
            </Button>
          ) : null}
          {onExport ? (
            <Button type="button" intent="primary" size="sm" onClick={onExport}>
              <Download className="mr-2 h-4 w-4" aria-hidden="true" />
              Export CSV
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <SummaryCard icon={Users} label="Total users" value={u.totalUsers} tone="text-primary" />
        <SummaryCard icon={UserCheck} label="Existing" value={u.existingUsers} tone="text-success" />
        <SummaryCard icon={UserX} label="Denied" value={u.deniedUsers} tone="text-destructive" />
        <SummaryCard icon={ShieldCheck} label="Admins" value={u.adminUsers} tone="text-primary" />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Bars
          title="User distribution"
          testId="statistics-distribution"
          rows={[
            { label: "Existing", value: u.existingUsers },
            { label: "New signups", value: u.newSignups },
            { label: "Denied", value: u.deniedUsers },
            { label: "Admins", value: u.adminUsers },
          ]}
        />
        <Bars
          title="Users by type"
          testId="statistics-by-type"
          rows={[
            { label: accountTabLabel("clinicians"), value: u.doctorCount },
            { label: accountTabLabel("triage"), value: u.triageCount },
          ]}
        />
        <Bars
          title="Top 5 clinician specialties"
          testId="statistics-top-specialties"
          rows={topSpecialties.map((s) => ({ label: s.specialty, value: s.count }))}
          empty="No approved clinicians with a specialty yet."
        />
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4" data-testid="statistics-activity">
          <h3 className="text-base font-semibold text-foreground">Activity</h3>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Medical orders</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{String(a.medicalOrdersCount)}</dd>
            <dt className="text-muted-foreground">Notifications sent</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{String(a.notificationsCount)}</dd>
            <dt className="text-muted-foreground">Signups in the last 7 days</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{String(a.lastWeekSignups)}</dd>
            <dt className="text-muted-foreground">Signups in the last 30 days</dt>
            <dd className="text-right font-medium tabular-nums text-foreground">{String(a.lastMonthSignups)}</dd>
          </dl>
        </div>
      </div>
    </div>
  );
}
