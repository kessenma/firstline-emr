"use client";
// apps/web/components/my-cases/AssistantPanel.tsx
//
// The scheduling assistant's settings on the Theatre list (Q35, Q36, Q40, Q41; Q33 day times):
// which rules Suggest a plan and Order this day follow and how much each counts, where people
// come from, spread or fill, the plan from clearing, the specialty default minutes, and the
// day's start and end. Planners and admins open it; admins save (contract: PUT /settings).

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import {
  ASSISTANT_RULES,
  ASSISTANT_RULE_WEIGHT,
  type AssistantRuleId,
  type CaseSettings,
  type PackingMode,
  type PeopleMode,
} from "@firstline/shared/my-cases";
import { Button, IconButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { useToast } from "@/components/hooks/useToast";
import { cn } from "@/lib/utils";
import { MedGemmaButton } from "../medgemma/MedGemmaButton";
import * as api from "./casesApi";
import { t } from "@firstline/shared/i18n";

export const RULE_WORDS: Record<AssistantRuleId, { label: string; help: string }> = {
  complexEarly: { label: "Complex cases early", help: "Cases of 2 hours or more go to the first days, while the whole team is there." },
  keepStandby: { label: "One standby a day", help: "A patient who doesn't fit waits on a day as standby, done if time allows." },
  day1OlderFirst: { label: "Day 1: older child first", help: "On day 1 each room starts with an older, larger child." },
  youngestFirst: { label: "Youngest first", help: "Then the youngest first, because of fasting." },
  balanceSurgeons: { label: "Share between surgeons", help: "Among surgeons of one specialty, the one with the fewest planned minutes." },
};

type Form = Pick<CaseSettings, "assistantRules" | "peopleMode" | "packing" | "fillTargetPercent" | "useClearingPlan" | "specialtyMinutes" | "dayStart" | "dayEnd">;

const formOf = (s: CaseSettings): Form => ({
  assistantRules: s.assistantRules,
  peopleMode: s.peopleMode,
  packing: s.packing,
  fillTargetPercent: s.fillTargetPercent,
  useClearingPlan: s.useClearingPlan,
  specialtyMinutes: s.specialtyMinutes,
  dayStart: s.dayStart,
  dayEnd: s.dayEnd,
});

const WEIGHTS = Array.from({ length: ASSISTANT_RULE_WEIGHT.max - ASSISTANT_RULE_WEIGHT.min + 1 }, (_, i) => String(ASSISTANT_RULE_WEIGHT.min + i));

function Row({ label, help, htmlFor, stacked, children }: { label: string; help: string; htmlFor?: string; stacked?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-b border-border py-3 last:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={htmlFor} className={cn("text-sm font-medium", stacked && "basis-full")}>
          {label}
        </Label>
        {children}
      </div>
      <p className="text-caption text-muted-foreground">{help}</p>
    </div>
  );
}

export function AssistantPanel({
  open,
  onOpenChange,
  missionId,
  settings,
  canEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  missionId: string | null;
  settings: CaseSettings;
  /** Admins save; planners read (contract: PUT /settings is admins only). */
  canEdit: boolean;
}) {
  const { setToast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>(() => formOf(settings));
  const [minutesRows, setMinutesRows] = useState<Array<{ name: string; minutes: string }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(formOf(settings));
    setMinutesRows(Object.entries(settings.specialtyMinutes).map(([name, m]) => ({ name, minutes: String(m) })));
  }, [open, settings]);

  const setRule = (id: AssistantRuleId, patch: Partial<{ on: boolean; weight: number }>) =>
    setForm((f) => ({ ...f, assistantRules: { ...f.assistantRules, [id]: { ...f.assistantRules[id], ...patch } } }));

  const badTarget = !Number.isInteger(form.fillTargetPercent) || form.fillTargetPercent < 50 || form.fillTargetPercent > 100;
  const badDay = !form.dayStart || !form.dayEnd || form.dayStart >= form.dayEnd;
  const cleanMinutes = Object.fromEntries(
    minutesRows.filter((r) => r.name.trim() && Number.isInteger(Number(r.minutes)) && Number(r.minutes) >= 1 && Number(r.minutes) <= 1440).map((r) => [r.name.trim(), Number(r.minutes)]),
  );
  const badMinutes = minutesRows.some((r) => (r.name.trim() || r.minutes.trim()) && !(r.name.trim() in cleanMinutes));

  const save = async () => {
    setBusy(true);
    try {
      await api.putSettings({ missionId, ...form, specialtyMinutes: cleanMinutes });
      await qc.invalidateQueries({ queryKey: ["case-settings"] });
      setToast({ title: "Scheduling assistant saved", variant: "success" });
      onOpenChange(false);
    } catch (e) {
      setToast({ title: "Not saved", description: e instanceof Error ? e.message : "Try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const off = !canEdit;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Scheduling assistant</SheetTitle>
          <SheetDescription>How Suggest a plan and Order this day place cases. Suggestions go into the draft; nothing is published by them.</SheetDescription>
        </SheetHeader>
        {off && <p className="rounded-md border border-border bg-muted p-2 text-caption text-foreground">Only an admin can change these settings. You can still suggest and order with them.</p>}

        <section aria-label="Rules" className="flex flex-col">
          <h3 className="text-sm font-semibold">Rules</h3>
          {ASSISTANT_RULES.map((id) => (
            <Row key={id} label={RULE_WORDS[id].label} help={RULE_WORDS[id].help} htmlFor={`rule-${id}`} stacked>
              <div className="flex items-center gap-3">
                <ToggleGroup
                  label={t("{rule}: weight", { rule: RULE_WORDS[id].label })}
                  value={String(form.assistantRules[id].weight)}
                  onValueChange={(v) => !off && form.assistantRules[id].on && setRule(id, { weight: Number(v) })}
                  options={WEIGHTS.map((w) => ({ value: w, label: w, disabled: off || !form.assistantRules[id].on }))}
                />
                <Switch id={`rule-${id}`} checked={form.assistantRules[id].on} disabled={off} onCheckedChange={(on) => setRule(id, { on })} aria-label={RULE_WORDS[id].label} />
              </div>
            </Row>
          ))}
          <p className="pt-1 text-caption text-muted-foreground">Weight 1 counts little, 5 counts most, where rules pull against each other.</p>
        </section>

        <section aria-label="Placing" className="flex flex-col">
          <h3 className="text-sm font-semibold">Placing</h3>
          <Row label="People" help="Room teams: empty places take the room's team. By load: a surgeon of the patient's specialty with the fewest minutes.">
            <ToggleGroup<PeopleMode>
              label="People"
              value={form.peopleMode}
              onValueChange={(v) => !off && setForm((f) => ({ ...f, peopleMode: v }))}
              options={[
                { value: "room_teams", label: "Room teams", disabled: off },
                { value: "by_load", label: "By load", disabled: off },
              ]}
            />
          </Row>
          <Row label="Packing" help="Spread fills each room-day up to the target first. Fill uses the first days first." htmlFor="fill-target">
            <div className="flex items-center gap-2">
              <ToggleGroup<PackingMode>
                label="Packing"
                value={form.packing}
                onValueChange={(v) => !off && setForm((f) => ({ ...f, packing: v }))}
                options={[
                  { value: "spread", label: "Spread", disabled: off },
                  { value: "fill", label: "Fill", disabled: off },
                ]}
              />
              {form.packing === "spread" && (
                <div className="flex w-24 items-center gap-1">
                  <Input
                    id="fill-target"
                    type="number"
                    min={50}
                    max={100}
                    disabled={off}
                    value={String(form.fillTargetPercent)}
                    aria-label="Fill target in percent"
                    aria-invalid={badTarget || undefined}
                    onChange={(e) => setForm((f) => ({ ...f, fillTargetPercent: Number(e.target.value) }))}
                  />
                  <span className="text-sm text-muted-foreground">%</span>
                </div>
              )}
            </div>
          </Row>
          <Row label="Use the plan from clearing" help="The operation and minutes written when the patient was cleared." htmlFor="use-clearing">
            <Switch id="use-clearing" checked={form.useClearingPlan} disabled={off} onCheckedChange={(v) => setForm((f) => ({ ...f, useClearingPlan: v }))} />
          </Row>
          <Row label="Theatre day" help="When the first case starts and the last one ends, in mission time." htmlFor="day-start">
            <div className="flex items-center gap-2">
              <div className="w-28">
                <Input id="day-start" type="time" disabled={off} value={form.dayStart} aria-label="Day starts" onChange={(e) => setForm((f) => ({ ...f, dayStart: e.target.value }))} />
              </div>
              <span className="text-sm text-muted-foreground">to</span>
              <div className="w-28">
                <Input type="time" disabled={off} value={form.dayEnd} aria-label="Day ends" aria-invalid={badDay || undefined} onChange={(e) => setForm((f) => ({ ...f, dayEnd: e.target.value }))} />
              </div>
            </div>
          </Row>
          {badDay && <p className="text-caption text-red-700 dark:text-red-400">The day must start before it ends.</p>}
        </section>

        <section aria-label="Specialty default minutes" className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Specialty default minutes</h3>
          <p className="text-caption text-muted-foreground">Used when a case has no planned minutes and no finished case of its operation yet; else 60.</p>
          {minutesRows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  value={r.name}
                  disabled={off}
                  placeholder="Specialty"
                  aria-label={t("Specialty {number}", { number: i + 1 })}
                  onChange={(e) => setMinutesRows((rows) => rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                />
              </div>
              <div className="w-24">
                <Input
                  type="number"
                  min={1}
                  max={1440}
                  value={r.minutes}
                  disabled={off}
                  placeholder="min"
                  aria-label={t("Minutes for specialty {number}", { number: i + 1 })}
                  onChange={(e) => setMinutesRows((rows) => rows.map((x, j) => (j === i ? { ...x, minutes: e.target.value } : x)))}
                />
              </div>
              {!off && <IconButton type="button" size="icon-sm" label={t("Remove specialty {number}", { number: i + 1 })} icon={<Trash2 className="h-4 w-4" />} onClick={() => setMinutesRows((rows) => rows.filter((_, j) => j !== i))} />}
            </div>
          ))}
          {badMinutes && <p className="text-caption text-red-700 dark:text-red-400">Each row needs a specialty and whole minutes from 1 to 1440.</p>}
          {!off && (
            <div>
              <Button type="button" intent="outline" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setMinutesRows((rows) => [...rows, { name: "", minutes: "" }])}>
                Add a specialty
              </Button>
            </div>
          )}
        </section>

        <section aria-label="MedGemma" className="flex flex-col gap-1">
          <MedGemmaButton label="Explain this plan" />
        </section>

        <div className="mt-auto flex justify-end gap-2 pt-2">
          <Button type="button" intent="outline" onClick={() => onOpenChange(false)}>
            {off ? "Close" : "Cancel"}
          </Button>
          {!off && (
            <Button type="button" intent="primary" loading={busy} disabled={badTarget || badDay || badMinutes} onClick={() => void save()}>
              Save
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
