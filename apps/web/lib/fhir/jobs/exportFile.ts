// lib/fhir/jobs/exportFile.ts
// The answer to GET /api/admin/data-exchange/jobs/{id}/files/{resourceType}: a 302 to a signed
// storage link (1 hour) for the web page, or with `?stream=1` the file itself streamed through
// the app (Phase 8, `firstline export all` / `jobs download`): object storage may not be
// reachable from the command line's machine, and a signed link printed in a log works as a key.
// No imports, so it can be tested without storage.

export interface ExportFileRef {
  resourceType: string;
  key: string;
  lines: number;
}

export interface ExportFileDeps {
  stream: boolean;
  read(key: string): Promise<{ body: ReadableStream<Uint8Array>; contentLength?: number } | null>;
  sign(key: string): Promise<string>;
}

/** `?stream=1` (or `true`). */
export function wantsStream(request: Request): boolean {
  const v = new URL(request.url).searchParams.get("stream");
  return v === "1" || v === "true";
}

export async function exportFileResponse(file: ExportFileRef, deps: ExportFileDeps): Promise<Response> {
  if (!deps.stream) {
    return new Response(null, {
      status: 302,
      headers: { Location: await deps.sign(file.key), "Cache-Control": "no-store" },
    });
  }
  const object = await deps.read(file.key);
  if (!object) {
    return Response.json(
      { error: "No such file (export files are kept for 7 days)" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/fhir+ndjson",
    "Cache-Control": "no-store",
  };
  if (typeof object.contentLength === "number") headers["Content-Length"] = String(object.contentLength);
  return new Response(object.body, { status: 200, headers });
}
