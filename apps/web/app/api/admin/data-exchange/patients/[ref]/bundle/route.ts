// app/api/admin/data-exchange/patients/[ref]/bundle/route.ts
// GET → one chart as a FHIR `collection` Bundle, by patient id or record number (Phase 8,
// `firstline export patient`). The same Bundle, file name and data_exchange_log row as the
// chart's own route (lib/fhir/export/chartBundle.ts). Admins, or a command-line key with the
// export scope; 404 when no patient has that id or number.
export const dynamic = "force-dynamic";

import { withAdmin } from "@/lib/fhir/jobs/http";
import { resolvePatientRef } from "@/lib/fhir/jobs/lookup";
import { JobApiError } from "@/lib/fhir/jobs/service";
import { chartBundleResponse } from "@/lib/fhir/export/chartBundle";
import { patientInAccountsSpace } from "@/lib/demo/spaceCheck";

export async function GET(request: Request, props: { params: Promise<{ ref: string }> }) {
  const { ref } = await props.params;
  return withAdmin(
    request,
    async (actor) => {
      const patientId = await resolvePatientRef(decodeURIComponent(ref));
      if (!patientId) throw new JobApiError(404, "No such patient");
      // On a demo, a visitor's own copies only (lib/demo/spaceFilter.ts).
      if (!(await patientInAccountsSpace(actor.userId, patientId))) {
        throw new JobApiError(404, "No such patient");
      }
      return chartBundleResponse(patientId, {
        userId: actor.userId,
        userName: actor.name,
        cliKeyId: actor.cli?.keyId ?? null,
      });
    },
    { cliScope: "export" },
  );
}
