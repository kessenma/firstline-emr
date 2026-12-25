// apps/web/lib/push/wellKnown.ts
// The answer to GET /.well-known/firstline-push/<token> (app/.well-known/firstline-push/[token]/
// route.ts): the token as plain text while that challenge is open, 404 for anything else.
import { timingSafeEqual } from "node:crypto";

const TOKEN = /^[A-Za-z0-9_-]{8,128}$/;

const HEADERS = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** `openToken` gives the open, unexpired challenge's token, or null (lib/push/settings.ts). */
export async function answerChallenge(token: string, openToken: () => Promise<string | null>): Promise<Response> {
  const notFound = new Response("Not found", { status: 404, headers: HEADERS });
  if (!TOKEN.test(token)) return notFound;
  let open: string | null = null;
  try {
    open = await openToken();
  } catch {
    return notFound;
  }
  if (!open || !same(open, token)) return notFound;
  return new Response(open, { status: 200, headers: HEADERS });
}
