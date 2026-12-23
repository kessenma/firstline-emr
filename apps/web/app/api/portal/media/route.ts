// apps/web/app/api/portal/media/route.ts
//
// GET ?key=<object key> → the file, streamed from the app's own origin (contract → Patient portal
// API, Phase 5). Only files of the patient's own chat: the key's owner (mediaOwnerFromKey) must
// be the session's Telegram chat, else 404, the same answer as a missing file, so keys can't be
// probed. No signed address is handed out; storage stays behind the server.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { requirePortalSession } from "@/lib/portal/session/read";
import { chatOfMediaKey } from "@/lib/portal/messages/shape";
import { contentTypeForKey, inlineContentDisposition } from "@/lib/storage/mediaProxy";
import { storageService } from "@/lib/storage";

export const dynamic = "force-dynamic";

const notFound = () =>
  NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const key = request.nextUrl.searchParams.get("key") ?? "";
    if (!key || key.length > 512 || chatOfMediaKey(key) !== auth.session.chatId) return notFound();
    const object = await storageService.getObjectStream(key);
    if (!object) return notFound();
    const headers: Record<string, string> = {
      "Content-Type": object.contentType || contentTypeForKey(key),
      "Content-Disposition": inlineContentDisposition(key),
      // The patient's own file: their browser may keep it a while, shared caches may not.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
    };
    if (object.contentLength !== undefined) headers["Content-Length"] = String(object.contentLength);
    return new NextResponse(object.body, { status: 200, headers });
  } catch (error) {
    console.error("[portal media] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the file" }, { status: 500 });
  }
}
