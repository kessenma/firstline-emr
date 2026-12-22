import { describe, expect, test } from "bun:test";
import {
  canViewMedia,
  mediaOwnerFromKey,
  relativeMediaKey,
  type MediaAccessLookups,
  type MediaViewer,
  type PatientAccessFacts,
} from "./mediaAccess";
import type { MissionFileAccess } from "@firstline/shared/media";
import { CLINICIAN } from "@firstline/shared/user";

// Made-up ids.
const PATIENT = "11111111-1111-4111-8111-111111111111";
const OTHER_PATIENT = "22222222-2222-4222-8222-222222222222";
const LEAD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OUTSIDE_DOCTOR = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TRIAGE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ADMIN = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const THREAD = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const MISSION = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const OPEN_MISSION = "abababab-abab-4bab-8bab-abababababab";
const PLANNED_MISSION = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
const CALL = "12121212-1212-4212-8212-121212121212";
const GONE = "99999999-9999-4999-8999-999999999999";

const lead: MediaViewer = { userId: LEAD, email: "lead@demo.example", accountType: CLINICIAN, doctorSpecialty: ["Orthopedics"] };
const outsideDoctor: MediaViewer = { userId: OUTSIDE_DOCTOR, email: "out@demo.example", accountType: CLINICIAN, doctorSpecialty: ["Dermatology"] };
const specialtyDoctor: MediaViewer = { userId: GONE, email: "spec@demo.example", accountType: CLINICIAN, doctorSpecialty: ["Plastics"] };
const triage: MediaViewer = { userId: TRIAGE, email: "triage@demo.example", accountType: "Triage" };
const adminDoctor: MediaViewer = { userId: ADMIN, email: "admin@demo.example", accountType: CLINICIAN, isAdmin: true };

const patientFacts: PatientAccessFacts = {
  specialties: ["Plastics"],
  careTeam: [{ email: "lead@demo.example", role: CLINICIAN, isLead: true }],
  careTeamUserIds: [],
};

// The organization setting for mission files; tests that change it set it back.
let fileAccess: MissionFileAccess = "open_missions";

const lookups: MediaAccessLookups = {
  async patient(id) {
    if (id === PATIENT) return patientFacts;
    if (id === OTHER_PATIENT) return { specialties: [], careTeam: [], careTeamUserIds: [OUTSIDE_DOCTOR] };
    return null;
  },
  async telegramChat(chatId) {
    if (chatId === "900000101") return { patientId: PATIENT, patient: patientFacts, participantIds: [] };
    if (chatId === "900000202") return { patientId: null, patient: null, participantIds: [OUTSIDE_DOCTOR] };
    if (chatId === "900000303") return { patientId: null, patient: null, participantIds: [] };
    // linked to a patient whose row is gone: still the chart rule, never open to all
    if (chatId === "900000404") return { patientId: GONE, patient: null, participantIds: [] };
    return null;
  },
  async internalThreadMembers(id) {
    return id === THREAD ? [LEAD, TRIAGE] : null;
  },
  async mission(id) {
    if (id === MISSION) return { status: "completed", memberIds: [LEAD, TRIAGE] };
    if (id === OPEN_MISSION) return { status: "active", memberIds: [LEAD] };
    if (id === PLANNED_MISSION) return { status: "planned", memberIds: [] };
    return null;
  },
  async missionFileAccess() {
    return fileAccess;
  },
  async callPatientId(id) {
    return id === CALL ? PATIENT : null;
  },
  async userExists(id) {
    return [LEAD, OUTSIDE_DOCTOR, TRIAGE, ADMIN].includes(id);
  },
  async licenseOwnerId(key, scope) {
    if (scope === LEAD) return LEAD;
    if (key === "prod/medical_license/Orthopedics/2025-01-01-old.pdf") return LEAD;
    return null;
  },
  async patientIdForMediaKey(key) {
    return key === "prod/legacy-uploads/scan.pdf" ? PATIENT : null;
  },
};

const allowed = (viewer: MediaViewer, key: string) => canViewMedia(viewer, key, lookups);

describe("mediaOwnerFromKey", () => {
  test("reads the owner from the folder layout", () => {
    expect(mediaOwnerFromKey(`dev/patient-media/${PATIENT}/x.pdf`)).toEqual({ kind: "patient", patientId: PATIENT });
    expect(mediaOwnerFromKey(`prod/thumbs/patient-media/${PATIENT}/x.jpg.webp`)).toEqual({ kind: "patient", patientId: PATIENT });
    expect(mediaOwnerFromKey("prod/telegram/audio/900000101/a.ogg")).toEqual({ kind: "telegram", chatId: "900000101" });
    expect(mediaOwnerFromKey("prod/images/900000101/2026-01-01T10-00-00.jpg")).toEqual({ kind: "telegram", chatId: "900000101" });
    expect(mediaOwnerFromKey(`prod/user_pictures/${LEAD}_Haddad/p.jpg`)).toEqual({ kind: "user", userId: LEAD });
    expect(mediaOwnerFromKey(`prod/missions/${MISSION}/hospitals/General/h.jpg`)).toEqual({ kind: "mission", missionId: MISSION });
    expect(mediaOwnerFromKey(`prod/call-audio/${CALL}/a.webm`)).toEqual({ kind: "call", sessionId: CALL });
    expect(mediaOwnerFromKey("prod/admin-notifications/n.png")).toEqual({ kind: "staff" });
  });

  test("odd keys have no known owner", () => {
    for (const key of [
      "prod/backups/admin/x.json",
      "prod/setup-temp/x.csv",
      "prod/patient-media/not-a-uuid/x.pdf",
      `prod/patient-media/${PATIENT}`,
      `prod/patient-media/${PATIENT}/../../user_pictures/x.jpg`,
      `prod//patient-media/${PATIENT}/x.pdf`,
      "prod/admin-notifications/",
      "",
    ]) {
      expect(mediaOwnerFromKey(key)).toEqual({ kind: "unknown" });
    }
    expect(relativeMediaKey("prod/./x")).toBeNull();
  });
});

describe("canViewMedia", () => {
  const patientKey = `prod/patient-media/${PATIENT}/2026-scan.pdf`;

  test("patient media follows the chart rule", async () => {
    expect(await allowed(lead, patientKey)).toBe(true); // care team (JSON, by email)
    expect(await allowed(specialtyDoctor, patientKey)).toBe(true); // specialty match
    expect(await allowed(triage, patientKey)).toBe(true); // non-doctors: mission-wide
    expect(await allowed(adminDoctor, patientKey)).toBe(true);
    expect(await allowed(outsideDoctor, patientKey)).toBe(false);
    // care-team row in patient_care_team
    expect(await allowed(outsideDoctor, `prod/patient-media/${OTHER_PATIENT}/a.jpg`)).toBe(true);
    // unknown patient
    expect(await allowed(adminDoctor, `prod/patient-media/${GONE}/a.jpg`)).toBe(false);
  });

  test("thumbnails belong to their original's owner", async () => {
    expect(await allowed(lead, `prod/thumbs/patient-media/${PATIENT}/a.jpg.webp`)).toBe(true);
    expect(await allowed(outsideDoctor, `prod/thumbs/patient-media/${PATIENT}/a.jpg.webp`)).toBe(false);
  });

  test("video-call audio follows the call's patient", async () => {
    expect(await allowed(lead, `prod/call-audio/${CALL}/a.webm`)).toBe(true);
    expect(await allowed(outsideDoctor, `prod/call-audio/${CALL}/a.webm`)).toBe(false);
    expect(await allowed(adminDoctor, `prod/call-audio/${GONE}/a.webm`)).toBe(false);
  });

  test("Telegram media follows the linked patient's chart; unlinked chats: any staff member", async () => {
    expect(await allowed(lead, "prod/telegram/audio/900000101/a.ogg")).toBe(true);
    expect(await allowed(lead, "prod/images/900000101/x.jpg")).toBe(true);
    expect(await allowed(outsideDoctor, "prod/images/900000101/x.jpg")).toBe(false);
    // unlinked chat (no patient yet): any signed-in staff member
    expect(await allowed(outsideDoctor, "prod/images/900000202/x.jpg")).toBe(true);
    expect(await allowed(triage, "prod/images/900000202/x.jpg")).toBe(true);
    expect(await allowed(lead, "prod/images/900000202/x.jpg")).toBe(true);
    expect(await allowed(specialtyDoctor, "prod/telegram/photos/900000303/x.jpg")).toBe(true);
    expect(await allowed(adminDoctor, "prod/audio/900000303/a.ogg")).toBe(true);
    // linked patient's row gone: doctors outside any team stay out
    expect(await allowed(outsideDoctor, "prod/images/900000404/x.jpg")).toBe(false);
    expect(await allowed(adminDoctor, "prod/images/900000404/x.jpg")).toBe(true);
    // chat nobody knows
    expect(await allowed(adminDoctor, "prod/images/123/x.jpg")).toBe(false);
  });

  test("profile photos and feedback: the user themself or an admin", async () => {
    const photo = `prod/user_pictures/${LEAD}_Haddad/p.jpg`;
    expect(await allowed(lead, photo)).toBe(true);
    expect(await allowed(adminDoctor, photo)).toBe(true);
    expect(await allowed(triage, photo)).toBe(false);
    expect(await allowed(triage, `prod/feedback/${TRIAGE}/f.png`)).toBe(true);
    expect(await allowed(lead, `prod/feedback/${TRIAGE}/f.png`)).toBe(false);
    expect(await allowed(adminDoctor, `prod/feedback/${GONE}/f.png`)).toBe(false);
  });

  test("medical licences: the holder or an admin", async () => {
    const key = `prod/medical_license/${LEAD}/Orthopedics/l.pdf`;
    expect(await allowed(lead, key)).toBe(true);
    expect(await allowed(adminDoctor, key)).toBe(true);
    expect(await allowed(outsideDoctor, key)).toBe(false);
    const legacy = "prod/medical_license/Orthopedics/2025-01-01-old.pdf";
    expect(await allowed(lead, legacy)).toBe(true);
    expect(await allowed(triage, legacy)).toBe(false);
    expect(await allowed(adminDoctor, "prod/medical_license/Orthopedics/unknown.pdf")).toBe(false);
  });

  test("staff message attachments: participants or an admin", async () => {
    const key = `prod/internal-messages-documents/${THREAD}/d.pdf`;
    expect(await allowed(lead, key)).toBe(true);
    expect(await allowed(adminDoctor, key)).toBe(true);
    expect(await allowed(outsideDoctor, key)).toBe(false);
    expect(await allowed(adminDoctor, `prod/internal-messages-photos/${GONE}/p.jpg`)).toBe(false);
  });

  test("setting \"members\": an Available Mission's files only for its members and admins", async () => {
    fileAccess = "members";
    try {
      const sheet = `prod/missions/${OPEN_MISSION}/attachments/sheet.pdf`;
      expect(await allowed(lead, sheet)).toBe(true); // member
      expect(await allowed(adminDoctor, sheet)).toBe(true); // admin, not a member
      for (const viewer of [outsideDoctor, specialtyDoctor, triage]) {
        expect(await allowed(viewer, sheet)).toBe(false);
        expect(await allowed(viewer, `prod/missions/${PLANNED_MISSION}/hospitals/General/h.jpg`)).toBe(false);
      }
      // a finished mission stays members-only
      expect(await allowed(triage, `prod/missions/${MISSION}/attachments/sheet.pdf`)).toBe(true);
      expect(await allowed(outsideDoctor, `prod/missions/${MISSION}/attachments/sheet.pdf`)).toBe(false);
    } finally {
      fileAccess = "open_missions";
    }
  });

  test("setting \"open_missions\" (default): an Available Mission's files for every staff member", async () => {
    for (const viewer of [outsideDoctor, specialtyDoctor, triage, lead, adminDoctor]) {
      expect(await allowed(viewer, `prod/missions/${OPEN_MISSION}/attachments/sheet.pdf`)).toBe(true);
      expect(await allowed(viewer, `prod/missions/${PLANNED_MISSION}/hospitals/General/h.jpg`)).toBe(true);
    }
  });

  test("mission files of a finished mission: the mission's members or an admin", async () => {
    const sheet = `prod/missions/${MISSION}/attachments/sheet.pdf`;
    expect(await allowed(lead, sheet)).toBe(true); // member
    expect(await allowed(triage, sheet)).toBe(true); // member
    expect(await allowed(adminDoctor, sheet)).toBe(true); // admin, not a member
    expect(await allowed(outsideDoctor, sheet)).toBe(false); // not a member
    expect(await allowed(specialtyDoctor, `prod/thumbs/missions/${MISSION}/hospitals/General/h.jpg.webp`)).toBe(false);
    expect(await allowed(lead, `prod/thumbs/missions/${MISSION}/hospitals/General/h.jpg.webp`)).toBe(true);
    // mission that doesn't exist
    expect(await allowed(adminDoctor, `prod/missions/${GONE}/a.pdf`)).toBe(false);
    expect(await allowed(lead, `prod/missions/${GONE}/a.pdf`)).toBe(false);
  });

  test("admin broadcasts and branding: any staff member", async () => {
    expect(await allowed(outsideDoctor, "prod/admin-notifications/n.png")).toBe(true);
    expect(await allowed(outsideDoctor, "prod/branding/abc123/logo.png")).toBe(true);
  });

  test("unknown keys are refused, even for admins, unless a media row names a patient", async () => {
    expect(await allowed(adminDoctor, "prod/backups/admin/x.json")).toBe(false);
    expect(await allowed(adminDoctor, "random/key.pdf")).toBe(false);
    expect(await allowed(lead, "prod/legacy-uploads/scan.pdf")).toBe(true);
    expect(await allowed(outsideDoctor, "prod/legacy-uploads/scan.pdf")).toBe(false);
  });
});
