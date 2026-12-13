// app/api/admin/data-exchange/connection/certificate/route.ts
// POST { baseUrl?, privateNetwork? } → CertificateCheckResponse (lib/fhir/remote/api.ts): "Check
// certificate" for "Trust this server's certificate" (Q35). A TLS handshake with the typed address
// (or the connected server's), under the same address rules as the connection; no request is
// sent. Admin only; logged with the fingerprint only (D19).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { checkCertificate, guard } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "certificate_check", async (actor) => {
    let body: unknown = {};
    try {
      body = await request.json();
    } catch {
      // No body: the connected server.
    }
    return NextResponse.json(await checkCertificate(actor, body));
  });
}
