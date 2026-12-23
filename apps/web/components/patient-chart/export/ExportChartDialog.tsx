// apps/web/components/patient-chart/export/ExportChartDialog.tsx
// The chart's Export dialog: PDF (full or anonymous, with section choices) or a FHIR file.
// Both carry the same patient-data warning.
"use client";

import { EXPORT_LEAVES_OUT_SENTENCE as LEAVES_OUT_ENGLISH } from '@/lib/fhir/export/leavesOut';
import React, { useEffect, useState } from 'react';
import { shown } from '@/lib/i18n/labels';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RadioCard } from '@/components/ui/radio-card';
import AdvancedExportOptions from './AdvancedExportOptions';
import { downloadChartFhir } from './fhirExport';

export type PdfExportMode = 'full' | 'anon';
type Choice = PdfExportMode | 'fhir';

/** Shown for every export format: the file leaves the server and is the patient's record. */
export const EXPORT_PATIENT_DATA_WARNING =
  'The file holds patient data. Keep it as safe as a paper chart, share it only with people caring for this patient, and delete it when you are done.';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patientId: string | null | undefined;
  exportMode: PdfExportMode;
  onExportModeChange: (mode: PdfExportMode) => void;
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  selectedSections: string[];
  selectedFields: string[];
  toggleSectionSelect: (key: string) => void;
  toggleFieldSelect: (key: string) => void;
  /** Starts the PDF export (print) with the current mode and choices. */
  onExportPdf: () => void;
};

export const ExportChartDialog: React.FC<Props> = ({
  open,
  onOpenChange,
  patientId,
  exportMode,
  onExportModeChange,
  advancedOpen,
  onAdvancedOpenChange,
  selectedSections,
  selectedFields,
  toggleSectionSelect,
  toggleFieldSelect,
  onExportPdf,
}) => {
  // In the reader's language, under the name the box's message uses for it.
  const EXPORT_LEAVES_OUT_SENTENCE = shown(LEAVES_OUT_ENGLISH);
  const [fhir, setFhir] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const choice: Choice = fhir ? 'fhir' : exportMode;

  useEffect(() => {
    if (!open) setError(null);
  }, [open]);

  const onChoice = (v: string) => {
    setError(null);
    if (v === 'fhir') {
      setFhir(true);
      return;
    }
    setFhir(false);
    onExportModeChange(v as PdfExportMode);
  };

  const onContinue = async () => {
    if (!fhir) {
      onOpenChange(false);
      onExportPdf();
      return;
    }
    if (!patientId) return;
    setDownloading(true);
    setError(null);
    try {
      await downloadChartFhir(patientId);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The FHIR file couldn\'t be made. Try again.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>Export Patient Chart</DialogTitle>
          <DialogDescription>Choose a format and continue.</DialogDescription>
        </DialogHeader>
        <RadioCard.Root value={choice} onValueChange={onChoice} className="flex-col gap-3">
          <RadioCard.Item value="full">
            <div className="flex flex-col gap-1 pr-6">
              <div className="text-sm font-medium">Full PDF</div>
              <div className="text-xs opacity-80">Includes patient name, phone, and email.</div>
            </div>
          </RadioCard.Item>
          <RadioCard.Item value="anon">
            <div className="flex flex-col gap-1 pr-6">
              <div className="text-sm font-medium">Anonymous PDF</div>
              <div className="text-xs opacity-80">Masks identity: initials and birth year only; no phone, email, city, hospital, staff names or Telegram messages.</div>
            </div>
          </RadioCard.Item>
          <RadioCard.Item value="fhir">
            <div className="flex flex-col gap-1 pr-6">
              <div className="text-sm font-medium">FHIR file (.json)</div>
              <div className="text-xs opacity-80">
                The whole chart for another system such as OpenEMR. Includes name and contact details.
                {" "}{EXPORT_LEAVES_OUT_SENTENCE}
              </div>
            </div>
          </RadioCard.Item>
        </RadioCard.Root>

        <div className="mt-3 flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{shown(EXPORT_PATIENT_DATA_WARNING)}</span>
        </div>

        {!fhir && (
          <div className="mt-3">
            <button
              type="button"
              className="text-sm text-primary hover:underline"
              aria-expanded={advancedOpen}
              onClick={() => onAdvancedOpenChange(!advancedOpen)}
            >
              {advancedOpen ? 'Hide advanced options' : 'Advanced options'}
            </button>
            {advancedOpen && (
              <AdvancedExportOptions
                selectedSections={selectedSections}
                selectedFields={selectedFields}
                toggleSectionSelect={toggleSectionSelect}
                toggleFieldSelect={toggleFieldSelect}
              />
            )}
          </div>
        )}

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <DialogFooter className="gap-2">
          <button
            type="button"
            className="px-4 py-2 rounded-md border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="inline-flex items-center px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            disabled={downloading || (fhir && !patientId)}
            onClick={() => void onContinue()}
          >
            {downloading && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            {fhir ? 'Download' : 'Continue'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ExportChartDialog;
