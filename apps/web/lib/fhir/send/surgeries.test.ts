import { describe, expect, test } from "bun:test";
import type { OpenEmrListRow } from "../remote/openemrApi";
import { RemoteError, type CreateResult, type OpenEmrApi, type UpdateResult } from "../remote/types";
import type { FhirResource } from "../types";
import { ITEM_REASONS } from "./execute";
import { memoryLinkStore } from "./memoryStore";
import { PLAN_REASONS } from "./plan";
import { REMOVED_TITLE_PREFIX, sendSurgery, surgeryEntry } from "./surgeries";
import { item, patientRow, T0 } from "./testData";
import type { ExternalLink, SendFhirClient, SendSurgeryArgs } from "./types";

// OpenEMR's surgery list as 8.6.0 keeps it (V17; P3-G on the test server): POST answers the row
// id, rows carry uuid, `date` (created) and `modifydate` in local time without a zone, PUT takes
// the row id. The server clock here runs at UTC+3 to check the offset handling.
const OFFSET_H = 3;
const local = (d: Date) => new Date(d.getTime() + OFFSET_H * 3600_000).toISOString().slice(0, 19).replace("T", " ");

class SurgeryApi implements OpenEmrApi {
  rows: OpenEmrListRow[] = [];
  creates = 0;
  updates = 0;
  clock = new Date("2026-12-13T10:00:00.000Z");
  failCreate: { error: RemoteError; afterWork: boolean } | null = null;
  withListReads = true;
  private next = 50;

  tick() {
    this.clock = new Date(this.clock.getTime() + 1000);
    return local(this.clock);
  }
  async patientNumericId() {
    return "11";
  }
  async uploadDocument() {}
  async listDocuments() {
    return [];
  }
  async createSurgery(_pid: string, entry: { title: string; begdate?: string | null }): Promise<CreateResult> {
    this.creates++;
    const f = this.failCreate;
    if (f && !f.afterWork) {
      this.failCreate = null;
      throw f.error;
    }
    const t = this.tick();
    const id = String(this.next++);
    const uuid = `a3735630-0000-4000-8000-0000000000${id}`;
    this.rows.push({ id, uuid, title: entry.title, begdate: entry.begdate ?? null, enddate: null, date: t, modifydate: t });
    if (f) {
      this.failCreate = null;
      throw f.error;
    }
    return { id: uuid, altId: id, lastUpdated: null };
  }
  async updateSurgery(_pid: string, id: string, entry: { title: string; begdate?: string | null }): Promise<UpdateResult> {
    this.updates++;
    const row = this.rows.find((r) => r.id === id || r.uuid === id);
    if (!row) throw new RemoteError("not_found", "Surgery update: not found (404)", { status: 404 });
    Object.assign(row, { title: entry.title, begdate: entry.begdate ?? null, modifydate: this.tick() });
    return { id, lastUpdated: null };
  }
  async createMedication(): Promise<CreateResult> {
    throw new Error("unused");
  }
  async updateMedication(): Promise<UpdateResult> {
    throw new Error("unused");
  }
  editThere(id: string) {
    const row = this.rows.find((r) => r.id === id)!;
    row.modifydate = this.tick();
  }
  // OpenEmrApiLists
  async listSurgeries() {
    if (!this.withListReads) throw new Error("no list reads");
    return this.rows.map((r) => ({ ...r }));
  }
  async getSurgery(_pid: string, id: string) {
    const r = this.rows.find((x) => x.id === id || x.uuid === id);
    return r ? { ...r } : null;
  }
  patientUpdated = new Date("2026-12-01T09:00:00.000Z");
  async patientLocalUpdatedAt() {
    return local(this.patientUpdated);
  }
}

function setup(initial: ExternalLink[] = []) {
  const api = new SurgeryApi();
  const links = memoryLinkStore(initial, () => api.clock);
  const fhir = {
    read: async () => ({ resourceType: "Patient", meta: { lastUpdated: api.patientUpdated.toISOString().replace(".000Z", "+00:00") } }) as FhirResource,
  } as unknown as SendFhirClient;
  const p = patientRow();
  const args = (over: Partial<SendSurgeryArgs> = {}): SendSurgeryArgs => ({
    api,
    fhir,
    links,
    pid: "11",
    patientExternalId: "a3735630-4dc9-4cb8-acb4-21ca9cdae616",
    item: item(p.id, "surgery", "Made-up appendectomy", { startDate: "2020-05-01" }),
    link: null,
    overwrite: false,
    jobId: "00000000-0000-4000-8000-000000000001",
    now: () => api.clock,
    ...over,
  });
  return { api, links, args, p };
}

const linkOf = (links: ReturnType<typeof memoryLinkStore>, id: string) => links.rows.find((r) => r.localId === id && r.resourceType === "Procedure");

describe("sending a surgery", () => {
  test("first send creates the entry and keeps uuid, row id and modifydate", async () => {
    const { api, links, args } = setup();
    const a = args();
    const r = await sendSurgery(a);
    expect(r).toEqual({ kind: "surgery", localId: a.item.id, outcome: "created" });
    expect(api.rows[0]).toMatchObject({ title: "Made-up appendectomy", begdate: "2020-05-01 00:00:00" });
    const l = linkOf(links, a.item.id)!;
    expect(l.pending).toBe(false);
    expect(l.externalId).toBe(api.rows[0].uuid!);
    expect(l.altId).toBe(api.rows[0].id);
    expect(l.version).toBe(api.rows[0].modifydate);
    expect(l.lastSyncedAt?.getTime()).toBe((a.item.updatedAt as Date).getTime());
  });

  test("an edit is an update by row id; a change made in OpenEMR is reported unless overwrite", async () => {
    const { api, links, args } = setup();
    const a = args();
    await sendSurgery(a);
    const edited = { ...a.item, text: "Made-up appendectomy (open)", updatedAt: new Date(T0.getTime() + 3600_000) };
    const link = linkOf(links, a.item.id)!;
    const r = await sendSurgery(args({ item: edited, link }));
    expect(r.outcome).toBe("updated");
    expect(api.rows[0].title).toBe("Made-up appendectomy (open)");
    expect(api.creates).toBe(1);
    expect(linkOf(links, a.item.id)!.version).toBe(api.rows[0].modifydate);

    api.editThere(api.rows[0].id);
    const r2 = await sendSurgery(args({ item: edited, link: linkOf(links, a.item.id)! }));
    expect(r2).toMatchObject({ outcome: "changed_there", reason: ITEM_REASONS.changedThere });
    expect(api.updates).toBe(1);
    const r3 = await sendSurgery(args({ item: edited, link: linkOf(links, a.item.id)!, overwrite: true }));
    expect(r3).toMatchObject({ outcome: "updated", reason: ITEM_REASONS.overwrote });
  });

  test("removed in OpenEMR: failed, never created again", async () => {
    const { api, links, args } = setup();
    const a = args();
    await sendSurgery(a);
    api.rows = [];
    const r = await sendSurgery(args({ item: a.item, link: linkOf(links, a.item.id)! }));
    expect(r).toMatchObject({ outcome: "failed", reason: ITEM_REASONS.goneThere });
    expect(api.creates).toBe(1);
  });

  test("pending link, entry found (created after the marker, server at UTC+3): adopted", async () => {
    const { api, links, args } = setup();
    const a = args();
    api.failCreate = { error: new RemoteError("transient", "Surgery create: no answer from the server"), afterWork: true };
    await expect(sendSurgery(a)).rejects.toBeInstanceOf(RemoteError);
    const pending = linkOf(links, a.item.id)!;
    expect(pending.pending).toBe(true);
    // The step retries with the same args (link null): the store's pending link is used.
    const r = await sendSurgery(a);
    expect(r).toMatchObject({ outcome: "created", reason: ITEM_REASONS.recovered });
    expect(api.creates).toBe(1);
    expect(api.rows.length).toBe(1);
    expect(linkOf(links, a.item.id)).toMatchObject({ pending: false, externalId: api.rows[0].uuid, altId: api.rows[0].id });
  });

  test("pending link, nothing there: created once", async () => {
    const { api, links, args } = setup();
    const a = args();
    await links.markPending("Procedure", a.item.id);
    const r = await sendSurgery(args({ item: a.item, link: linkOf(links, a.item.id)! }));
    expect(r.outcome).toBe("created");
    expect(r.reason).toBeUndefined();
    expect(api.creates).toBe(1);
  });

  test("pending link, only an older look-alike (someone typed it in OpenEMR): failed, pending kept", async () => {
    const { api, links, args } = setup();
    const a = args();
    api.rows.push({ id: "40", uuid: "a3735630-0000-4000-8000-000000000040", title: "made-up APPENDECTOMY", begdate: "2020-05-01 00:00:00", enddate: null, date: local(new Date("2026-12-10T08:00:00Z")), modifydate: null });
    await links.markPending("Procedure", a.item.id);
    const r = await sendSurgery(args({ item: a.item, link: linkOf(links, a.item.id)! }));
    expect(r).toMatchObject({ outcome: "failed", reason: ITEM_REASONS.recoverAmbiguous });
    expect(api.creates).toBe(0);
    expect(linkOf(links, a.item.id)!.pending).toBe(true);
  });

  test("pending link, look-alike with another date is not ours: created", async () => {
    const { api, links, args } = setup();
    const a = args();
    api.rows.push({ id: "41", uuid: null, title: "Made-up appendectomy", begdate: "2019-01-01 00:00:00", enddate: null, date: local(api.clock), modifydate: null });
    await links.markPending("Procedure", a.item.id);
    const r = await sendSurgery(args({ item: a.item, link: linkOf(links, a.item.id)! }));
    expect(r.outcome).toBe("created");
    expect(api.creates).toBe(1);
  });

  test("pending link and no way to tell the server's clock: failed, nothing created", async () => {
    const { api, links, args } = setup();
    const a = args();
    api.rows.push({ id: "42", uuid: null, title: "Made-up appendectomy", begdate: "2020-05-01 00:00:00", enddate: null, date: local(api.clock), modifydate: null });
    await links.markPending("Procedure", a.item.id);
    const noRead = { read: async () => { throw new RemoteError("not_found", "Patient read: not found (404)"); } } as unknown as SendFhirClient;
    const r = await sendSurgery(args({ item: a.item, link: linkOf(links, a.item.id)!, fhir: noRead }));
    expect(r).toMatchObject({ outcome: "failed", reason: ITEM_REASONS.recoverCannot });
    expect(api.creates).toBe(0);
  });

  test("a refused create leaves no pending link", async () => {
    const { api, links, args } = setup();
    api.failCreate = { error: new RemoteError("validation", "Surgery create refused (400): fields title", { status: 400, fields: ["title"] }), afterWork: false };
    const a = args();
    const r = await sendSurgery(a);
    expect(r.outcome).toBe("refused");
    expect(r.reason).toContain("fields title");
    expect(linkOf(links, a.item.id)).toBeUndefined();
  });

  test("entered in error after sending: marked in the title (the list has no status)", async () => {
    const { api, links, args } = setup();
    const a = args();
    await sendSurgery(a);
    const removed = { ...a.item, status: "entered_in_error" as const, updatedAt: new Date(T0.getTime() + 3600_000) };
    expect(surgeryEntry(removed).title).toBe(`${REMOVED_TITLE_PREFIX}Made-up appendectomy`);
    const r = await sendSurgery(args({ item: removed, link: linkOf(links, a.item.id)! }));
    expect(r.outcome).toBe("updated");
    expect(api.rows[0].title.startsWith(REMOVED_TITLE_PREFIX)).toBe(true);
  });

  test("titles over 255 are cut; dates go as Y-m-d H:i:s or not at all", () => {
    const p = patientRow();
    const long = surgeryEntry(item(p.id, "surgery", "x".repeat(300)));
    expect([...long.title].length).toBe(255);
    expect(long.begdate).toBeNull();
    expect(surgeryEntry(item(p.id, "surgery", "Made-up", { startDate: "2021-02-03" })).begdate).toBe("2021-02-03 00:00:00");
  });

  test("a link made by an import is never touched", async () => {
    const { api, args } = setup();
    const p = patientRow();
    const it = item(p.id, "surgery", "Made-up from OpenEMR");
    const link: ExternalLink = { resourceType: "Procedure", localId: it.id, externalId: "x", altId: "9", version: null, lastSyncedAt: null, owned: false, pending: false, createdAt: T0 };
    const r = await sendSurgery(args({ item: it, link }));
    expect(r).toMatchObject({ outcome: "unchanged", reason: PLAN_REASONS.fromOpenEmr });
    expect(api.creates + api.updates).toBe(0);
  });
});
