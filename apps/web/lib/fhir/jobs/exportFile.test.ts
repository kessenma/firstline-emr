import { describe, expect, test } from "bun:test";
import { exportFileResponse, wantsStream } from "./exportFile";

const file = { resourceType: "Patient", key: "test/data-exchange/exports/job-made-up/000001-Patient.ndjson", lines: 2 };
const body = '{"resourceType":"Patient","id":"a"}\n{"resourceType":"Patient","id":"b"}\n';

function streamOf(text: string): ReadableStream<Uint8Array> {
  return new Response(text).body!;
}

describe("export file answer", () => {
  test("?stream=1 streams the file through the app, never a signed link", async () => {
    const signed: string[] = [];
    const res = await exportFileResponse(file, {
      stream: true,
      read: async (key) => (key === file.key ? { body: streamOf(body), contentLength: body.length } : null),
      sign: async (key) => {
        signed.push(key);
        return "https://storage.example.org/signed";
      },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/fhir+ndjson");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-length")).toBe(String(body.length));
    // Sent like every stored file: saved as a download, never drawn as a page.
    expect(res.headers.get("content-disposition")).toStartWith('attachment; filename="Patient.ndjson"');
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("location")).toBeNull();
    expect(await res.text()).toBe(body);
    expect(signed).toEqual([]);
  });

  test("a stored file that is gone answers 404 with a JSON error", async () => {
    const res = await exportFileResponse(file, { stream: true, read: async () => null, sign: async () => "x" });
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toContain("No such file");
  });

  test("without ?stream=1 it is the 302 to a signed link, as before", async () => {
    const res = await exportFileResponse(file, {
      stream: false,
      read: async () => {
        throw new Error("not read");
      },
      sign: async () => "https://storage.example.org/signed",
    });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://storage.example.org/signed");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  test("only 1 and true switch streaming on", () => {
    const at = (q: string) => wantsStream(new Request(`http://localhost/x${q}`));
    expect(at("?stream=1")).toBe(true);
    expect(at("?stream=true")).toBe(true);
    expect(at("?stream=0")).toBe(false);
    expect(at("")).toBe(false);
  });
});
