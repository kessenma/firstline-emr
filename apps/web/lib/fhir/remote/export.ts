// lib/fhir/remote/export.ts
// Helpers around the client's bulk export calls for scripts and the pull job: wait for an export
// (honouring the server's Retry-After, with backoff otherwise), and read an NDJSON stream line
// by line without holding the whole file.

import { RemoteError, type ExportJobHandle, type ExportPoll, type FhirClient } from "./types";

export type ExportDone = Extract<ExportPoll, { state: "done" }>;

/** Polls until the export is done. Transient poll errors are retried (up to `maxTransient` in a row). */
export async function waitForExport(
  client: Pick<FhirClient, "pollExport">,
  handle: ExportJobHandle,
  opts: {
    timeoutMs?: number;
    maxTransient?: number;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    onPoll?: (poll: ExportPoll) => void;
  } = {},
): Promise<ExportDone> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const deadline = now() + (opts.timeoutMs ?? 30 * 60_000);
  const maxTransient = opts.maxTransient ?? 5;
  let transientInARow = 0;
  for (;;) {
    let poll: ExportPoll;
    try {
      poll = await client.pollExport(handle);
      transientInARow = 0;
    } catch (e) {
      if (!(e instanceof RemoteError) || e.kind !== "transient" || ++transientInARow > maxTransient) throw e;
      await sleep(Math.min((e.details.retryAfter ?? 2 ** transientInARow) * 1000, 300_000));
      continue;
    }
    opts.onPoll?.(poll);
    if (poll.state === "done") return poll;
    if (poll.state === "failed") throw new RemoteError("validation", `export failed: ${poll.message}`);
    if (now() + poll.retryAfter * 1000 > deadline) {
      throw new RemoteError("transient", "export: still running when the wait ended", { retryAfter: poll.retryAfter });
    }
    await sleep(poll.retryAfter * 1000);
  }
}

/** Yields each non-empty line of an NDJSON stream (UTF-8). */
export async function* ndjsonLines(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");
  let rest = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += decoder.decode(value, { stream: true });
      let nl = rest.indexOf("\n");
      while (nl >= 0) {
        const line = rest.slice(0, nl).trim();
        rest = rest.slice(nl + 1);
        if (line) yield line;
        nl = rest.indexOf("\n");
      }
    }
    rest += decoder.decode();
    if (rest.trim()) yield rest.trim();
  } finally {
    reader.releaseLock();
  }
}
