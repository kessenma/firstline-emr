// apps/web/lib/storage/mediaRoute.ts
//
// GET/HEAD /api/media/get-signed-url, built from its dependencies so the
// route's answers (401 / 400 / 404 / 200) are unit-tested without a database
// or object storage. app/api/media/get-signed-url/route.ts wires the real ones.
//
// The route checks chart access for each file (mediaAccess.ts) before it links,
// thumbnails or streams anything. A file the viewer may not see and a key with
// no known owner get the same 404 as a missing file.
//
// The links it hands out are this server's own file links (fileLinks.ts): the
// storage service's address never reaches the client.

import type { MediaViewer } from "./mediaAccess";
import { answerStoredFile, type StoredObjectReader } from "./fileStream";
import { resolveS3Key } from "./mediaProxy";

export interface MediaRouteDeps extends StoredObjectReader {
  getViewer(request: Request): Promise<MediaViewer | null>;
  /** May the viewer open the file? The request comes along for the record of chart access. */
  canView(viewer: MediaViewer, key: string, request: Request): Promise<boolean>;
  bucket: string | undefined;
  ensureThumbnail(key: string): Promise<"ready" | "unavailable">;
  thumbKeyFor(key: string): string | null;
  /** A link to the file that this server answers (fileLinks.ts), never a storage address. */
  getSignedUrl(key: string, expiresInSeconds: number): Promise<string>;
}

const SIGNED_URL_TTL_SECONDS = 3600;
/** Signed-in content: the browser may keep it, shared caches may not (kept by the proxy). */
const FILE_RULES = { cacheControl: "private, max-age=3600" };

const json = (body: unknown, status: number) => Response.json(body, { status });
const notFound = () => json({ error: "File not found" }, 404);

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
    if (!(await deps.canView(viewer, key, request))) return { response: notFound() };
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
        return (await answerStoredFile(deps, key, request, FILE_RULES)) ?? notFound();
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
      return (await answerStoredFile(deps, auth.key, request, FILE_RULES)) ?? new Response(null, { status: 404 });
    } catch (error) {
      console.error("[get-signed-url] HEAD error:", error);
      return new Response(null, { status: 500 });
    }
  }

  return { GET, HEAD };
}
