// apps/web/components/patient-chart/media-gallery/chartPhotoCapture.ts
//
// What happens to a file picked in the chart's Patient Media box, as plain
// functions the view model calls (and the tests call without a browser).
//
// On an organization's server the file is uploaded exactly as before. On a
// demo a picture is kept on the device and shown with the demo label, a
// document is refused in place, and no request is made either way
// (docs/features/demo-mode-plan.md, D10).

import { PAPER_PAGE_SOURCE } from "@firstline/shared/anesthesia";
import { DEMO_BLOCKED_MESSAGE } from "@firstline/shared/demo";
import {
  demoChartScope,
  isDemoPhotoFile,
  refuseUploadInDemo,
  type DemoMediaInput,
  type DemoMediaItem,
} from "@/lib/demo/tryMedia";

/** What POST /api/patient/{id}/upload-photo answers. */
export interface PatientPhotoUploadResult {
  mediaId: string;
  filePath: string;
  signedUrl: string;
  contentType: string;
}

/**
 * Send one file to the patient's chart. Refuses on a demo before any request
 * (the second line: the caller is expected not to call it there at all).
 *
 * `paperPageOfCase`: the file is a photo of a paper anesthesia record and names
 * its case (anesthesia round 2, plan D12). The same route takes it, with two
 * more form fields; it says who may (lib/anesthesia/paperPage.ts), and its
 * refusal is passed on in its own words. Without it nothing here changed.
 */
export async function uploadPatientPhoto(args: {
  patientId: string;
  file: File;
  demo: boolean;
  paperPageOfCase?: string;
}): Promise<PatientPhotoUploadResult> {
  refuseUploadInDemo(args.demo);

  const formData = new FormData();
  formData.append("file", args.file);
  if (args.paperPageOfCase) {
    formData.append("source", PAPER_PAGE_SOURCE);
    formData.append("caseId", args.paperPageOfCase);
  }

  const response = await fetch(`/api/patient/${args.patientId}/upload-photo`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    if (!args.paperPageOfCase) throw new Error("Failed to upload photo");
    const body = (await response.json().catch(() => null)) as { error?: string; details?: string[] } | null;
    const details = Array.isArray(body?.details) && body.details.length > 0 ? ` ${body.details.join(" ")}` : "";
    throw new Error(body?.error ? `${body.error}${details}` : "The page could not be added.");
  }

  return response.json();
}

export type ChartPhotoOutcome =
  | { kind: "uploaded"; result: PatientPhotoUploadResult }
  | { kind: "kept"; item: DemoMediaItem }
  | { kind: "refused"; message: string };

/**
 * The step behind "Upload All" for one file. `keep` puts the file into the
 * page's demo store; it is only called on a demo.
 */
export async function sendOrKeepChartPhoto(args: {
  demo: boolean;
  patientId: string;
  file: File;
  keep: (input: DemoMediaInput) => DemoMediaItem;
}): Promise<ChartPhotoOutcome> {
  const { demo, patientId, file, keep } = args;

  if (demo) {
    // Documents keep the demo's usual answer; only pictures can be tried.
    if (!isDemoPhotoFile(file)) return { kind: "refused", message: DEMO_BLOCKED_MESSAGE };
    const item = keep({
      scope: demoChartScope(patientId),
      kind: "photo",
      blob: file,
      fileName: file.name,
    });
    return { kind: "kept", item };
  }

  return { kind: "uploaded", result: await uploadPatientPhoto({ patientId, file, demo }) };
}
