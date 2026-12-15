// apps/web/components/patient-chart/media-gallery/chartPhotoCapture.ts
//
// What happens to a file picked in the chart's Patient Media box, as plain
// functions the view model calls (and the tests call without a browser).
//
// On an organization's server the file is uploaded exactly as before. On a
// demo a picture is kept on the device and shown with the demo label, a
// document is refused in place, and no request is made either way
// (docs/features/demo-mode-plan.md, D10).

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
 */
export async function uploadPatientPhoto(args: {
  patientId: string;
  file: File;
  demo: boolean;
}): Promise<PatientPhotoUploadResult> {
  refuseUploadInDemo(args.demo);

  const formData = new FormData();
  formData.append("file", args.file);

  const response = await fetch(`/api/patient/${args.patientId}/upload-photo`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) throw new Error("Failed to upload photo");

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
