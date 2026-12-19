// apps/web/lib/backup/parts/body.ts
// Read a request body without letting it grow past a limit.

export class BodyTooLargeError extends Error {
  constructor(readonly limit: number) {
    super(`Request body is larger than ${limit} bytes`);
  }
}

/** The declared Content-Length, or null when the request doesn't say. */
export function declaredLength(request: Request): number | null {
  const raw = request.headers.get("content-length");
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * The whole body, refusing before reading anything when Content-Length is over
 * `limit`, and stopping as soon as a body without one passes it.
 */
export async function readBodyLimited(request: Request, limit: number): Promise<Uint8Array> {
  const declared = declaredLength(request);
  if (declared !== null && declared > limit) throw new BodyTooLargeError(limit);
  if (!request.body) return new Uint8Array(0);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError(limit);
    }
    chunks.push(value);
  }
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * The body read with `readBodyLimited`, as a Response to call `.formData()` on.
 * Upload routes keep the literal `.formData()` call: the proxy tests find upload
 * routes by it.
 */
export async function boundedBody(request: Request, limit: number): Promise<Response> {
  const body = await readBodyLimited(request, limit);
  const contentType = request.headers.get("content-type") ?? "";
  return new Response(body as Uint8Array<ArrayBuffer>, {
    headers: { "content-type": contentType },
  });
}
