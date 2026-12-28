// apps/web/lib/storage/fileLinkRoute.ts
//
// GET/HEAD /api/media/file/<ticket>/<name>: the file a file link names
// (fileLinks.ts), streamed by this server with the headers every stored file gets
// (fileResponse.ts) and byte ranges for players that seek. Built from its
// dependencies so its answers are unit-tested without object storage;
// app/api/media/file/[ticket]/[name]/route.ts wires the real ones.
//
// The ticket is the permission: it was made by a route that checked who may open
// the file, for that one file, until its expiry. So no session is asked for here
// (an <img>, a phone's player and Telegram's downloader send none). A ticket that
// is altered, made with another server's secret or past its time answers 403; a
// ticket for a file that is gone answers 404.

import { readFileTicket } from "./fileLinks";
import { answerStoredFile, type StoredObjectReader } from "./fileStream";

/** The most a client may keep an answer, in seconds; never past the ticket's own end. */
const MAX_CACHE_SECONDS = 3600;

const refused = (expired: boolean) =>
  Response.json(
    { error: expired ? "This file link has expired. Open the file again." : "This file link is not valid." },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );

export function createFileLinkRoute(deps: StoredObjectReader & { now?: () => number }) {
  const now = deps.now ?? Date.now;

  async function answer(request: Request, ticket: string): Promise<Response> {
    const head = request.method.toUpperCase() === "HEAD";
    try {
      const reading = readFileTicket(ticket, now());
      if (!reading.ok) {
        const answer = refused(reading.reason === "expired");
        return head ? new Response(null, { status: answer.status, headers: answer.headers }) : answer;
      }
      const left = Math.max(0, reading.expiresAt - Math.floor(now() / 1000));
      // Private, and never kept past the ticket's own end (kept by the proxy: keepsOwnCacheRule).
      const rules = {
        cacheControl: left >= MAX_CACHE_SECONDS ? "private, max-age=3600" : `private, max-age=${left}`,
      };
      const response = await answerStoredFile(deps, reading.storageKey, request, rules);
      if (response) return response;
      return head ? new Response(null, { status: 404 }) : Response.json({ error: "File not found" }, { status: 404 });
    } catch (error) {
      console.error("[media/file] Error:", error instanceof Error ? error.message : error);
      return head ? new Response(null, { status: 500 }) : Response.json({ error: "Failed to read the file" }, { status: 500 });
    }
  }

  return {
    GET: (request: Request, ticket: string) => answer(request, ticket),
    HEAD: (request: Request, ticket: string) => answer(request, ticket),
  };
}
