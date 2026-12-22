import { describe, expect, test } from "bun:test";
import {
  SIGNUP_UPLOAD_MAX_LICENSES,
  SIGNUP_UPLOAD_WINDOW_MINUTES,
  isAccountId,
  licenseUploadGrant,
  type LicenseUploadAccount,
} from "./licenseUploadAccess";
import { CLINICIAN } from "@firstline/shared/user";

const MINUTE = 60 * 1000;
const now = new Date("2026-01-05T09:00:00Z");
const minutesAgo = (n: number) => new Date(now.getTime() - n * MINUTE);

const DOCTOR = "aaaaaaaa-0000-4000-8000-000000000001";
const COLLEAGUE = "aaaaaaaa-0000-4000-8000-000000000002";
const ADMIN = "aaaaaaaa-0000-4000-8000-000000000003";

/** A doctor who signed up two minutes ago with two specialties and no files yet. */
function newDoctor(over: Partial<LicenseUploadAccount> = {}): LicenseUploadAccount {
  return {
    id: DOCTOR,
    accountType: CLINICIAN,
    authorized: null,
    isAdminCreated: false,
    createdAt: minutesAgo(2),
    lastLogin: null,
    doctorSpecialty: ["Spine", "Foot & Ankle"],
    medicalLicenses: null,
    ...over,
  };
}

/** The same doctor months later: approved, signed in, one licence on file. */
function settledDoctor(over: Partial<LicenseUploadAccount> = {}): LicenseUploadAccount {
  return newDoctor({
    authorized: true,
    createdAt: minutesAgo(90 * 24 * 60),
    lastLogin: minutesAgo(30),
    medicalLicenses: [{ specialty: "Spine" }],
    ...over,
  });
}

describe("licence upload: signed-in callers", () => {
  test("a person may add or replace a licence on their own account", () => {
    const self = { userId: DOCTOR, isAdmin: false };
    expect(licenseUploadGrant(self, settledDoctor(), "Spine", now)).toBe("self");
    expect(licenseUploadGrant(self, settledDoctor(), "Foot & Ankle", now)).toBe("self");
  });

  test("an admin may add one for any account", () => {
    expect(licenseUploadGrant({ userId: ADMIN, isAdmin: true }, settledDoctor(), "Spine", now)).toBe("admin");
  });

  test("a colleague may not", () => {
    const colleague = { userId: COLLEAGUE, isAdmin: false };
    expect(licenseUploadGrant(colleague, settledDoctor(), "Spine", now)).toBeNull();
    expect(licenseUploadGrant(colleague, settledDoctor(), "Foot & Ankle", now)).toBeNull();
  });

  test("an account that does not exist gets nothing, whoever asks", () => {
    expect(licenseUploadGrant(null, null, "Spine", now)).toBeNull();
    expect(licenseUploadGrant({ userId: ADMIN, isAdmin: true }, null, "Spine", now)).toBeNull();
  });
});

describe("licence upload: the sign-up step (no session)", () => {
  test("accepts one file per specialty right after sign-up", () => {
    expect(licenseUploadGrant(null, newDoctor(), "Spine", now)).toBe("signup");
    const afterFirst = newDoctor({ medicalLicenses: [{ specialty: "Spine" }] });
    expect(licenseUploadGrant(null, afterFirst, "Foot & Ankle", now)).toBe("signup");
  });

  test("works for a server's first account, which is approved when it is made", () => {
    expect(licenseUploadGrant(null, newDoctor({ authorized: true }), "Spine", now)).toBe("signup");
  });

  test("a signed-in visitor filling in the sign-up form for someone is treated the same", () => {
    const visitor = { userId: COLLEAGUE, isAdmin: false };
    expect(licenseUploadGrant(visitor, newDoctor(), "Spine", now)).toBe("signup");
  });

  test("does not replace a file that is already there", () => {
    const account = newDoctor({ medicalLicenses: [{ specialty: "Spine" }] });
    expect(licenseUploadGrant(null, account, "Spine", now)).toBeNull();
  });

  test("only for the account's own specialties", () => {
    expect(licenseUploadGrant(null, newDoctor(), "Hand & Upper Extremity", now)).toBeNull();
    expect(licenseUploadGrant(null, newDoctor({ doctorSpecialty: null }), "Spine", now)).toBeNull();
  });

  test("only for a while after sign-up", () => {
    const inTime = newDoctor({ createdAt: minutesAgo(SIGNUP_UPLOAD_WINDOW_MINUTES - 1) });
    const late = newDoctor({ createdAt: minutesAgo(SIGNUP_UPLOAD_WINDOW_MINUTES + 1) });
    const future = newDoctor({ createdAt: minutesAgo(-5) });
    expect(licenseUploadGrant(null, inTime, "Spine", now)).toBe("signup");
    expect(licenseUploadGrant(null, late, "Spine", now)).toBeNull();
    expect(licenseUploadGrant(null, future, "Spine", now)).toBeNull();
  });

  test("not once the account has signed in, was denied, or was made by an admin", () => {
    expect(licenseUploadGrant(null, newDoctor({ lastLogin: minutesAgo(1) }), "Spine", now)).toBeNull();
    expect(licenseUploadGrant(null, newDoctor({ authorized: false }), "Spine", now)).toBeNull();
    expect(licenseUploadGrant(null, newDoctor({ isAdminCreated: true }), "Spine", now)).toBeNull();
  });

  test("only for doctors", () => {
    expect(licenseUploadGrant(null, newDoctor({ accountType: "Triage" }), "Spine", now)).toBeNull();
  });

  test("the word stored after the rename is a clinician too; a word nobody knows is not", () => {
    expect(licenseUploadGrant(null, newDoctor({ accountType: "Clinician" }), "Spine", now)).toBe(
      licenseUploadGrant(null, newDoctor(), "Spine", now),
    );
    expect(licenseUploadGrant(null, newDoctor(), "Spine", now)).toBe("signup");
    for (const accountType of ["Nurse", "Evac", "Unknown", "doctor"]) {
      expect(licenseUploadGrant(null, newDoctor({ accountType }), "Spine", now)).toBeNull();
    }
  });

  test("stops at the per-account maximum", () => {
    const names = Array.from({ length: SIGNUP_UPLOAD_MAX_LICENSES + 1 }, (_, i) => `Specialty ${i + 1}`);
    const full = newDoctor({
      doctorSpecialty: names,
      medicalLicenses: names.slice(0, SIGNUP_UPLOAD_MAX_LICENSES).map((specialty) => ({ specialty })),
    });
    expect(licenseUploadGrant(null, full, names[SIGNUP_UPLOAD_MAX_LICENSES], now)).toBeNull();
  });

  test("an established account takes no file without a session", () => {
    expect(licenseUploadGrant(null, settledDoctor(), "Spine", now)).toBeNull();
    expect(licenseUploadGrant(null, settledDoctor(), "Foot & Ankle", now)).toBeNull();
  });
});

describe("account ids", () => {
  test("only UUIDs are looked up", () => {
    expect(isAccountId(DOCTOR)).toBe(true);
    expect(isAccountId(DOCTOR.toUpperCase())).toBe(true);
    expect(isAccountId("undefined")).toBe(false);
    expect(isAccountId("")).toBe(false);
    expect(isAccountId(null)).toBe(false);
    expect(isAccountId(`${DOCTOR} `)).toBe(false);
  });
});
