"use client";
// apps/web/components/adminDashboard/sections/server-setup/ServerSetupView.tsx
// Admin dashboard: every setting this server uses, grouped by feature, with
// what is set, what is missing, and live checks. Read-only: settings live in
// the server's environment (Coolify), and secrets only show as a hint.
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type { ConfigSource, FeatureStatus } from "@firstline/shared/server-config";
import { Button } from "@/components/ui/button";
import { useServerSetup, type ServerSetupFilter } from "./ServerSetupViewModel";
import VersionCard from "./VersionCard";
import CoolifyCard from "../../coolify/CoolifyCard";
import DiagnosticReport from "./DiagnosticReport";
import { useSetupChecklist } from "../../setup-checklist/SetupChecklistViewModel";

const DOCS = "https://docs.firstline.care";

const LEVEL_TITLE: Record<FeatureStatus["level"], string> = {
  required: "Required",
  recommended: "Recommended",
  optional: "Optional",
};

const SOURCE_TEXT: Record<ConfigSource, string> = {
  generated: "generated",
  domain: "from your domain",
  fixed: "default",
  you: "you add it",
};

const STATE_BADGE: Record<FeatureStatus["state"], { text: string; className: string }> = {
  ready: { text: "Ready", className: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300" },
  partial: { text: "Half set up", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300" },
  off: { text: "Off", className: "bg-muted text-muted-foreground" },
};

const FILTERS: { id: ServerSetupFilter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "missing", label: "Needs attention" },
  { id: "you", label: "Things you add" },
];

function CheckIcon({ ok }: { ok: boolean | null }) {
  if (ok === true) return <CheckCircle2 className="mt-0.5 h-4 w-4 flex-shrink-0 text-green-600" />;
  if (ok === false) return <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-red-600" />;
  return <CircleDashed className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />;
}

function FeatureRow({ feature }: { feature: FeatureStatus }) {
  const [open, setOpen] = useState(feature.state === "partial");
  const badge = STATE_BADGE[feature.state];
  return (
    <li className="rounded-lg border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-start gap-3 p-3 text-left"
        aria-expanded={open}
      >
        {open ? (
          <ChevronDown className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{feature.label}</span>
            <span className={`rounded px-2 py-0.5 text-xs ${badge.className}`}>{badge.text}</span>
          </div>
          <span className="text-sm text-muted-foreground">{feature.summary}</span>
          {feature.state !== "ready" && feature.id !== "core" && (
            <span className="text-xs text-muted-foreground">When off: {feature.whenOff}</span>
          )}
          {feature.missing.length > 0 && (
            <span className="text-xs text-amber-700 dark:text-amber-400">
              Missing: {feature.missing.join(", ")}
            </span>
          )}
        </div>
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-border p-3">
          <ul className="flex flex-col divide-y divide-border">
            {feature.vars.map((v) => (
              <li key={v.name} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:gap-3">
                <div className="flex min-w-0 items-center gap-2 sm:w-2/5">
                  {v.set ? (
                    <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0 text-green-600" />
                  ) : (
                    <CircleDashed className="h-3.5 w-3.5 flex-shrink-0 text-muted-foreground" />
                  )}
                  <code className="break-all text-xs text-foreground">{v.name}</code>
                  {v.secret && <Lock className="h-3 w-3 flex-shrink-0 text-muted-foreground" aria-label="secret" />}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs">
                  <span className="text-muted-foreground">
                    {v.description}
                    {v.need === "optional" && v.fallback && !v.set ? ` When empty: ${v.fallback}` : ""}
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono text-foreground">
                      {v.set ? v.display : v.need === "required" ? "not set" : "not set (optional)"}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{SOURCE_TEXT[v.source]}</span>
                    {v.buildTime && (
                      <span className="text-muted-foreground">changing it needs a redeploy</span>
                    )}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {feature.docs && (
            <a
              href={`${DOCS}${feature.docs}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              How to set it up <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}
    </li>
  );
}

export default function ServerSetupView({ isDialog: _isDialog }: { isDialog?: boolean }) {
  const vm = useServerSetup();
  const checklist = useSetupChecklist();

  if (vm.isLoading) {
    return (
      <div className="flex items-center gap-2 p-4 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Checking the server…
      </div>
    );
  }
  if (vm.error || !vm.data) {
    return (
      <div className="flex items-center gap-2 p-4 text-red-600 dark:text-red-400">
        <AlertTriangle className="h-4 w-4" /> Couldn&apos;t load the server setup.
      </div>
    );
  }

  const levels: FeatureStatus["level"][] = ["required", "recommended", "optional"];

  return (
    <div className="flex flex-col gap-6 p-1">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Every setting this server uses. They live in the server&apos;s environment: in Coolify, open the
          Firstline resource → Environment Variables, change the value, then redeploy. Secrets only show their
          first and last two characters.
        </p>
        <p className="text-sm text-muted-foreground">
          Day-to-day settings, such as staff accounts, sign-in rules and the staff bot, are changed in the other
          sections of this dashboard and need no redeploy.
        </p>
      </div>

      <CoolifyCard />

      {vm.data.version && <VersionCard version={vm.data.version} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {levels.map((level) => {
          const s = vm.summary[level];
          return (
            <div key={level} className="rounded-lg border border-border p-3">
              <div className="text-xs text-muted-foreground">{LEVEL_TITLE[level]}</div>
              <div className="text-lg font-semibold text-foreground">
                {s.ready} / {s.total}{" "}
                <span className="text-sm font-normal text-muted-foreground">{level === "optional" ? "on" : "ready"}</span>
              </div>
            </div>
          );
        })}
      </div>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-foreground">Checks</h3>
          <Button variant="outline" size="sm" onClick={() => vm.refetch()} disabled={vm.isFetching}>
            <RefreshCw className={`mr-1 h-3.5 w-3.5 ${vm.isFetching ? "animate-spin" : ""}`} /> Check again
          </Button>
        </div>
        <ul className="flex flex-col gap-2">
          {vm.data.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2 text-sm">
              <CheckIcon ok={c.ok} />
              <span>
                <span className="font-medium text-foreground">{c.label}</span>{" "}
                <span className="text-muted-foreground">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter settings">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={vm.filter === f.id}
            onClick={() => vm.setFilter(f.id)}
            className={`rounded-full border px-3 py-1 text-sm ${
              vm.filter === f.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {levels.map((level) => {
        const list = vm.visibleFeatures.filter((f) => f.level === level);
        if (list.length === 0) return null;
        return (
          <section key={level} className="flex flex-col gap-2">
            <h3 className="font-semibold text-foreground">{LEVEL_TITLE[level]}</h3>
            <ul className="flex flex-col gap-2">
              {list.map((f) => (
                <FeatureRow key={f.id} feature={f} />
              ))}
            </ul>
          </section>
        );
      })}
      {vm.visibleFeatures.length === 0 && (
        <p className="text-sm text-muted-foreground">Nothing here: everything required and recommended is set.</p>
      )}

      <section className="flex flex-col gap-3 border-t border-border pt-4" aria-labelledby="help-title">
        <h3 id="help-title" className="font-semibold text-foreground">
          Getting help
        </h3>
        <p className="text-sm text-muted-foreground">
          If something isn&apos;t working, a diagnostic report saves a few rounds of questions. On the server itself, the install command
          with <code className="rounded bg-muted px-1 text-xs">--doctor</code>{" "}
          checks Coolify, the containers, disk and certificates, even
          when this page won&apos;t load.{" "}
          <a
            href={`${DOCS}/self-hosting/running-your-server/#when-something-is-wrong`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary underline underline-offset-4 hover:text-foreground"
          >
            When something is wrong
          </a>
        </p>
        <DiagnosticReport />
        {checklist.data && !checklist.data.visible && (
          <button
            type="button"
            onClick={() => checklist.act({ action: "show" })}
            className="self-start text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {checklist.data.complete
              ? `Show the setup checklist again (all ${checklist.data.total} done)`
              : `Show the setup checklist again (${checklist.data.doneCount} of ${checklist.data.total} done)`}
          </button>
        )}
      </section>
    </div>
  );
}
