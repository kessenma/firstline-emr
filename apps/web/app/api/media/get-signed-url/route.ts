export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { storageService } from "@/lib/storage";
import { thumbKeyFor } from "@/lib/storage/thumbnails";
import {
  resolveS3Key,
  inlineContentDisposition,
  contentTypeForKey,
} from "@/lib/storage/mediaProxy";

/**
 * GET /api/media/get-signed-url
 *
 * Unified endpoint for generating signed URLs for any media file in object storage.
 * Replaces the per-domain endpoints:
 *   - /api/internal-messages/get-media
 *   - /api/telegram-thread/get-media
 *   - /api/patient/[id]/get-photo-url
 *   - /api/missions/get-media
 *
 * @query filePath - File path in object storage (e.g. "prod/telegram/photos/123/photo.jpg"),
 *                  or a full (signed) storage URL
 * @query proxy   - If "true", streams the file through this endpoint, so the browser loads
 *                  it from the app's own origin (the PDF viewer frames it; Telegram audio)
 * @query variant - If "thumb", returns a URL for the derived thumbnail instead,
 *                  generating it on first request. Responds 200 with
 *                  { signedUrl: null, thumbStatus: "unavailable" } when no
 *                  thumbnail can be made — the original may still exist, so
 *                  clients show a "no preview" state, not a broken-file state.
 * @returns { signedUrl } or the file itself (proxy mode; 404 when it doesn't exist)
 */
export async function GET(request: NextRequest) {
  try {
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized access. Please log in." },
        { status: 401 },
      );
    }

    const filePath = request.nextUrl.searchParams.get("filePath");
    if (!filePath) {
      return NextResponse.json(
        { error: "filePath query parameter is required" },
        { status: 400 },
      );
    }

    // Resolve the S3 key from the filePath (handle both relative and full URLs)
    const key = resolveS3Key(filePath, process.env.OBJECT_STORAGE_BUCKET);

    if (request.nextUrl.searchParams.get("variant") === "thumb") {
      const status = await storageService.ensureThumbnail(key);
      if (status !== "ready") {
        return NextResponse.json(
          { signedUrl: null, thumbStatus: "unavailable" },
          { status: 200 },
        );
      }
      const signedUrl = await storageService.getSignedUrl(thumbKeyFor(key)!, 3600);
      return NextResponse.json(
        { signedUrl, thumbStatus: "ready" },
        { status: 200 },
      );
    }

    const proxy = request.nextUrl.searchParams.get("proxy") === "true";

    // Proxy mode: stream the file through this endpoint
    if (proxy) {
      return await proxyFile(key);
    }

    // Default: return a signed URL
    const signedUrl = await storageService.getSignedUrl(key, 3600);

    return NextResponse.json({ signedUrl }, { status: 200 });
  } catch (error) {
    console.error("[get-signed-url] Error:", error);
    return NextResponse.json(
      { error: "Failed to get media URL" },
      { status: 500 },
    );
  }
}

/**
 * HEAD /api/media/get-signed-url?filePath=…&proxy=true
 *
 * Whether the proxied file exists, without sending it: the PDF viewer asks
 * first, so a missing file shows a message instead of an error page in the frame.
 */
export async function HEAD(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return new Response(null, { status: 401 });

  const filePath = request.nextUrl.searchParams.get("filePath");
  if (!filePath) return new Response(null, { status: 400 });

  const key = resolveS3Key(filePath, process.env.OBJECT_STORAGE_BUCKET);
  const head = await storageService.objectExists(key);
  if (!head.exists) return new Response(null, { status: 404 });

  return new Response(null, {
    status: 200,
    headers: {
      ...proxyHeaders(key, head.contentType),
      "Content-Length": String(head.size),
    },
  });
}

function proxyHeaders(key: string, contentType: string | undefined): Record<string, string> {
  return {
    "Content-Type": contentType || contentTypeForKey(key),
    "Content-Disposition": inlineContentDisposition(key),
    // Signed-in content: the browser may keep it, shared caches may not.
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    // Only Firstline's own pages may frame the file.
    "Content-Security-Policy": "frame-ancestors 'self'",
  };
}

/**
 * Stream a file from object storage through this endpoint.
 * Uses the storage service's client, which takes OBJECT_STORAGE_ENDPOINT as a
 * bare host (https) or a full URL (local storage over http).
 */
async function proxyFile(key: string): Promise<Response> {
  const object = await storageService.getObjectStream(key);
  if (!object) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const headers = proxyHeaders(key, object.contentType);
  if (object.contentLength !== undefined) {
    headers["Content-Length"] = String(object.contentLength);
  }

  return new Response(object.body, { status: 200, headers });
}
