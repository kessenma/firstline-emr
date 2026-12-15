// app/api/admin/data-exchange/jobs/[id]/files/[resourceType]/route.ts
// GET: 302 to a signed link (1 hour) for one NDJSON file of a finished export; with `?stream=1`
// the file itself, streamed through the app (the command line: no signed link leaves the server).
// Admin only, or a command-line key that may export.
export const dynamic = "force-dynamic";

import { withAdmin } from "@/lib/fhir/jobs/http";
import { exportFileFor } from "@/lib/fhir/jobs/service";
import { exportFileResponse, wantsStream } from "@/lib/fhir/jobs/exportFile";
import { signedDownloadLink } from "@/lib/fhir/jobs/files";
import { storageService } from "@/lib/storage";

export async function GET(
  request: Request,
  props: { params: Promise<{ id: string; resourceType: string }> },
) {
  return withAdmin(request, async (actor) => {
    const { id, resourceType } = await props.params;
    const file = await exportFileFor(id, resourceType, actor);
    return exportFileResponse(file, {
      stream: wantsStream(request),
      sign: signedDownloadLink,
      read: (key) => storageService.getObjectStream(key),
    });
  }, { cliScope: "export" });
}
