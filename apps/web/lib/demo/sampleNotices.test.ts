// apps/web/lib/demo/sampleNotices.test.ts
//
// A demo visitor's sample notices (notification-taps plan, D10): one of each kind the
// visitor's role gets, each pointing at the visitor's own copies, never at another visitor's
// or at the catalog's made-up ids. Pure: the planner with made-up records; the database half
// (giveSampleNotices) is exercised by the demo's database tests.
import { describe, expect, test } from "bun:test";
import {
  NOTICE_KIND_IDS,
  SAMPLE_IDS,
  noticeKind,
  noticeKindsFor,
  type NoticeKindId,
  type NoticeRole,
} from "@firstline/shared/notifications";
import { CLINICIAN, TRIAGE } from "@firstline/shared/user";
import {
  DEMO_SAMPLE_SOURCE,
  SAMPLE_MISSION_KEY,
  SAMPLE_NO_SPECIALIST_PATIENT_KEY,
  SAMPLE_PATIENT_KEY,
  SAMPLE_UNREAD,
  planDemoSamples,
  roleOf,
  sampleNoticeId,
  sampleThreadId,
  type DemoSampleRefs,
} from "./sampleNotices";
import { seedId } from "./seed";
import { demoCopyId } from "./spaces";

const NOW = new Date("2026-12-30T12:00:00.000Z");

/** A visitor: their account, their space, and their copies of what the samples name. */
function visitor(n: number) {
  const userId = `00000000-0000-4000-8000-00000000000${n}`;
  const space = `00000000-0000-4000-8000-0000000000f${n}`;
  const refs: DemoSampleRefs = {
    patientId: demoCopyId(space, seedId("patients", SAMPLE_PATIENT_KEY)),
    noSpecialistPatientId: demoCopyId(space, seedId("patients", SAMPLE_NO_SPECIALIST_PATIENT_KEY)),
    missionId: seedId("missions", SAMPLE_MISSION_KEY),
    threadId: sampleThreadId(userId),
    email: `visitor-${n}@demo.firstline.local`,
  };
  return { userId, space, refs };
}

const ROLES: Record<string, NoticeRole> = {
  "triage with admin rights (the entry's admin)": { admin: true, kind: "triage" },
  "triage without admin rights": { admin: false, kind: "triage" },
  clinician: { admin: false, kind: "clinician" },
  "clinician with admin rights": { admin: true, kind: "clinician" },
};

/** The kinds a role's samples hold: every kind it gets that the app keeps as a row. */
const expectedKinds = (role: NoticeRole): NoticeKindId[] =>
  noticeKindsFor(role).filter((k) => noticeKind(k).store === "notifications");

describe("which kinds each role gets", () => {
  for (const [label, role] of Object.entries(ROLES)) {
    test(`${label}: one of each kind its role gets, in catalog order`, () => {
      const v = visitor(1);
      const rows = planDemoSamples(v.userId, role, v.refs, NOW);
      expect(rows.map((r) => r.kind)).toEqual(expectedKinds(role));
      expect(new Set(rows.map((r) => r.kind)).size).toBe(rows.length);
    });
  }

  test("what tells the roles apart", () => {
    const kinds = (role: NoticeRole) => planDemoSamples(visitor(1).userId, role, visitor(1).refs, NOW).map((r) => r.kind);
    const triage = kinds(ROLES["triage without admin rights"]);
    const admin = kinds(ROLES["triage with admin rights (the entry's admin)"]);
    const clinician = kinds(ROLES.clinician);
    expect(triage).toContain("patient.intake_form");
    expect(triage).not.toContain("admin.new_signup");
    expect(triage).not.toContain("case_list.put_on");
    expect(admin).toContain("admin.new_signup");
    expect(admin).toContain("anesthesia.list_changed");
    expect(clinician).toContain("case_list.put_on");
    expect(clinician).toContain("patient.prescription_cancelled");
    expect(clinician).not.toContain("patient.intake_form");
    // Everyone gets their account's notices, a staff message and a missed call.
    for (const list of [triage, admin, clinician]) {
      for (const k of ["account.approved", "messages.staff_message", "call.missed", "mission.updated"] as const) expect(list).toContain(k);
    }
    // Never a kind with no row of its own: no push on a demo, no announcement row, no ring.
    for (const list of [triage, admin, clinician]) {
      for (const k of ["admin.announcement", "call.ringing", "call.stopped", "push.test", "patient.telegram_message"] as const) {
        expect(list).not.toContain(k);
      }
    }
  });

  test("the role is read from the account as it is now", () => {
    expect(roleOf({ accountType: TRIAGE, admin: true })).toEqual({ admin: true, kind: "triage" });
    expect(roleOf({ accountType: CLINICIAN, admin: false })).toEqual({ admin: false, kind: "clinician" });
  });
});

describe("each sample opens the visitor's own copy", () => {
  test("patients, mission and staff chat are the visitor's; no made-up id is left", () => {
    const v = visitor(1);
    const all = { admin: true, kind: "clinician" } as const;
    const rows = planDemoSamples(v.userId, all, v.refs, NOW);
    const madeUp = Object.values(SAMPLE_IDS);
    for (const { kind, notification: n } of rows) {
      for (const fake of madeUp) expect(`${kind}: ${n.redirectTo ?? ""} ${n.patientId ?? ""}`).not.toContain(fake);
      if (n.patientId) {
        const want = kind === "patient.specialty_no_doctors" ? v.refs.noSpecialistPatientId : v.refs.patientId;
        expect(`${kind}: ${n.patientId}`).toBe(`${kind}: ${want}`);
        if (n.redirectTo) expect(n.redirectTo).toContain(want!);
      }
      // The link the catalog builds, as the real sender stores it.
      expect(n.type).toBe(noticeKind(kind).rowType!);
      expect(n.category ?? null).toBe(noticeKind(kind).category);
      expect(n.message).toBe(noticeKind(kind).sample.message);
      expect(n.sourceId).toBe(DEMO_SAMPLE_SOURCE);
    }
    const byKind = new Map(rows.map((r) => [r.kind, r.notification]));
    expect(byKind.get("messages.staff_message")!.redirectTo).toBe(`/messages/${sampleThreadId(v.userId)}`);
    expect(byKind.get("anesthesia.lead_marked")!.redirectTo).toContain(seedId("missions", SAMPLE_MISSION_KEY));
    expect(byKind.get("patient.prescription_cancelled")!.redirectTo).toBe(`/patient/${v.refs.patientId}?section=medications`);
    expect(byKind.get("admin.two_factor_reset_request")!.redirectTo).toBe(`/admin?section=password-reset&email=${encodeURIComponent(v.refs.email!)}`);
  });

  test("two visitors: their own rows and ids, nothing of the other's", () => {
    const a = visitor(1);
    const b = visitor(2);
    const role = { admin: true, kind: "clinician" } as const;
    const rowsA = planDemoSamples(a.userId, role, a.refs, NOW);
    const rowsB = planDemoSamples(b.userId, role, b.refs, NOW);
    const idsA = new Set(rowsA.flatMap((r) => [r.notification.id, r.link.id]));
    for (const r of rowsB) {
      expect(idsA.has(r.notification.id!)).toBe(false);
      expect(idsA.has(r.link.id!)).toBe(false);
      expect(r.link.userId).toBe(b.userId);
    }
    const aText = JSON.stringify(rowsA);
    for (const theirs of [b.userId, b.refs.patientId!, b.refs.noSpecialistPatientId!, b.refs.threadId!, b.refs.email!]) {
      expect(aText).not.toContain(theirs);
    }
    expect(sampleNoticeId(a.userId, "call.missed")).not.toBe(sampleNoticeId(b.userId, "call.missed"));
  });

  test("a record that isn't there leaves its kinds out, never a link to nothing", () => {
    const v = visitor(1);
    const role = { admin: true, kind: "triage" } as const;
    const rows = planDemoSamples(v.userId, role, { ...v.refs, patientId: null, threadId: null }, NOW);
    const kinds = rows.map((r) => r.kind);
    expect(kinds).not.toContain("patient.intake_form");
    expect(kinds).not.toContain("care_team.lead_conflict_admin");
    expect(kinds).not.toContain("messages.staff_message");
    expect(kinds).toContain("patient.specialty_no_doctors");
    expect(kinds).toContain("account.approved");
  });
});

describe("how the list looks", () => {
  test(`the newest ${SAMPLE_UNREAD} unread, the rest read; a minute apart, newest first`, () => {
    const v = visitor(1);
    const rows = planDemoSamples(v.userId, ROLES.clinician, v.refs, NOW);
    expect(rows.filter((r) => !r.link.read).map((r) => r.kind)).toEqual(rows.slice(0, SAMPLE_UNREAD).map((r) => r.kind));
    for (let i = 1; i < rows.length; i++) {
      expect((rows[i - 1].notification.createdAt as Date).getTime() - (rows[i].notification.createdAt as Date).getTime()).toBe(60_000);
    }
  });

  test("every kind's sample id is fixed per account, so giving them again changes nothing", () => {
    const v = visitor(1);
    const once = planDemoSamples(v.userId, ROLES.clinician, v.refs, NOW).map((r) => r.notification.id);
    const again = planDemoSamples(v.userId, ROLES.clinician, v.refs, new Date(NOW.getTime() + 3_600_000)).map((r) => r.notification.id);
    expect(again).toEqual(once);
    expect(new Set(NOTICE_KIND_IDS.map((k) => sampleNoticeId(v.userId, k))).size).toBe(NOTICE_KIND_IDS.length);
  });
});
