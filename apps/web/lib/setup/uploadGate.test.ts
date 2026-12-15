import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { _resetSetupCodeFailures } from "./setupCode";
import { readSetupUpload, SETUP_CODE_HEADER } from "./uploadGate";

/** A multipart request whose body records whether anyone read it. */
function upload(opts: { code?: string; size?: number; declare?: boolean } = {}) {
  const form = new FormData();
  form.append("passphrase", "a long made-up passphrase");
  form.append("file", new File([new Uint8Array(opts.size ?? 100)], "b.firstline-backup"));
  const encoded = new Response(form);
  const contentType = encoded.headers.get("content-type")!;
  const state = { read: false };
  let bytes: Uint8Array | null = null;
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        state.read = true;
        bytes ??= new Uint8Array(await encoded.arrayBuffer());
        controller.enqueue(bytes);
        controller.close();
      },
    },
    { highWaterMark: 0 },
  );
  const headers: Record<string, string> = { "content-type": contentType };
  if (opts.code !== undefined) headers[SETUP_CODE_HEADER] = opts.code;
  if (opts.declare !== false) headers["content-length"] = String((opts.size ?? 100) + 400);
  const request = new Request("http://test.local/api/setup/upload-and-preview", {
    method: "POST",
    headers,
    body,
    // @ts-expect-error streamed body
    duplex: "half",
  });
  return { request, state };
}

const emptyDb = { userCount: async () => 0, maxBytes: 10_000 };

describe("setup upload gate", () => {
  beforeEach(() => {
    process.env.FIRSTLINE_SETUP_CODE = "made-up-setup-code";
    _resetSetupCodeFailures();
  });
  afterEach(() => {
    delete process.env.FIRSTLINE_SETUP_CODE;
    _resetSetupCodeFailures();
  });

  test("refuses on a database that has users, before reading", async () => {
    const { request, state } = upload({ code: "made-up-setup-code" });
    const r = await readSetupUpload(request, { ...emptyDb, userCount: async () => 3 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(403);
    expect(state.read).toBe(false);
  });

  test("checks the setup code before reading the body", async () => {
    for (const code of [undefined, "wrong-code"]) {
      const { request, state } = upload({ code });
      const r = await readSetupUpload(request, emptyDb);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.status).toBe(403);
        expect(r.body.setupCodeRequired).toBe(true);
      }
      expect(state.read).toBe(false);
    }
  });

  test("refuses a declared size over the cap before reading", async () => {
    const { request, state } = upload({ code: "made-up-setup-code", size: 20_000 });
    const r = await readSetupUpload(request, emptyDb);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(413);
      expect(r.body.message).toMatch(/BACKUP_SINGLE_UPLOAD_MAX_MB/);
    }
    expect(state.read).toBe(false);
  });

  test("stops a body without a declared size once it passes the cap", async () => {
    const { request } = upload({ code: "made-up-setup-code", size: 20_000, declare: false });
    const r = await readSetupUpload(request, emptyDb);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(413);
  });

  test("reads a file under the cap", async () => {
    const { request, state } = upload({ code: "made-up-setup-code", size: 5_000 });
    const r = await readSetupUpload(request, emptyDb);
    expect(state.read).toBe(true);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const form = await r.body.formData();
      expect((form.get("file") as File).size).toBe(5_000);
      expect(form.get("passphrase")).toBe("a long made-up passphrase");
    }
  });
});
