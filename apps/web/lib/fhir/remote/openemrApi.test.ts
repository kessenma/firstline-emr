import { afterEach, describe, expect, test } from "bun:test";
import { createRemoteHttp } from "./http";
import { createOpenEmrApi, readListCreateAnswer } from "./openemrApi";
import { startStub, type Stub, type StubHandler } from "./stubServer";
import { RemoteError } from "./types";

// OpenEMR's own API on a stub: answers shaped like 8.6.0's (checked on the test server, P3-G).

let stubs: Stub[] = [];
afterEach(async () => {
  await Promise.all(stubs.map((s) => s.close()));
  stubs = [];
});

const PUUID = "a3735630-4dc9-4cb8-acb4-21ca9cdae616";
const SURGERY_UUID = "a3735630-82f8-44a3-bc7d-66fa5a4fe960";

async function api(handler: StubHandler) {
  const stub = await startStub(handler);
  stubs.push(stub);
  const http = createRemoteHttp({ baseUrl: stub.baseUrl, nodeEnv: "test" });
  const apiBase = `${stub.origin}/apis/default/api`;
  return {
    stub,
    api: createOpenEmrApi({ request: (m, p, init) => http.request(m, `${apiBase}/${p}`, init) }),
  };
}

async function failure(p: Promise<unknown>): Promise<RemoteError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RemoteError) return e;
    throw e;
  }
  throw new Error("expected a RemoteError");
}

const row = (over: Record<string, unknown> = {}) => ({
  id: 54,
  uuid: SURGERY_UUID,
  title: "Made-up appendectomy",
  begdate: "2020-05-01 00:00:00",
  enddate: null,
  date: "2026-12-13 10:27:05",
  modifydate: "2026-12-13 10:27:05",
  comments: null,
  ...over,
});

describe("patient number", () => {
  test("reads pid from GET /patient/:puuid", async () => {
    const { api: a, stub } = await api((req) =>
      req.path === `/apis/default/api/patient/${PUUID}`
        ? { json: { validationErrors: [], internalErrors: [], data: { pid: 11, uuid: PUUID, last_updated: "2026-12-13 10:27:05" }, links: [] } }
        : { status: 404 },
    );
    expect(await a.patientNumericId(PUUID)).toBe("11");
    expect(await a.patientLocalUpdatedAt(PUUID)).toBe("2026-12-13 10:27:05");
    expect(stub.requests[0].method).toBe("GET");
  });

  test("an unknown patient is not_found, a refused token is auth, a broken answer is connection", async () => {
    const { api: unknown } = await api(() => ({
      status: 400,
      json: { validationErrors: { uuid: { "invalid or nonexisting value": " value x" } }, internalErrors: [], data: [], links: [] },
    }));
    const e1 = await failure(unknown.patientNumericId(PUUID));
    expect(e1.kind).toBe("not_found");
    expect(e1.message).not.toContain("value");

    const { api: refused } = await api(() => ({ status: 401, json: { error: "An error occurred" } }));
    expect((await failure(refused.patientNumericId(PUUID))).kind).toBe("auth");

    const { api: broken } = await api(() => ({ json: { data: { uuid: PUUID } } }));
    expect((await failure(broken.patientNumericId(PUUID))).kind).toBe("connection");

    const { api: busy } = await api(() => ({ status: 503, headers: { "retry-after": "7" } }));
    const e4 = await failure(busy.patientNumericId(PUUID));
    expect(e4.kind).toBe("transient");
    expect(e4.details.retryAfter).toBe(7);

    expect((await failure(busy.patientNumericId("11"))).kind).toBe("validation");
  });
});

describe("documents", () => {
  test("upload sends multipart field `document`, the file name, UTF-8 bytes and numeric pid", async () => {
    const { api: a, stub } = await api(() => ({ body: "true", headers: { "content-type": "application/json" } }));
    const text = "Patient call transcript\nمرحبا، هذا نص تجريبي\nПривіт\n";
    await a.uploadDocument("11", "medical_record", "Firstline soap 2026-12-01 abcdef12 v1.txt", new TextEncoder().encode(text), "text/plain");
    const req = stub.requests[0];
    expect(req.method).toBe("POST");
    expect(req.path).toBe("/apis/default/api/patient/11/document");
    expect(req.query.get("path")).toBe("medical_record");
    expect(String(req.headers["content-type"])).toMatch(/^multipart\/form-data; boundary=/);
    expect(req.body).toContain('Content-Disposition: form-data; name="document"; filename="Firstline soap 2026-12-01 abcdef12 v1.txt"');
    expect(req.body).toContain("Content-Type: text/plain");
    expect(req.body).toContain(text); // the stub decodes as UTF-8: Arabic and Ukrainian intact
  });

  test("a declined file (404, no body) is a validation error; a bad pid too; `false` is not success", async () => {
    const { api: declined } = await api(() => ({ status: 404 }));
    const e = await failure(declined.uploadDocument("11", "medical_record", "x.txt", new Uint8Array([1]), "text/plain"));
    expect(e.kind).toBe("validation");
    expect(e.message).toContain("didn't accept the file");

    const { api: badPid } = await api(() => ({ status: 400, json: { validationErrors: { pid: ["Invalid pid"] } } }));
    const e2 = await failure(badPid.uploadDocument("11", "medical_record", "x.txt", new Uint8Array([1]), "text/plain"));
    expect(e2.kind).toBe("validation");
    expect(e2.details.fields).toEqual(["pid"]);

    const { api: no } = await api(() => ({ json: false }));
    expect((await failure(no.uploadDocument("11", "medical_record", "x.txt", new Uint8Array([1]), "text/plain"))).kind).toBe("validation");

    expect((await failure(no.uploadDocument("a uuid", "medical_record", "x.txt", new Uint8Array([1]), "text/plain"))).kind).toBe("validation");
  });

  test("list reads the bare array; an empty (or missing) category answers 404 → []", async () => {
    const docs = [{ filename: "Firstline soap 2026-12-01 abcdef12 v1.txt", hash: "h", id: 28, mimetype: "text/plain", docdate: "2026-12-13" }];
    const { api: a, stub } = await api((req) => (req.query.get("path") === "medical_record" ? { json: docs } : { status: 404 }));
    expect(await a.listDocuments("11", "medical_record")).toEqual([
      { id: "28", filename: "Firstline soap 2026-12-01 abcdef12 v1.txt", docdate: "2026-12-13" },
    ]);
    expect(await a.listDocuments("11", "lab_report")).toEqual([]);
    expect(stub.requests[0].path).toBe("/apis/default/api/patient/11/document");

    const { api: down } = await api(() => ({ status: 500, body: "made-up server words" }));
    const e = await failure(down.listDocuments("11", "medical_record"));
    expect(e.kind).toBe("transient");
    expect(e.message).not.toContain("made-up");
  });
});

describe("surgery and medication lists", () => {
  test("create answers {id}; the uuid (FHIR id) comes from GET …/:id", async () => {
    const { api: a, stub } = await api((req) => {
      if (req.method === "POST") return { status: 201, json: { id: 54 } };
      if (req.path.endsWith("/surgery/54")) return { json: row() };
      return { status: 404 };
    });
    const r = await a.createSurgery("11", { title: "Made-up appendectomy", begdate: "2020-05-01 00:00:00", comments: "dropped" });
    expect(r).toEqual({ id: SURGERY_UUID, altId: "54", lastUpdated: null });
    expect(JSON.parse(stub.requests[0].body)).toEqual({ title: "Made-up appendectomy", begdate: "2020-05-01 00:00:00" });
    expect(stub.requests[0].path).toBe("/apis/default/api/patient/11/surgery");
  });

  test("begdate must be Y-m-d H:i:s or left out", async () => {
    const { api: a, stub } = await api(() => ({ status: 201, json: { id: 55 } }));
    const e = await failure(a.createSurgery("11", { title: "Made-up", begdate: "2020-05-01" }));
    expect(e.kind).toBe("validation");
    expect(stub.requests.length).toBe(0);
    await a.createSurgery("11", { title: "Made-up", begdate: null });
    expect(JSON.parse(stub.requests[0].body)).toEqual({ title: "Made-up" });
  });

  test("medication create answer parsing: bare, wrapped, and a failed read falls back to the row id", async () => {
    expect(readListCreateAnswer('{"id":56}')).toBe("56");
    expect(readListCreateAnswer('{"validationErrors":[],"internalErrors":[],"data":{"id":57}}')).toBe("57");
    expect(readListCreateAnswer("58")).toBe("58");
    expect(readListCreateAnswer("")).toBeNull();
    expect(readListCreateAnswer("<html>")).toBeNull();

    const medUuid = "a3735630-ad3a-486c-b368-c44093990601";
    const { api: a, stub } = await api((req) => {
      if (req.method === "POST") return { status: 201, json: { id: 56 } };
      if (req.path.endsWith("/medication/56")) return { json: row({ id: 56, uuid: medUuid, title: "Made-up ibuprofen" }) };
      return { status: 404 };
    });
    const r = await a.createMedication("11", { title: "Made-up ibuprofen", begdate: "2024-01-02 00:00:00", enddate: null, comments: "x" });
    expect(r).toEqual({ id: medUuid, altId: "56", lastUpdated: null });
    expect(stub.requests[0].path).toBe("/apis/default/api/patient/11/medication");

    const { api: noRead } = await api((req) => (req.method === "POST" ? { status: 201, json: { id: 60 } } : { status: 500 }));
    expect(await noRead.createMedication("11", { title: "Made-up" })).toEqual({ id: "60", altId: "60", lastUpdated: null });

    const { api: noId } = await api(() => ({ status: 201, json: {} }));
    expect((await failure(noId.createMedication("11", { title: "Made-up" }))).kind).toBe("connection");

    const { api: refused } = await api(() => ({ status: 400, json: { title: { "LengthBetween::TOO_SHORT": "too short" } } }));
    const e = await failure(refused.createMedication("11", { title: "M" }));
    expect(e.kind).toBe("validation");
  });

  test("update takes the numeric id: a uuid is looked up in the list first; a gone row is not_found", async () => {
    const { api: a, stub } = await api((req) => {
      if (req.method === "GET" && req.path.endsWith("/surgery")) return { json: [row(), row({ id: 55, uuid: null })] };
      if (req.method === "PUT" && req.path.endsWith("/surgery/54")) return { json: { id: "54" } };
      return { status: 404 };
    });
    expect(await a.updateSurgery("11", SURGERY_UUID, { title: "Made-up (open)", begdate: "2020-05-01 00:00:00" })).toEqual({
      id: SURGERY_UUID,
      lastUpdated: null,
    });
    const put = stub.requests.find((r) => r.method === "PUT")!;
    expect(put.path).toBe("/apis/default/api/patient/11/surgery/54");
    expect(JSON.parse(put.body)).toEqual({ title: "Made-up (open)", begdate: "2020-05-01 00:00:00", enddate: null });

    expect((await failure(a.updateSurgery("11", "a3735630-0000-4000-8000-000000000000", { title: "Made-up" }))).kind).toBe("not_found");
    expect((await failure(a.updateMedication("11", "99", { title: "Made-up" }))).kind).toBe("not_found");
  });

  test("list rows and reads; 7.0.x's 404 for an empty list is []", async () => {
    const { api: a } = await api((req) => {
      if (req.path.endsWith("/patient/11/surgery")) return { json: [row()] };
      if (req.path.endsWith("/surgery/54")) return { json: row() };
      return { status: 404 };
    });
    const rows = await a.listSurgeries("11");
    expect(rows).toEqual([
      { id: "54", uuid: SURGERY_UUID, title: "Made-up appendectomy", begdate: "2020-05-01 00:00:00", enddate: null, date: "2026-12-13 10:27:05", modifydate: "2026-12-13 10:27:05" },
    ]);
    expect((await a.getSurgery("11", SURGERY_UUID))?.id).toBe("54");
    expect(await a.getSurgery("11", "77")).toBeNull();
    expect(await a.listSurgeries("12")).toEqual([]);
  });
});

describe("prescriptions through OpenEMR's own API (Q109, V29)", () => {
  const RX_UUID = "a375e7a2-340d-41e5-873c-0f4776f9813a";
  const ok = (data: unknown, status = 200) => ({ status, json: { validationErrors: [], internalErrors: [], data, links: [] } });

  test("create posts the dose, start date and visit number; answers its uuid and row id", async () => {
    const { api: a, stub } = await api((req) => (req.method === "POST" && req.path === "/apis/default/api/prescription" ? ok({ id: 4, uuid: RX_UUID }, 201) : { status: 404 }));
    const made = await a.createPrescription!("13", {
      drug: "Made-up amoxicillin 500 mg",
      rxnormCode: "308182",
      dosage: "1 capsule, three times a day",
      instructions: "1 capsule, three times a day",
      startDate: "2026-12-14",
      encounter: "7",
    });
    expect(made).toEqual({ id: RX_UUID, altId: "4", lastUpdated: null });
    expect(JSON.parse(stub.requests[0].body)).toEqual({
      patient_id: "13",
      drug: "Made-up amoxicillin 500 mg",
      usage_category: "community",
      usage_category_title: "Home/Community",
      request_intent: "order",
      request_intent_title: "Order",
      txDate: "2026-12-14",
      start_date: "2026-12-14",
      dosage: "1 capsule, three times a day",
      drug_dosage_instructions: "1 capsule, three times a day",
      rxnorm_drugcode: "308182",
      encounter: "7",
    });
  });

  test("a refused create is a validation error; a non-numeric visit number never leaves", async () => {
    const { api: a } = await api(() => ({ status: 400, json: { validationErrors: { drug: "This field is required" }, internalErrors: [], data: [] } }));
    expect((await failure(a.createPrescription!("13", { drug: "x", dosage: null, instructions: null, startDate: null }))).kind).toBe("validation");
    const err = await failure(a.createPrescription!("13", { drug: "x", dosage: null, instructions: null, startDate: null, encounter: "7 OR 1" }));
    expect(err.message).toContain("visit number");
  });

  test("read gives the dose column and whether it is active; unknown is null", async () => {
    const { api: a } = await api((req) =>
      req.path === `/apis/default/api/prescription/${RX_UUID}`
        ? ok({ uuid: RX_UUID, drug: "Made-up amoxicillin 500 mg", active: 1, dosage: "1 capsule, three times a day" })
        : { status: 400, json: { validationErrors: { uuid: { "invalid or nonexisting value": "value" } }, internalErrors: [], data: [] } },
    );
    expect(await a.readPrescription!(RX_UUID)).toEqual({ uuid: RX_UUID, dosage: "1 capsule, three times a day", active: true });
    expect(await a.readPrescription!("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  test("stop is DELETE with the patient's uuid (OpenEMR sets it inactive)", async () => {
    const { api: a, stub } = await api(() => ok({ message: "record deleted" }));
    await a.stopPrescription!(RX_UUID, PUUID);
    expect(stub.requests[0].method).toBe("DELETE");
    expect(stub.requests[0].path).toBe(`/apis/default/api/prescription/${RX_UUID}`);
    expect(stub.requests[0].query.get("patient_uuid")).toBe(PUUID);
  });
});
