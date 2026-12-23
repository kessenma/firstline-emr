// apps/web/app/api/portal/messages/route.ts
//
// The signed-in patient's conversation (contract → Patient portal API, Phase 5).
//   GET  ?before=<iso>&limit=50 (older), ?after=<iso> (the 10-second poll), or nothing (newest)
//        → {messages: PortalMessage[] oldest first, readThrough}
//   POST {text, clientId} → {message}. `clientId` makes a resend idempotent: the same id stores
//        one message. Saved like the bot saves a patient's Telegram message; never sent anywhere
//        (lib/portal/messages/store.ts).
// 401 without a live session, 403 for a write from another origin, 400 for a bad body.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody, PortalMessageAnswer, PortalMessagesAnswer } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";
import {
  MAX_PAGE_SIZE,
  PAGE_SIZE,
  cleanMessageText,
  isClientId,
  parseIsoDate,
} from "@/lib/portal/messages/shape";
import { listPortalMessages, readThroughOf, savePatientMessage } from "@/lib/portal/messages/store";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const bad = () => NextResponse.json<PortalErrorBody>({ code: "bad_request" }, { status: 400, headers: NO_STORE });

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const params = request.nextUrl.searchParams;
    const beforeRaw = params.get("before");
    const afterRaw = params.get("after");
    const before = beforeRaw === null ? null : parseIsoDate(beforeRaw);
    const after = afterRaw === null ? null : parseIsoDate(afterRaw);
    if ((beforeRaw !== null && !before) || (afterRaw !== null && !after) || (before && after)) return bad();
    const limitRaw = params.get("limit");
    const limit = limitRaw === null ? PAGE_SIZE : Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) return bad();

    const [messages, readThrough] = await Promise.all([
      listPortalMessages(auth.session.chatId, { before, after, limit }),
      readThroughOf(auth.session.patientId),
    ]);
    return NextResponse.json<PortalMessagesAnswer>({ messages, readThrough }, { headers: NO_STORE });
  } catch (error) {
    console.error("[portal messages] read failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read the messages" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const body = await jsonObject(request);
    const text = cleanMessageText(body?.text);
    if (!body || !text || !isClientId(body.clientId)) return bad();
    const message = await savePatientMessage(auth.session, body.clientId, { type: "text", text });
    if (!message) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404, headers: NO_STORE });
    return NextResponse.json<PortalMessageAnswer>({ message }, { headers: NO_STORE });
  } catch (error) {
    console.error("[portal messages] send failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not send the message" }, { status: 500 });
  }
}
