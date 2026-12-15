// app/api/admin/data-exchange/jobs/[id]/patient-names/route.ts
// GET the names of the patients in one send's report, for a send reopened from Past runs. Admin
// only, or a command-line key (any scope; a read-only lookup); writes no exchange log row and never
// logs names (lib/fhir/send/names.ts).
export const dynamic = "force-dynamic";

import { patientNamesRoute } from "@/lib/fhir/send/names";

export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  return patientNamesRoute(request, id, { cliScope: "any" });
}
