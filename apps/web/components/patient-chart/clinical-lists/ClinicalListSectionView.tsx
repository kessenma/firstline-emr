// apps/web/components/patient-chart/clinical-lists/ClinicalListSectionView.tsx
"use client";
// One chart list (Problems, Surgeries, Family history, Allergies or Medicines).
import React, { useState } from "react";
import {
  isNoKnownAllergies,
  type ListItemKind,
  type ListItemRow,
} from "@firstline/shared/clinical";
import {
  Ban,
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  useClinicalListSection,
  type ClinicalListSectionModel,
} from "./ClinicalListSectionViewModel";
import { ListItemFormView } from "./ListItemFormView";
import { detailLine, displayCode, sourceLabel } from "./clinicalListsHelpers";
import { useClinicalLists } from "./ClinicalListsContext";
import { ChartHistoryButton, FromPatientChip } from "../ChartHistory";

function ItemRow({
  item,
  vm,
}: {
  item: ListItemRow;
  vm: ClinicalListSectionModel;
}) {
  const { patientId } = useClinicalLists();
  const nka = isNoKnownAllergies(item);
  const code = displayCode(item);
  const details = detailLine(item);
  const label = sourceLabel(item.source);
  const busy = vm.busyId === item.id;

  if (vm.editingId === item.id) {
    return (
      <li>
        <ListItemFormView
          kind={item.kind}
          mode="edit"
          draft={vm.editDraft}
          onChange={vm.setEditDraft}
          onSubmit={vm.submitEdit}
          onCancel={vm.cancelEdit}
          saving={vm.saving}
          error={vm.formError}
        />
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-background p-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {nka && <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />}
          <span
            className={`font-medium break-words ${item.status === "inactive" ? "text-muted-foreground" : "text-foreground"}`}
          >
            {item.text}
          </span>
          {code && (
            <Badge
              variant="outline"
              className="font-mono text-xs"
              title={item.codeDisplay ?? undefined}
            >
              {code}
            </Badge>
          )}
          {label && (
            <Badge variant="secondary" className="text-xs font-normal">
              {label}
            </Badge>
          )}
          {/* The newest change was the patient's (chart change record). A row the patient added
              already says so through its source label above. */}
          {item.source !== "patient" && <FromPatientChip historyKey={item.id} />}
        </div>
        {details && (
          <span className="text-sm text-muted-foreground">{details}</span>
        )}
        {item.note && (
          <span className="text-sm text-muted-foreground break-words">
            {item.note}
          </span>
        )}
      </div>
      {/* Wraps onto a second line in a narrow column instead of squeezing the entry. */}
      <div className="flex flex-wrap gap-1 sm:max-w-[60%] sm:justify-end">
        <ChartHistoryButton
          patientId={patientId}
          target={item.id}
          title={`History of ${item.text}`}
        />
        {!nka && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => vm.startEdit(item)}
            disabled={busy}
          >
            <Pencil className="mr-1 h-3.5 w-3.5" aria-hidden />
            Edit
          </Button>
        )}
        {/* "No known allergies" can't come back while a real allergy is active. */}
        {!(
          nka &&
          item.status === "inactive" &&
          (vm.allergies?.realActive.length ?? 0) > 0
        ) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => vm.toggleActive(item)}
            disabled={busy}
          >
            {item.status === "inactive" ? (
              <>
                <RotateCcw className="mr-1 h-3.5 w-3.5" aria-hidden />
                {vm.copy.markActive}
              </>
            ) : (
              <>
                <Ban className="mr-1 h-3.5 w-3.5" aria-hidden />
                {vm.copy.markInactive}
              </>
            )}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => vm.askRemove(item)}
          disabled={busy}
        >
          <Trash2 className="mr-1 h-3.5 w-3.5" aria-hidden />
          Remove
        </Button>
      </div>
    </li>
  );
}

export function ClinicalListSectionView({ kind }: { kind: ListItemKind }) {
  const vm = useClinicalListSection(kind);
  const { copy, active, inactive, allergies } = vm;
  // Previous medicines are always shown; other kinds fold their inactive rows away.
  const [showInactive, setShowInactive] = useState(kind === "medication");
  const addDisabled =
    kind === "allergy" && allergies !== null && !allergies.canAddAllergy;
  const headingId = `clinical-list-${kind}`;

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-lg font-semibold">
          {copy.title}
          {active.length > 0 && (
            <span className="ml-2 text-sm font-normal text-muted-foreground">{`(${active.length})`}</span>
          )}
        </h3>
        <div className="flex flex-wrap gap-2">
          {kind === "allergy" && allergies?.canRecordNka && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={vm.recordNoKnownAllergies}
              disabled={vm.saving}
            >
              <ShieldCheck className="mr-1 h-4 w-4" aria-hidden />
              No known allergies
            </Button>
          )}
          {!vm.adding && (
            <Button
              type="button"
              size="sm"
              onClick={vm.startAdd}
              disabled={addDisabled}
            >
              <Plus className="mr-1 h-4 w-4" aria-hidden />
              {`Add ${copy.noun}`}
            </Button>
          )}
        </div>
      </div>

      {addDisabled && (
        <p className="text-sm text-muted-foreground">
          Recorded as no known allergies. Remove that entry or mark it inactive
          to add an allergy.
        </p>
      )}

      {vm.adding && (
        <ListItemFormView
          kind={kind}
          mode="add"
          draft={vm.draft}
          onChange={vm.setDraft}
          onSubmit={vm.submitAdd}
          onCancel={vm.cancelAdd}
          saving={vm.saving}
          error={vm.formError}
        />
      )}

      {vm.loading && active.length === 0 && inactive.length === 0 ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : active.length === 0 ? (
        <p className="text-sm text-muted-foreground">{copy.empty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {active.map((item) => (
            <ItemRow key={item.id} item={item} vm={vm} />
          ))}
        </ul>
      )}

      {inactive.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="flex items-center gap-1 self-start text-sm font-medium text-muted-foreground hover:text-foreground"
            aria-expanded={showInactive}
            onClick={() => setShowInactive((v) => !v)}
          >
            {showInactive ? (
              <ChevronDown className="h-4 w-4" aria-hidden />
            ) : (
              <ChevronRight className="h-4 w-4" aria-hidden />
            )}
            {`${copy.inactiveTitle} (${inactive.length})`}
          </button>
          {showInactive && (
            <ul className="flex flex-col gap-2">
              {inactive.map((item) => (
                <ItemRow key={item.id} item={item} vm={vm} />
              ))}
            </ul>
          )}
        </div>
      )}

      <Dialog
        open={vm.pendingRemove !== null}
        onOpenChange={(open) => !open && vm.cancelRemove()}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{`Remove this ${copy.noun}?`}</DialogTitle>
            <DialogDescription>
              {`"${vm.pendingRemove?.text ?? ""}" will be marked as entered in error and leave the chart. Use this for mistakes; use "${copy.markInactive}" when it is no longer current.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={vm.cancelRemove}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void vm.confirmRemove()}
              disabled={
                vm.pendingRemove !== null && vm.busyId === vm.pendingRemove.id
              }
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
