// apps/web/components/patient-chart/visits/VisitsSectionView.tsx
"use client";
// The chart's Visits section: visits newest first; open one to see its vitals, lab results,
// notes and prescriptions. Doctors and triage nurses add visits, vitals and labs, edit them and
// remove them (entered in error, with confirmation).
import { t } from "@firstline/shared/i18n";
import { VISIT_CONTEXT, shown } from "@/lib/i18n/labels";
import React from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  HeartPulse,
  Pencil,
  Plus,
  Trash2,
  Video,
} from "lucide-react";
import { NOTE_TYPE_LABELS, type NoteBase } from "@firstline/shared/patient";
import type { EncounterSummary, ObservationRow } from "@firstline/shared/visits";
import type { RxOrder } from "@firstline/shared/medications";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RESTORE_WINDOW_MINUTES, VITAL_SIGNS } from "@firstline/shared/visits";
import { usePatientDashboard } from "../PatientViewModelContext";
import { useVisitsSection, type VisitsSectionModel } from "./VisitsSectionViewModel";
import { VisitFormView } from "./VisitFormView";
import { UndoBanner, undoUntil } from "./UndoBanner";
import { LabsFormView, VitalsFormView } from "./MeasureFormView";
import { MeasureValue } from "@/components/units/MeasureValue";
import { ClinicalRow } from "@/components/i18n/ClinicalRow";
import { Clinical, T } from "@firstline/shared/i18n/react";
import { MeasureEntryField } from "@/components/units/MeasureEntryField";
import {
  CLASS_LABELS,
  STATUS_LABELS,
  formatNumber,
  formatObservationValue,
  formatVisitDate,
  isMeasureVital,
  isObservationOutsideRange,
  sortLabs,
  sortVitals,
  unitLabel,
  visitBmi,
  visitCountsLine,
  vitalKeyOf,
  vitalsSummaryParts,
} from "./visitsHelpers";

type RxWithVisit = RxOrder & { encounterId?: string | null };

function statusVariant(status: string): "default" | "secondary" | "outline" {
  if (status === "in_progress") return "default";
  if (status === "finished") return "secondary";
  return "outline";
}

function ObservationLine({ obs, vm }: { obs: ObservationRow; vm: VisitsSectionModel }) {
  const busy = vm.busyId === obs.id;
  const flag = isObservationOutsideRange(obs);
  const editing = vm.editing?.obs.id === obs.id;

  if (editing && vm.editing) {
    const d = vm.editing.draft;
    const key = vitalKeyOf(obs);
    const def = key ? VITAL_SIGNS[key] : undefined;
    return (
      <li>
        <form
          aria-label={t("Edit {name}", { name: shown(obs.text) })}
          className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            void vm.submitEditObs();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-32 text-sm font-medium">{shown(obs.text)}</span>
            {key === "blood_pressure" ? (
              <ClinicalRow className="flex flex-wrap items-center gap-2">
                <div className="w-24">
                  <Input aria-label="Systolic" inputMode="decimal" value={d.systolic} autoFocus onChange={(e) => vm.setEditDraft({ ...d, systolic: e.target.value })} />
                </div>
                <span className="text-muted-foreground">/</span>
                <div className="w-24">
                  <Input aria-label="Diastolic" inputMode="decimal" value={d.diastolic} onChange={(e) => vm.setEditDraft({ ...d, diastolic: e.target.value })} />
                </div>
                <span className="text-sm text-muted-foreground">mmHg</span>
              </ClinicalRow>
            ) : isMeasureVital(key) ? (
              <MeasureEntryField
                id={`edit-${obs.id}`}
                label={shown(obs.text)}
                kind={key}
                entry={d}
                autoFocus
                onChange={(next) => vm.setEditDraft({ ...d, ...next, previous: next.previous })}
              />
            ) : (
              <ClinicalRow className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <div className={obs.valueText != null && obs.valueNum == null ? "min-w-[12rem] flex-1" : "w-28"}>
                  <Input aria-label={t("{name} value", { name: shown(obs.text) })} value={d.value} autoFocus onChange={(e) => vm.setEditDraft({ ...d, value: e.target.value })} />
                </div>
                {def && def.units.length > 1 ? (
                  <div className="w-20">
                    <Select value={d.unit} onValueChange={(unit) => vm.setEditDraft({ ...d, unit })}>
                      <SelectTrigger aria-label={t("{name} unit", { name: shown(obs.text) })}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {def.units.map((u) => (
                          <SelectItem key={u.ucum} value={u.ucum}>
                            {u.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  obs.unit && <span className="text-sm text-muted-foreground">{unitLabel(obs.unit)}</span>
                )}
              </ClinicalRow>
            )}
          </div>
          {vm.formError && (
            <p role="alert" className="text-sm text-destructive">
              {vm.formError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={vm.cancelEditObs} disabled={vm.saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={vm.saving}>
              {vm.saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background px-3 py-2">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="w-32 text-sm text-muted-foreground">{shown(obs.text)}</span>
        <span className={`font-medium tabular-nums ${flag ? "text-warning-text" : "text-foreground"}`}>
          {isMeasureVital(vitalKeyOf(obs)) && obs.valueNum != null ? (
            <MeasureValue value={obs.valueNum} unit={obs.unit} system={vm.unitSystem} fallback={formatObservationValue(obs)} />
          ) : (
            <Clinical>{formatObservationValue(obs)}</Clinical>
          )}
        </span>
        {flag && (
          <span className="flex items-center gap-1 text-xs text-warning-text">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
            outside the usual range
          </span>
        )}
        {obs.referenceRangeText && (
          <span className="text-xs text-muted-foreground tabular-nums">{`Range ${obs.referenceRangeText}`}</span>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">
          {[formatVisitDate(obs.effectiveAt), obs.recordedByName].filter(Boolean).join(" · ")}
        </span>
      </div>
      {vm.canEdit && (
        <div className="flex shrink-0 gap-1">
          <Button type="button" variant="ghost" size="sm" onClick={() => vm.startEditObs(obs)} disabled={busy} aria-label={t("Edit {name}", { name: shown(obs.text) })}>
            <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden />
            Edit
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => vm.askRemoveObs(obs)}
            disabled={busy}
            aria-label={t("Remove {name}", { name: shown(obs.text) })}
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden />
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

function noteSummary(note: NoteBase): string {
  const c = note.content as Record<string, unknown> | null;
  if (!c) return "";
  const pick = (k: string) => (typeof c[k] === "string" ? (c[k] as string) : "");
  const text =
    pick("procedureName") || pick("subjective") || pick("noteField") || pick("assessment") || pick("summary") || "";
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

function VisitDetail({
  visit,
  vm,
  notes,
  rxOrders,
}: {
  visit: EncounterSummary;
  vm: VisitsSectionModel;
  notes: NoteBase[];
  rxOrders: RxWithVisit[];
}) {
  const rows = vm.observationsBy.get(visit.id) ?? [];
  const vitals = sortVitals(rows);
  const labs = sortLabs(rows);
  const bmi = visitBmi(visit.id, rows);
  const visitNotes = notes.filter((n) => n.encounterId === visit.id);
  const visitRx = rxOrders.filter((rx) => rx.encounterId === visit.id);

  return (
    <div className="flex flex-col gap-4 border-t border-border px-3 pb-3 pt-3">
      {visit.note && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{visit.note}</p>}

      {vm.canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => vm.startVitals(visit.id)}>
            <HeartPulse className="mr-1 h-4 w-4" aria-hidden />
            Add vitals
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => vm.startLabs(visit.id)}>
            <FlaskConical className="mr-1 h-4 w-4" aria-hidden />
            Add lab results
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => vm.startEditVisit(visit)}>
            <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden />
            Edit visit
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            onClick={() => vm.askRemoveVisit(visit)}
            disabled={vm.busyId === visit.id}
          >
            <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden />
            Remove visit
          </Button>
        </div>
      )}

      {vm.visitForm?.mode === "edit" && vm.visitForm.id === visit.id && (
        <VisitFormView
          mode="edit"
          draft={vm.visitForm.draft}
          onChange={vm.setVisitDraft}
          onSubmit={() => void vm.submitVisit()}
          onCancel={vm.cancelVisitForm}
          saving={vm.saving}
          error={vm.formError}
        />
      )}
      {vm.vitalsForm && vm.vitalsForm.anchor === visit.id && (
        <VitalsFormView
          form={vm.vitalsForm}
          onChange={vm.setVitalsForm}
          onSubmit={() => vm.vitalsForm && void vm.submitMeasure(vm.vitalsForm)}
          onCancel={vm.cancelMeasure}
          choosable={vm.choosable}
          dayVisit={vm.dayVisit}
          saving={vm.saving}
          error={vm.formError}
        />
      )}
      {vm.labsForm && vm.labsForm.anchor === visit.id && (
        <LabsFormView
          form={vm.labsForm}
          onChange={vm.setLabsForm}
          onSubmit={() => vm.labsForm && void vm.submitMeasure(vm.labsForm)}
          onCancel={vm.cancelMeasure}
          choosable={vm.choosable}
          dayVisit={vm.dayVisit}
          saving={vm.saving}
          error={vm.formError}
        />
      )}

      <section aria-label="Vitals" className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Vitals</h4>
        {vitals.length === 0 ? (
          <p className="text-sm text-muted-foreground">No vitals recorded in this visit.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {vitals.map((o) => (
              <ObservationLine key={o.id} obs={o} vm={vm} />
            ))}
            {bmi != null && (
              <li className="flex flex-wrap items-baseline gap-x-3 px-3 py-1">
                <span className="w-32 text-sm text-muted-foreground">BMI</span>
                <span className="font-medium">
                  <Clinical>{`${formatNumber(bmi)} kg/m²`}</Clinical>
                </span>
                <span className="text-xs text-muted-foreground">worked out from this visit&apos;s height and weight</span>
              </li>
            )}
          </ul>
        )}
      </section>

      <section aria-label="Lab results" className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Lab results</h4>
        {labs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No lab results in this visit.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {labs.map((o) => (
              <ObservationLine key={o.id} obs={o} vm={vm} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Notes in this visit" className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Notes</h4>
        {visitNotes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes tied to this visit.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {visitNotes.map((n) => (
              <li key={n.id} className="flex flex-col gap-0.5 rounded-md border border-border bg-background px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{NOTE_TYPE_LABELS[n.noteType] ?? n.noteType}</span>
                  {n.draft && (
                    <Badge variant="outline" className="text-xs">
                      Draft
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {[n.date ? formatVisitDate(new Date(n.date).toISOString()) : null, n.authorName].filter(Boolean).join(" · ")}
                  </span>
                </div>
                {noteSummary(n) && <span className="text-sm text-muted-foreground break-words">{noteSummary(n)}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Prescriptions in this visit" className="flex flex-col gap-2">
        <h4 className="text-sm font-semibold">Prescriptions</h4>
        {visitRx.length === 0 ? (
          <p className="text-sm text-muted-foreground">No prescriptions tied to this visit.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {visitRx.map((rx) => (
              <li key={rx.id} className="flex flex-col gap-0.5 rounded-md border border-border bg-background px-3 py-2 text-sm">
                <span className="text-xs text-muted-foreground">
                  {[rx.prescribedDate ? formatVisitDate(new Date(rx.prescribedDate).toISOString(), false) : null, rx.prescribingDr].filter(Boolean).join(" · ")}
                </span>
                <span>
                  <Clinical>
                    {(rx.prescriptions ?? [])
                      .map((p) => [p.medication, p.dosage, p.frequency].filter(Boolean).join(" "))
                      .join("; ")}
                  </Clinical>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function VisitRow({
  visit,
  vm,
  noteCount,
  rxCount,
}: {
  visit: EncounterSummary;
  vm: VisitsSectionModel;
  noteCount: number;
  rxCount: number;
}) {
  const rows = vm.observationsBy.get(visit.id) ?? [];
  const vitals = vitalsSummaryParts(rows, vm.unitSystem);
  const labCount = rows.filter((r) => r.category === "laboratory").length;
  const open = vm.openVisitId === visit.id;
  const headingId = `visit-${visit.id}`;
  return (
    <li id={`visit-row-${visit.id}`} className="rounded-md border border-border bg-background" aria-labelledby={headingId}>
      <button
        type="button"
        className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-accent/40"
        aria-expanded={open}
        onClick={() => vm.toggleOpen(visit.id)}
      >
        {open ? (
          <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        ) : (
          <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span id={headingId} className="font-medium text-foreground tabular-nums">
              {formatVisitDate(visit.startAt)}
            </span>
            <Badge variant="outline" className="gap-1 text-xs font-normal">
              {visit.class === "VR" && <Video className="h-3 w-3" aria-hidden />}
              {shown(CLASS_LABELS[visit.class] ?? visit.class, VISIT_CONTEXT)}
            </Badge>
            <Badge variant={statusVariant(visit.status)} className="text-xs font-normal">
              {shown(STATUS_LABELS[visit.status] ?? visit.status, VISIT_CONTEXT)}
            </Badge>
            {visit.reasonText && <span className="break-words text-sm text-foreground">{visit.reasonText}</span>}
          </div>
          <span className="text-sm text-muted-foreground tabular-nums">
            {visit.recordedByName ? (
              <>
                <bdi>{visit.recordedByName}</bdi>
                {" · "}
              </>
            ) : null}
            {vitals.map((part) => (
              <React.Fragment key={part.key}>
                {`${part.label} `}
                <Clinical oneLine>{part.value}</Clinical>
                {" · "}
              </React.Fragment>
            ))}
            {vitals.length === 0 ? "No vitals · " : null}
            {visitCountsLine({ labCount, noteCount, rxCount })}
          </span>
        </div>
      </button>
    </li>
  );
}

export function VisitsSectionView() {
  const vm = useVisitsSection();
  // The value in the box that asks before a result is removed.
  const removeObsValue = vm.pendingRemoveObs ? formatObservationValue(vm.pendingRemoveObs, vm.unitSystem) : "";
  const { notes, draftNotes, rxOrders } = usePatientDashboard();
  const allNotes = React.useMemo(() => [...notes, ...draftNotes], [notes, draftNotes]);

  // Scroll a visit asked for from elsewhere (a call, a note) into view.
  React.useEffect(() => {
    if (!vm.focus) return;
    const el = document.getElementById(`visit-row-${vm.focus.visitId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [vm.focus, vm.encounters.length]);

  const noteCountFor = (v: EncounterSummary) => {
    const fromNotes = allNotes.filter((n) => n.encounterId === v.id).length;
    return Math.max(fromNotes, v.noteIds.length);
  };

  // A form opened from the header stays there whichever visit is picked in it.
  const topForm = (form: { anchor: string } | null) =>
    form !== null && (form.anchor === "top" || !vm.encounters.some((e) => e.id === form.anchor));

  return (
    <section aria-labelledby="visits-heading" className="flex flex-col gap-3 p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="visits-heading" className="text-lg font-semibold">
          {t("Visits")}
          {vm.encounters.length > 0 && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">{`(${vm.encounters.length})`}</span>
          )}
        </h3>
        {vm.canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => vm.startVitals()}>
              <HeartPulse className="mr-1 h-4 w-4" aria-hidden />
              Add vitals
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => vm.startLabs()}>
              <FlaskConical className="mr-1 h-4 w-4" aria-hidden />
              Add lab results
            </Button>
            <Button type="button" size="sm" onClick={vm.startAddVisit}>
              <Plus className="mr-1 h-4 w-4" aria-hidden />
              New visit
            </Button>
          </div>
        )}
      </div>

      {vm.visitForm?.mode === "add" && (
        <VisitFormView
          mode="add"
          draft={vm.visitForm.draft}
          onChange={vm.setVisitDraft}
          onSubmit={() => void vm.submitVisit()}
          onCancel={vm.cancelVisitForm}
          saving={vm.saving}
          error={vm.formError}
        />
      )}
      {vm.vitalsForm && topForm(vm.vitalsForm) && (
        <VitalsFormView
          form={vm.vitalsForm}
          onChange={vm.setVitalsForm}
          onSubmit={() => vm.vitalsForm && void vm.submitMeasure(vm.vitalsForm)}
          onCancel={vm.cancelMeasure}
          choosable={vm.choosable}
          dayVisit={vm.dayVisit}
          saving={vm.saving}
          error={vm.formError}
        />
      )}
      {vm.labsForm && topForm(vm.labsForm) && (
        <LabsFormView
          form={vm.labsForm}
          onChange={vm.setLabsForm}
          onSubmit={() => vm.labsForm && void vm.submitMeasure(vm.labsForm)}
          onCancel={vm.cancelMeasure}
          choosable={vm.choosable}
          dayVisit={vm.dayVisit}
          saving={vm.saving}
          error={vm.formError}
        />
      )}

      {vm.loadError && <p className="text-sm text-destructive">{vm.loadError}</p>}

      {vm.undo && (
        <UndoBanner
          testId={vm.undo.kind === "visit" ? "visit-undo" : "reading-undo"}
          text={
            vm.undo.kind === "visit"
              ? t("Visit of {when} removed, with its vitals and lab results. You can undo this until {until}.", {
                  when: formatVisitDate(vm.undo.when),
                  until: undoUntil(vm.undo.deadline),
                })
              : t("{name} of {when} removed. You can undo this until {until}.", {
                  name: vm.undo.label,
                  when: formatVisitDate(vm.undo.when),
                  until: undoUntil(vm.undo.deadline),
                })
          }
          onDismiss={vm.dismissUndo}
          onUndo={() => void vm.undoRemove()}
          busy={vm.busyId === vm.undo.id}
        />
      )}

      {vm.loading && vm.encounters.length === 0 ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : vm.encounters.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No visits yet. Vitals saved without a visit start one for the day.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {vm.encounters.map((v) => (
            <React.Fragment key={v.id}>
              <VisitRow
                visit={v}
                vm={vm}
                noteCount={noteCountFor(v)}
                rxCount={(rxOrders as RxWithVisit[]).filter((rx) => rx.encounterId === v.id).length}
              />
              {vm.openVisitId === v.id && (
                <li className="-mt-2 rounded-b-md border border-t-0 border-border bg-background">
                  <VisitDetail visit={v} vm={vm} notes={allNotes} rxOrders={rxOrders as RxWithVisit[]} />
                </li>
              )}
            </React.Fragment>
          ))}
        </ul>
      )}

      {vm.unfiledObservations.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-semibold">Results without a visit</h4>
          <ul className="flex flex-col gap-1.5">
            {vm.unfiledObservations.map((o) => (
              <ObservationLine key={o.id} obs={o} vm={vm} />
            ))}
          </ul>
        </div>
      )}

      <Dialog open={vm.pendingRemoveObs !== null} onOpenChange={(open) => !open && vm.cancelRemoveObs()}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{vm.pendingRemoveObs ? t("Remove {name}?", { name: shown(vm.pendingRemoveObs.text) }) : t("Remove this result?")}</DialogTitle>
            <DialogDescription>
              {vm.pendingRemoveObs ? (
                <T>
                  <Clinical>{removeObsValue}</Clinical> will be marked as entered in error and leave the chart. You can undo this for {RESTORE_WINDOW_MINUTES} minutes.
                </T>
              ) : (
                ""
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={vm.cancelRemoveObs}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void vm.confirmRemoveObs()}
              disabled={vm.pendingRemoveObs !== null && vm.busyId === vm.pendingRemoveObs.id}
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={vm.pendingRemoveVisit !== null} onOpenChange={(open) => !open && vm.cancelRemoveVisit()}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Remove this visit?</DialogTitle>
            <DialogDescription>
              {vm.pendingRemoveVisit
                ? t("The visit of {when} will be marked as entered in error, together with its vitals and lab results. Notes and prescriptions stay on the chart. You can undo this for {minutes} minutes.", {
                    when: formatVisitDate(vm.pendingRemoveVisit.startAt),
                    minutes: RESTORE_WINDOW_MINUTES,
                  })
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={vm.cancelRemoveVisit}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void vm.confirmRemoveVisit()}
              disabled={vm.pendingRemoveVisit !== null && vm.busyId === vm.pendingRemoveVisit.id}
            >
              Remove visit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default VisitsSectionView;
