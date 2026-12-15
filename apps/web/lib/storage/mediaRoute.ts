// apps/web/lib/storage/mediaRoute.ts
//
// GET/HEAD /api/media/get-signed-url, built from its dependencies so the
// route's answers (401 / 400 / 404 / 200) are unit-tested without a database
// or object storage. app/api/media/get-signed-url/route.ts wires the real ones.
//
// The route checks chart access for each file (mediaAccess.ts) before it signs,
// thumbnails or streams anything. A file the viewer may not see and a key with
// no known owner get the same 404 as a missing file.

import type { MediaViewer } from "./mediaAccess";
import { contentTypeForKey, inlineContentDisposition, resolveS3Key } from "./mediaProxy";

export interface MediaRouteDeps {
  getViewer(request: Request): Promise<MediaViewer | null>;
  canView(viewer: MediaViewer, key: string): Promise<boolean>;
  bucket: string | undefined;
  ensureThumbnail(key: string): Promise<"ready" | "unavailable">;
  thumbKeyFor(key: string): string | null;
  getSignedUrl(key: string, expiresInSeconds: number): Promise<string>;
  getObjectStream(key: string): Promise<{
    body: ReadableStream<Uint8Array>;
    contentType: string | undefined;
    contentLength: number | undefined;
  } | null>;
  objectExists(key: string): Promise<{ exists: boolean; size: number; contentType?: string }>;
}

const SIGNED_URL_TTL_SECONDS = 3600;

const json = (body: unknown, status: number) => Response.json(body, { status });
const notFound = () => json({ error: "File not found" }, 404);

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

export function createMediaRoute(deps: MediaRouteDeps) {
  /** The key the viewer may open, or the response that ends the request. */
  async function authorize(
    request: Request,
  ): Promise<{ key: string; params: URLSearchParams } | { response: Response }> {
    const viewer = await deps.getViewer(request);
    if (!viewer) {
      return { response: json({ error: "Unauthorized access. Please log in." }, 401) };
    }
    const params = new URL(request.url).searchParams;
    const filePath = params.get("filePath");
    if (!filePath) {
      return { response: json({ error: "filePath query parameter is required" }, 400) };
    }
    let key: string;
    try {
      key = resolveS3Key(filePath, deps.bucket);
    } catch {
      return { response: notFound() };
    }
    if (!(await deps.canView(viewer, key))) return { response: notFound() };
    return { key, params };
  }

  async function GET(request: Request): Promise<Response> {
    try {
      const auth = await authorize(request);
      if ("response" in auth) return auth.response;
      const { key, params } = auth;

      if (params.get("variant") === "thumb") {
        const status = await deps.ensureThumbnail(key);
        const thumbKey = deps.thumbKeyFor(key);
        if (status !== "ready" || !thumbKey) {
          return json({ signedUrl: null, thumbStatus: "unavailable" }, 200);
        }
        const signedUrl = await deps.getSignedUrl(thumbKey, SIGNED_URL_TTL_SECONDS);
        return json({ signedUrl, thumbStatus: "ready" }, 200);
      }

      if (params.get("proxy") === "true") {
        const object = await deps.getObjectStream(key);
        if (!object) return notFound();
        const headers = proxyHeaders(key, object.contentType);
        if (object.contentLength !== undefined) {
          headers["Content-Length"] = String(object.contentLength);
        }
        return new Response(object.body, { status: 200, headers });
      }

      const signedUrl = await deps.getSignedUrl(key, SIGNED_URL_TTL_SECONDS);
      return json({ signedUrl }, 200);
    } catch (error) {
      console.error("[get-signed-url] Error:", error);
      return json({ error: "Failed to get media URL" }, 500);
    }
  }

  async function HEAD(request: Request): Promise<Response> {
    try {
      const auth = await authorize(request);
      if ("response" in auth) return new Response(null, { status: auth.response.status });
      const head = await deps.objectExists(auth.key);
      if (!head.exists) return new Response(null, { status: 404 });
      return new Response(null, {
        status: 200,
        headers: {
          ...proxyHeaders(auth.key, head.contentType),
          "Content-Length": String(head.size),
        },
      });
    } catch (error) {
      console.error("[get-signed-url] HEAD error:", error);
      return new Response(null, { status: 500 });
    }
  }

  return { GET, HEAD };
}
