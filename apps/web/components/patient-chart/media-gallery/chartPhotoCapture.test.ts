// apps/web/components/patient-chart/media-gallery/chartPhotoCapture.test.ts
//
// The chart's Patient Media box. On a demo a picked picture is kept on the
// device and no request is made; on an organization's server the request is
// the one the chart always made (docs/features/demo-mode-plan.md, D10).

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { DemoUploadRefusedError, type DemoMediaInput, type DemoMediaItem } from "@/lib/demo/tryMedia";
import { sendOrKeepChartPhoto, uploadPatientPhoto } from "./chartPhotoCapture";

interface Call {
  url: string;
  init: RequestInit | undefined;
}

let calls: Call[] = [];
let answer: () => Response = () => new Response("{}", { status: 200 });
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  answer = () => new Response("{}", { status: 200 });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer();
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const PATIENT = "7d3f8e90-3d47-5257-be98-805c09624f63";
const jpg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], "wound.jpg", { type: "image/jpeg" });
const pdf = () => new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "letter.pdf", { type: "application/pdf" });

/** FormData hands back its own File object: compare what is in it. */
async function expectSameFile(got: FormDataEntryValue | null, sent: Blob & { name?: string }) {
  expect(got).toBeInstanceOf(Blob);
  const file = got as File;
  expect(file.name).toBe(sent.name ?? file.name);
  expect(file.type).toBe(sent.type);
  expect(file.size).toBe(sent.size);
  expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([...new Uint8Array(await sent.arrayBuffer())]);
}

function keeper() {
  const kept: DemoMediaInput[] = [];
  const keep = (input: DemoMediaInput): DemoMediaItem => {
    kept.push(input);
    return {
      id: `kept-${kept.length}`,
      scope: input.scope,
      kind: input.kind,
      url: "blob:test/1",
      fileName: input.fileName ?? "photo",
      mimeType: input.blob.type,
      size: input.blob.size,
      addedAt: 1,
    };
  };
  return { kept, keep };
}

describe("on a demo", () => {
  test("a picked picture is kept on the device and no request is made", async () => {
    const { kept, keep } = keeper();
    const file = jpg();
    const outcome = await sendOrKeepChartPhoto({ demo: true, patientId: PATIENT, file, keep });

    expect(calls).toEqual([]);
    expect(outcome.kind).toBe("kept");
    expect(kept).toHaveLength(1);
    expect(kept[0].scope).toBe(`chart:${PATIENT}`);
    expect(kept[0].kind).toBe("photo");
    expect(kept[0].blob).toBe(file);
    expect(kept[0].fileName).toBe("wound.jpg");
  });

  test("a document is refused in place: no request, nothing kept", async () => {
    const { kept, keep } = keeper();
    const outcome = await sendOrKeepChartPhoto({ demo: true, patientId: PATIENT, file: pdf(), keep });

    expect(calls).toEqual([]);
    expect(kept).toEqual([]);
    expect(outcome).toEqual({ kind: "refused", message: "Not available in the demo" });
  });

  test("the upload function itself refuses before any request (second line)", async () => {
    await expect(uploadPatientPhoto({ patientId: PATIENT, file: jpg(), demo: true })).rejects.toBeInstanceOf(
      DemoUploadRefusedError,
    );
    expect(calls).toEqual([]);
  });
});

describe("on an organization's server", () => {
  test("the request is the one the chart always made", async () => {
    const { kept, keep } = keeper();
    const file = jpg();
    const reply = {
      mediaId: "m1",
      filePath: `dev/patient-media/${PATIENT}/x-wound.jpg`,
      signedUrl: "https://storage.example/x",
      contentType: "image/jpeg",
    };
    answer = () => Response.json(reply);

    const outcome = await sendOrKeepChartPhoto({ demo: false, patientId: PATIENT, file, keep });

    expect(kept).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`/api/patient/${PATIENT}/upload-photo`);
    // Exactly what fetch was given before: a method and a form, no headers.
    expect(Object.keys(calls[0].init ?? {}).sort()).toEqual(["body", "method"]);
    expect(calls[0].init?.method).toBe("POST");
    const body = calls[0].init?.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect([...body.keys()]).toEqual(["file"]);
    await expectSameFile(body.get("file"), file);
    expect(outcome).toEqual({ kind: "uploaded", result: reply });
  });

  test("a document goes the same way (only a demo tells them apart)", async () => {
    const { keep } = keeper();
    answer = () => Response.json({ mediaId: "m2", filePath: "p.pdf", signedUrl: "s", contentType: "application/pdf" });
    const outcome = await sendOrKeepChartPhoto({ demo: false, patientId: PATIENT, file: pdf(), keep });
    expect(calls).toHaveLength(1);
    expect(outcome.kind).toBe("uploaded");
  });

  test("a refused upload fails with the same message as before", async () => {
    const { keep } = keeper();
    answer = () => new Response("{}", { status: 500 });
    await expect(sendOrKeepChartPhoto({ demo: false, patientId: PATIENT, file: jpg(), keep })).rejects.toThrow(
      "Failed to upload photo",
    );
    expect(calls).toHaveLength(1);
  });
});

describe("a photo of a paper anesthesia record", () => {
  const CASE = "22222222-2222-4222-8222-222222222222";

  test("goes through the same route, naming its source and its case", async () => {
    answer = () => Response.json({ mediaId: "m3", filePath: "p.jpg", signedUrl: "s", contentType: "image/jpeg" });
    const done = await uploadPatientPhoto({ patientId: PATIENT, file: jpg(), demo: false, paperPageOfCase: CASE });
    expect(done.mediaId).toBe("m3");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`/api/patient/${PATIENT}/upload-photo`);
    const body = calls[0].init?.body as FormData;
    expect([...body.keys()]).toEqual(["file", "source", "caseId"]);
    expect(body.get("source")).toBe("anesthesia_paper");
    expect(body.get("caseId")).toBe(CASE);
  });

  test("on a demo nothing is sent, as for any file", async () => {
    await expect(uploadPatientPhoto({ patientId: PATIENT, file: jpg(), demo: true, paperPageOfCase: CASE })).rejects.toBeInstanceOf(
      DemoUploadRefusedError,
    );
    expect(calls).toEqual([]);
  });

  test("a refusal is told in the route's own sentence", async () => {
    answer = () => Response.json({ error: "Made-up refusal.", details: ["Why."] }, { status: 403 });
    await expect(uploadPatientPhoto({ patientId: PATIENT, file: jpg(), demo: false, paperPageOfCase: CASE })).rejects.toThrow("Made-up refusal. Why.");
    answer = () => new Response("not json", { status: 500 });
    await expect(uploadPatientPhoto({ patientId: PATIENT, file: jpg(), demo: false, paperPageOfCase: CASE })).rejects.toThrow("The page could not be added.");
  });
});
