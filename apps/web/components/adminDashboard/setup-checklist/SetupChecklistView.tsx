// components/adminDashboard/setup-checklist/SetupChecklistView.tsx
//
// "Getting your server ready": shown above the section grid until every step
// is done or an admin hides it (docs/features/admin-first-class-plan.md).
"use client";
import { CheckCircle2, Circle, ExternalLink, RefreshCw, X } from "lucide-react";
import { clinicalDateOr, plural, t } from "@firstline/shared/i18n";
import { Button } from "@/components/ui/button";
import { shown } from "@/lib/i18n/labels";
import type { SetupStep } from "@/lib/admin/setupChecklist";
import { sections } from "../sectionRegistry";
import { useAdminSectionNav } from "../context/AdminSectionNavContext";
import { useSetupChecklist } from "./SetupChecklistViewModel";

function formatDate(iso: string) {
  const d = new Date(iso);
  return clinicalDateOr(d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }), d);
}

function StepRow({
  step,
  onOpen,
  onTick,
  onUntick,
  saving,
}: {
  step: SetupStep;
  onOpen: (step: SetupStep) => void;
  onTick: (step: SetupStep) => void;
  onUntick: (step: SetupStep) => void;
  saving: boolean;
}) {
  const external = step.target.kind === "docs";
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {step.done ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-green-600" aria-label="Done" />
        ) : (
          <Circle className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" aria-label="Not done" />
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className={`font-medium ${step.done ? "text-muted-foreground" : "text-foreground"}`}>{step.title}</span>
          <span className="text-sm text-muted-foreground">{step.detail}</span>
          {step.manual && step.done && step.doneAt && (
            <span className="text-xs text-muted-foreground">
              {step.doneByName
                ? t("Ticked by {name} on {date}.", { name: step.doneByName, date: formatDate(step.doneAt) })
                : t("Ticked on {date}.", { date: formatDate(step.doneAt) })}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-shrink-0 items-center gap-2 pl-8 sm:pl-0">
        {!step.done && (
          <Button variant="outline" size="sm" onClick={() => onOpen(step)}>
            {shown(step.action)}
            {external && <ExternalLink className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />}
          </Button>
        )}
        {step.manual && !step.done && (
          <Button size="sm" onClick={() => onTick(step)} disabled={saving}>
            Mark done
          </Button>
        )}
        {step.manual && step.done && (
          <Button variant="ghost" size="sm" onClick={() => onUntick(step)} disabled={saving}>
            Undo
          </Button>
        )}
      </div>
    </li>
  );
}

export default function SetupChecklistView() {
  const vm = useSetupChecklist();
  const nav = useAdminSectionNav();

  if (vm.isLoading || !vm.data || !vm.data.visible) return null;
  const { doneCount, total } = vm.data;

  const open = (step: SetupStep) => {
    const t = step.target;
    if (t.kind === "section") {
      const section = sections.find((s) => s.id === t.section);
      if (section && nav) nav.selectSection(section);
    } else if (t.kind === "page") {
      window.location.href = t.href;
    } else {
      window.open(t.href, "_blank", "noopener,noreferrer");
    }
  };
  const tick = (step: SetupStep) =>
    vm.act({ action: "tick", step: step.id as "coolify-secured" | "restore-tested" });
  const untick = (step: SetupStep) =>
    vm.act({ action: "untick", step: step.id as "coolify-secured" | "restore-tested" });

  return (
    <section
      aria-labelledby="setup-checklist-title"
      className="mb-8 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="setup-checklist-title" className="text-xl font-semibold text-foreground">
            Getting your server ready
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("{doneCount} of {total} done. Steps tick themselves when Firstline can see they're done.", { doneCount, total })}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => vm.refetch()}
            disabled={vm.isFetching}
            aria-label="Check again"
            title="Check again"
          >
            <RefreshCw className={`h-4 w-4 ${vm.isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => vm.act({ action: "hide" })}
            disabled={vm.isSaving}
            aria-label="Hide the checklist"
            title="Hide the checklist (bring it back from Server Setup)"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div
        className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={doneCount}
        aria-label="Setup progress"
      >
        <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${(doneCount / total) * 100}%` }} />
      </div>

      <ul className="mt-2 divide-y divide-border">
        {vm.todo.map((s) => (
          <StepRow key={s.id} step={s} onOpen={open} onTick={tick} onUntick={untick} saving={vm.isSaving} />
        ))}
        {vm.showDone &&
          vm.done.map((s) => (
            <StepRow key={s.id} step={s} onOpen={open} onTick={tick} onUntick={untick} saving={vm.isSaving} />
          ))}
      </ul>
      {vm.done.length > 0 && (
        <button
          type="button"
          onClick={() => vm.setShowDone(!vm.showDone)}
          className="mt-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {vm.showDone ? t("Hide finished steps") : plural(vm.done.length, { one: "Show # finished step", other: "Show # finished steps" })}
        </button>
      )}
    </section>
  );
}
