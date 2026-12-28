export const dynamic = "force-dynamic";

import type { NextRequest } from "next/server";
import { storageService } from "@/lib/storage";
import { createFileLinkRoute } from "@/lib/storage/fileLinkRoute";

/**
 * GET /api/media/file/<ticket>/<name>
 *
 * A stored file, through a link this server made (lib/storage/fileLinks.ts): what
 * GET /api/media/get-signed-url, uploads and the other file routes hand out. No session:
 * the ticket names one file and an expiry, signed by this server. 403 for a ticket that
 * is altered or expired, 404 when the file is gone. Answers `Range` with 206 (players
 * seeking in sound and video); the type and download rule come from the file itself
 * (lib/storage/fileResponse.ts). HEAD describes the file without sending it.
 */
const route = createFileLinkRoute({
  getObjectStream: (key, range) => storageService.getObjectStream(key, range),
  objectExists: (key) => storageService.objectExists(key),
  getObjectStart: (key) => storageService.getObjectStart(key),
});

type Params = { params: Promise<{ ticket: string; name: string }> };

export async function GET(request: NextRequest, props: Params) {
  return route.GET(request, (await props.params).ticket);
}

export async function HEAD(request: NextRequest, props: Params) {
  return route.HEAD(request, (await props.params).ticket);
}
