// apps/web/lib/backup/parts/client.ts
// Browser side of a backup upload in parts (server: ./session.ts). Reads the
// file one part at a time, so a backup of any size never sits in the page's
// memory, and hashes it on the way for the server's whole-file check.

import { Sha256 } from "./sha256";

export interface PartUploadProgress {
  phase: "sending" | "checking";
  sentBytes: number;
  totalBytes: number;
  part: number;
  partCount: number;
}

export interface PartUploadResult {
  id: string;
  fileName: string;
  fileSize: number;
  backupMode: string;
  totalRecords: number;
}

export interface PartUploadOptions {
  token: string | undefined;
  passphrase?: string;
  onProgress?: (p: PartUploadProgress) => void;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  pollMs?: number;
}

const BASE = "/api/admin/POST/backups/upload-parts";
const STATUS = "/api/admin/GET/backups/upload-parts";
const PART_TRIES = 4;

export class PartUploadError extends Error {
  constructor(
    message: string,
    /** Set when the upload is still on the server (e.g. a wrong passphrase). */
    readonly uploadId?: string,
  ) {
    super(message);
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  // Web Crypto only exists on https and localhost; fall back to the JS hash.
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const digest = await subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return new Sha256().update(bytes).hex();
}

function helpers(opts: PartUploadOptions) {
  const doFetch = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const auth: Record<string, string> = opts.token ? { Authorization: `Bearer ${opts.token}` } : {};
  const json = async (res: Response) => (await res.json().catch(() => ({}))) as Record<string, any>;
  const fail = async (res: Response, fallback: string, uploadId?: string) => {
    const body = await json(res);
    return new PartUploadError(body.message || fallback, uploadId);
  };
  return { doFetch, sleep, auth, json, fail };
}

/**
 * Ask the server to join and check an upload whose parts are all sent, then
 * wait for the result. Also retries one kept after a wrong passphrase.
 */
export async function finishPartUpload(
  uploadId: string,
  opts: PartUploadOptions & { checksum?: string },
): Promise<PartUploadResult> {
  const { doFetch, sleep, auth, json, fail } = helpers(opts);
  const res = await doFetch(`${BASE}/${uploadId}/finish`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ checksum: opts.checksum, passphrase: opts.passphrase || undefined }),
  });
  if (!res.ok) {
    // 400 here is about the request (e.g. no passphrase): the upload is still there.
    throw await fail(res, "Could not finish the upload", res.status === 400 ? uploadId : undefined);
  }
  for (;;) {
    const s = await doFetch(`${STATUS}/${uploadId}`, { headers: auth });
    if (!s.ok) throw await fail(s, "Could not read the upload status");
    const body = await json(s);
    if (body.status === "done") return body.backup as PartUploadResult;
    if (body.status === "failed") throw new PartUploadError(body.message || "The upload failed");
    if (body.status === "uploaded") {
      // Kept on the server, e.g. after a wrong passphrase; it expires on its own.
      throw new PartUploadError(body.message || "The upload could not be checked", uploadId);
    }
    await sleep(opts.pollMs ?? 2000);
  }
}

/** Cancel an upload kept on the server. */
export async function cancelPartUpload(uploadId: string, opts: PartUploadOptions): Promise<void> {
  const { doFetch, auth } = helpers(opts);
  await doFetch(`${BASE}/${uploadId}/cancel`, { method: "POST", headers: auth }).catch(() => {});
}

/** JS hashing blocks the page: do it in 1 MiB slices with a break in between. */
async function updateInSlices(hash: Sha256, bytes: Uint8Array): Promise<void> {
  const SLICE = 1024 * 1024;
  for (let i = 0; i < bytes.length; i += SLICE) {
    hash.update(bytes.subarray(i, i + SLICE));
    if (i + SLICE < bytes.length) await new Promise<void>((r) => setTimeout(r, 0));
  }
}

export async function uploadBackupInParts(
  file: Blob & { name?: string },
  opts: PartUploadOptions,
): Promise<PartUploadResult> {
  const { doFetch, sleep, auth, json, fail } = helpers(opts);

  const startRes = await doFetch(BASE, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ fileName: file.name ?? "backup", size: file.size }),
  });
  if (!startRes.ok) throw await fail(startRes, "Could not start the upload");
  const { uploadId, partSize, partCount } = await json(startRes);

  const sendPart = async (n: number, bytes: Uint8Array, partHash: string) => {
    for (let attempt = 1; ; attempt++) {
      let res: Response | null = null;
      try {
        res = await doFetch(`${BASE}/${uploadId}/parts/${n}`, {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/octet-stream", "X-Part-Sha256": partHash },
          body: bytes as Uint8Array<ArrayBuffer>,
        });
      } catch {
        res = null; // network error: try again
      }
      if (res?.ok) return;
      // A part that arrived damaged (400) or a server error is worth sending
      // again; any other refusal won't change.
      if (res && res.status >= 400 && res.status < 500 && res.status !== 400) {
        throw await fail(res, `Part ${n} was refused`);
      }
      if (attempt >= PART_TRIES) {
        throw res ? await fail(res, `Part ${n} failed`) : new PartUploadError(`Part ${n} could not be sent`);
      }
      await sleep(1000 * attempt);
    }
  };

  try {
    const whole = new Sha256();
    let sent = 0;
    for (let n = 1; n <= partCount; n++) {
      const bytes = new Uint8Array(await file.slice((n - 1) * partSize, n * partSize).arrayBuffer());
      const partHash = await sha256Hex(bytes);
      // Hash the part into the whole-file checksum while it is on its way, a
      // slice at a time so the page stays responsive.
      const sending = sendPart(n, bytes, partHash);
      sending.catch(() => {}); // awaited below; don't report it twice
      await updateInSlices(whole, bytes);
      await sending;
      sent += bytes.length;
      opts.onProgress?.({ phase: "sending", sentBytes: sent, totalBytes: file.size, part: n, partCount });
    }

    opts.onProgress?.({ phase: "checking", sentBytes: file.size, totalBytes: file.size, part: partCount, partCount });
    return await finishPartUpload(uploadId, { ...opts, checksum: whole.hex() });
  } catch (err) {
    if (!(err instanceof PartUploadError && err.uploadId)) await cancelPartUpload(uploadId, opts);
    throw err;
  }
}
