// app/api/admin/data-exchange/connection/certificate/route.ts
// POST { baseUrl?, privateNetwork? } → CertificateCheckResponse (lib/fhir/remote/api.ts): "Check
// certificate" for "Trust this server's certificate" (Q35). A TLS handshake with the typed address
// (or the connected server's), under the same address rules as the connection; no request is
// sent. Admin only; logged with the fingerprint only (D19). A successful check of the connected
// server lifts automatic sending's certificate pause (Phase 6, AD8): if the certificate is still
// refused, the next tick pauses again.
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { clearAutoSendPause } from "@/lib/fhir/autosend/pauses";
import { checkCertificate, guard } from "../_lib/service";

export async function POST(request: Request) {
  return guard(request, "certificate_check", async (actor) => {
    let body: unknown = {};
    try {
      body = await request.json();
    } catch {
      // No body: the connected server.
    }
    const facts = await checkCertificate(actor, body);
    const typed = (body as { baseUrl?: unknown } | null)?.baseUrl;
    if (!(typeof typed === "string" && typed.trim())) {
      await clearAutoSendPause("certificate_ok", { actor }).catch(() => {
        console.error("[auto-send] could not lift the certificate pause");
      });
    }
    return NextResponse.json(facts);
  });
}
