// apps/web/app/api/portal/messages/upload-audio/route.ts
//
// POST multipart `file`, `durationSec`, `clientId` → {message} (contract → Patient portal API,
// Phase 5). The patient's voice note, stored under their own chat's Telegram prefix and saved as
// their message (lib/portal/messages/upload.ts). Skips the proxy (proxy.ts matcher), so the demo
// policy is asked first here. 401 without a live session, 403 for another origin or on a demo,
// 413 too large, 415 not audio.

import { NextResponse, type NextRequest } from "next/server";
import { demoBlockForUpload } from "@/lib/demo/uploadGate";
import { demoBlockedResponse } from "@/lib/demo/http";
import { errorSummary } from "@/lib/errorSummary";
import { requirePortalSession } from "@/lib/portal/session/read";
import { refuseForeignOrigin } from "@/lib/portal/session/requestChecks";
import { refuseLargeUpload, storePortalUpload } from "@/lib/portal/messages/upload";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const demoBlock = await demoBlockForUpload(request);
  if (demoBlock) return demoBlock;
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const tooLarge = refuseLargeUpload(request, "audio");
    if (tooLarge) return tooLarge;
    const form = await request.formData().catch(() => null);
    return await storePortalUpload(auth.session, form, "audio");
  } catch (error) {
    const blocked = demoBlockedResponse(error);
    if (blocked) return blocked;
    console.error("[portal upload-audio] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not send the voice note" }, { status: 500 });
  }
}
