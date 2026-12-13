// apps/web/components/patient-chart/export/printGuard.ts
// The PDF export prints what is on screen. These helpers make sure that is the export view
// rendered for the request being printed (same request id, same mode), never an earlier one.

import type { PdfExportMode } from './ExportChartDialog';

export interface PrintRequest {
  /** Increases with every export started on the page. */
  id: number;
  mode: PdfExportMode;
}

/** What the export view on screen says it was rendered for (its data attributes). */
export interface RenderedExport {
  requestId: string | null;
  mode: string | null;
}

/** Reads the export view's `data-export-request` / `data-export-mode` under `root`. */
export function renderedExportOf(
  root: { querySelector(selector: string): { getAttribute(name: string): string | null } | null } | null,
): RenderedExport | null {
  const el = root?.querySelector('[data-export-request]');
  if (!el) return null;
  return { requestId: el.getAttribute('data-export-request'), mode: el.getAttribute('data-export-mode') };
}

/** True only when the view on screen was rendered for exactly this request and mode. */
export function exportReadyToPrint(request: PrintRequest | null, rendered: RenderedExport | null): boolean {
  return (
    !!request &&
    !!rendered &&
    rendered.requestId === String(request.id) &&
    rendered.mode === request.mode
  );
}
