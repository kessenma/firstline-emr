// apps/web/lib/portal/messages/upload.ts
//
// The patient's photo and voice-note uploads (POST /api/portal/messages/upload-photo and
// upload-audio, contract → Patient portal API). The file is stored under the Telegram prefixes of
// the patient's own chat (`telegram/photos/<chatId>/…`, `telegram/audio/<chatId>/…`, F22) through
// storageService, so the chart shows it like any chat file, then saved as the patient's message
// (store.ts). A retry with the same client id stores neither the file nor the message again.
//
// The route itself reads the form (the upload guard tests look for it there) and starts with
// demoBlockForUpload: a demo stores no file (the storage service refuses one too).

import { NextResponse } from "next/server";
import type { PortalErrorBody, PortalMessageAnswer } from "@firstline/shared/patient-portal";
import { storageService } from "@/lib/storage";
import type { PortalSession } from "@/lib/portal/session/read";
import { demoBlocked } from "@/lib/demo/http";
import {
  MAX_AUDIO_BYTES,
  MAX_AUDIO_SECONDS,
  MAX_PHOTO_BYTES,
  acceptedUpload,
  isClientId,
} from "./shape";
import { PortalDemoMediaRefused, existingPatientMessage, savePatientMessage } from "./store";

export type UploadKind = "photo" | "audio";

const NO_STORE = { "Cache-Control": "no-store" };
const answer = (code: PortalErrorBody["code"], status: number) =>
  NextResponse.json<PortalErrorBody>({ code }, { status, headers: NO_STORE });

function maxBytes(kind: UploadKind): number {
  return kind === "photo" ? MAX_PHOTO_BYTES : MAX_AUDIO_BYTES;
}

/** 413 before reading a body that says it is too large; null to go on. */
export function refuseLargeUpload(request: Request, kind: UploadKind): NextResponse | null {
  const length = Number(request.headers.get("content-length") ?? "0");
  // The multipart frame around the file adds a little.
  return length > maxBytes(kind) + 64 * 1024 ? answer("bad_request", 413) : null;
}

/** Stores one uploaded photo or voice note as the patient's message and answers it. */
export async function storePortalUpload(
  session: PortalSession,
  form: FormData | null,
  kind: UploadKind,
): Promise<NextResponse> {
  const file = form?.get("file");
  const clientId = form?.get("clientId");
  if (!form || !(file instanceof Blob) || !isClientId(clientId)) return answer("bad_request", 400);
  if (file.size === 0) return answer("bad_request", 400);
  if (file.size > maxBytes(kind)) return answer("bad_request", 413);
  const accepted = acceptedUpload(kind, file.type || "");
  if (!accepted) return answer("bad_request", 415);
  let durationSec: number | null = null;
  if (kind === "audio") {
    durationSec = Number(form.get("durationSec"));
    if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > MAX_AUDIO_SECONDS) {
      return answer("bad_request", 400);
    }
  }

  const again = await existingPatientMessage(session, clientId);
  if (again) return NextResponse.json<PortalMessageAnswer>({ message: again }, { headers: NO_STORE });

  const chat = session.chatId.replace(/[^a-zA-Z0-9_-]/g, "");
  const stored = await storageService.upload({
    file: Buffer.from(await file.arrayBuffer()),
    fileName: `${kind === "photo" ? "photo" : "voice"}.${accepted.ext}`,
    contentType: accepted.contentType,
    basePath: kind === "photo" ? `telegram/photos/${chat}` : `telegram/audio/${chat}`,
    metadata: {
      sender: "patient",
      via: "portal",
      ...(durationSec !== null ? { duration: String(Math.round(durationSec)) } : {}),
    },
  });

  try {
    const message = await savePatientMessage(session, clientId, {
      type: kind === "photo" ? "image" : "audio",
      mediaKey: stored.filePath,
    });
    if (!message) {
      await storageService.deleteObject(stored.filePath);
      return answer("not_found", 404);
    }
    return NextResponse.json<PortalMessageAnswer>({ message }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof PortalDemoMediaRefused) return demoBlocked();
    throw error;
  }
}
