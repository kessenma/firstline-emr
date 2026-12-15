// app/api/admin/data-exchange/jobs/route.ts
// POST: start an export of all charts (JSON) or an import (multipart upload). GET: recent jobs
// (`?limit=`, `?kind=` one job kind).
// Admin only, or a command-line key: listing needs any scope; POST serves two scopes, so it asks
// "any" and checks export (export_all) or import (an upload) inside. Shapes: lib/fhir/jobs/api.ts.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { IMPORT_LIMITS, type JobListResponse, type JobResponse } from "@/lib/fhir/jobs/api";
import { errorResponse, requireJobScope, withAdmin } from "@/lib/fhir/jobs/http";
import {
  JobApiError,
  createExportAllJob,
  createImportJob,
  listJobViews,
  parseJobKindFilter,
} from "@/lib/fhir/jobs/service";

/** Next's default `proxyClientMaxBodySize`. */
const PROXY_BODY_LIMIT_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  return withAdmin(request, async (actor) => {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) {
      requireJobScope(actor, "import_file");
      const length = Number(request.headers.get("content-length") ?? "0");
      if (length > IMPORT_LIMITS.maxFileBytes + 64 * 1024) {
        throw new JobApiError(413, "The file is too large");
      }
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        // Next cuts request bodies at its proxy body limit (10 MB unless configured), which
        // shows up here as an unreadable form.
        if (length > PROXY_BODY_LIMIT_BYTES) {
          throw new JobApiError(413, "The file is larger than this server accepts");
        }
        throw new JobApiError(400, "Could not read the upload");
      }
      const job = await createImportJob(actor, {
        kind: form.get("kind"),
        file: form.get("file"),
        missionId: form.get("missionId"),
      });
      return NextResponse.json({ job } satisfies JobResponse, { status: 201 });
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return errorResponse(400, "Send JSON { kind } or a multipart form");
    }
    const kind = body && typeof body === "object" ? (body as { kind?: unknown }).kind : undefined;
    requireJobScope(actor, kind === "export_all" ? "export_all" : String(kind ?? ""));
    const { missionIds, types } = (body && typeof body === "object" ? body : {}) as {
      missionIds?: unknown;
      types?: unknown;
    };
    const job = await createExportAllJob(actor, kind, { missionIds, types });
    return NextResponse.json({ job } satisfies JobResponse, { status: 201 });
  }, { cliScope: "any" });
}

export async function GET(request: Request) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  return withAdmin(request, async () => {
    const params = new URL(request.url).searchParams;
    const limit = Number(params.get("limit") ?? "20");
    const jobs = await listJobViews(limit, parseJobKindFilter(params.get("kind")));
    return NextResponse.json({ jobs } satisfies JobListResponse);
  }, { cliScope: "any" });
}
