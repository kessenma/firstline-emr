// apps/web/lib/mobileSession.test.ts
//
// The sign-in body phones parse. POST /api/auth/mobile-login answered with it
// before it moved here, and POST /api/demo/session answers with the same one,
// so its keys, their order and the token claims are pinned.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import jwt from "jsonwebtoken";
import { JWT_CONFIG } from "@/lib/jwt-config";
import { mobileAccountType, mobileSessionBody, type MobileSessionAccount } from "./mobileSession";
import { CLINICIAN } from "@firstline/shared/user";

const SECRET = "a-made-up-signing-secret";
let saved: Record<string, string | undefined> = {};

beforeAll(() => {
  saved = { JWT_SECRET: process.env.JWT_SECRET, NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET };
  process.env.JWT_SECRET = SECRET;
});
afterAll(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const account = (over: Partial<MobileSessionAccount> = {}): MobileSessionAccount => ({
  id: "00000000-0000-4000-8000-000000000001",
  email: "amira@demo.firstline.local",
  firstName: "Amira",
  lastName: "Haddad",
  accountType: "Triage",
  countries: ["Jordan"],
  languages: ["Arabic", "English"],
  doctorSpecialty: [],
  image: null,
  dob: null,
  gender: "Female",
  authorized: true,
  approvalDate: new Date("2026-08-01T10:00:00Z"),
  admin: { id: "an-admin-row" },
  settings: { id: "a-settings-row" },
  ...over,
});

describe("mobileSessionBody", () => {
  test("has the keys the phone reads, in the order it always had", () => {
    const body = mobileSessionBody(account());
    expect(Object.keys(body)).toEqual(["success", "authToken", "powerSyncToken", "token", "user"]);
    expect(Object.keys(body.user)).toEqual([
      "id",
      "email",
      "firstName",
      "lastName",
      "accountType",
      "city",
      "countries",
      "languages",
      "doctorSpecialty",
      "image",
      "isAdmin",
      "dob",
      "gender",
      "userSettingsId",
      "authorized",
      "approvalDate",
    ]);
    expect(body.success).toBe(true);
    expect(body.token).toBe(body.authToken);
    expect(body.user).toEqual({
      id: "00000000-0000-4000-8000-000000000001",
      email: "amira@demo.firstline.local",
      firstName: "Amira",
      lastName: "Haddad",
      accountType: "Triage",
      city: "",
      countries: ["Jordan"],
      languages: ["Arabic", "English"],
      doctorSpecialty: [],
      image: null,
      isAdmin: true,
      dob: null,
      gender: "Female",
      userSettingsId: "a-settings-row",
      authorized: true,
      approvalDate: "2026-08-01T10:00:00.000Z",
    });
    // Nothing about a second step, ever.
    expect(JSON.stringify(body)).not.toContain("requires2FA");
  });

  test("the API token carries the account and lasts 30 days", () => {
    const body = mobileSessionBody(
      account({ doctorSpecialty: ["Spine"], accountType: CLINICIAN, tokenVersion: 3 }),
    );
    const claims = jwt.verify(body.authToken, SECRET, { algorithms: ["HS256"] }) as Record<string, unknown>;
    expect(Object.keys(claims)).toEqual([
      "id",
      "email",
      "accountType",
      "isAdmin",
      "firstName",
      "lastName",
      "doctorSpecialty",
      "purpose",
      "tv",
      // The server's data shape number when the token was signed (lib/dataShape.ts).
      "ds",
      "iat",
      "exp",
    ]);
    // 2 since the cutover.
    expect(claims.ds).toBe(2);
    expect(claims.purpose).toBe("api_session");
    expect(claims.tv).toBe(3);
    expect(claims.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(claims.isAdmin).toBe(true);
    expect(claims.accountType).toBe(CLINICIAN);
    expect(claims.doctorSpecialty).toEqual(["Spine"]);
    expect((claims.exp as number) - (claims.iat as number)).toBe(30 * 24 * 3600);
  });

  test("the sync token has the claims the sync service checks and lasts a day", () => {
    const body = mobileSessionBody(account());
    const decoded = jwt.verify(body.powerSyncToken!, SECRET, { complete: true });
    const claims = decoded.payload as Record<string, unknown>;
    expect(decoded.header.kid).toBe(JWT_CONFIG.KID);
    expect(decoded.header.alg).toBe("HS256");
    expect(claims.sub).toBe("00000000-0000-4000-8000-000000000001");
    expect(claims.user_id).toBe(claims.sub);
    expect(claims.aud).toEqual([...JWT_CONFIG.AUDIENCE]);
    expect(claims.iss).toBe(JWT_CONFIG.ISSUER);
    expect((claims.exp as number) - (claims.iat as number)).toBe(24 * 3600);
  });

  test("an account waiting for approval gets no sync token", () => {
    const body = mobileSessionBody(
      account({ authorized: null, approvalDate: null, admin: null, settings: null }),
    );
    expect(body.powerSyncToken).toBeNull();
    expect(body.user.authorized).toBe(false);
    expect(body.user.approvalDate).toBeNull();
    expect(body.user.isAdmin).toBe(false);
    expect(body.user.userSettingsId).toBeUndefined();
    // JSON drops the undefined key, as it did before.
    expect(Object.keys(JSON.parse(JSON.stringify(body.user)))).not.toContain("userSettingsId");
  });

  test("an unknown account type is told as unknown, never as triage", () => {
    expect(mobileAccountType(CLINICIAN)).toBe(CLINICIAN);
    expect(mobileAccountType("Triage")).toBe("Triage");
    expect(mobileAccountType("Evac")).toBe("Unknown");
    expect(mobileAccountType("Nurse")).toBe("Unknown");
    expect(mobileAccountType(null)).toBe("Unknown");
    const body = mobileSessionBody(account({ accountType: "Nurse" }));
    expect(body.user.accountType).toBe("Unknown");
    expect(mobileSessionBody(account({ accountType: null })).user.accountType).toBe("Unknown");
    // The session token says the same.
    const claims = JSON.parse(Buffer.from(body.authToken.split(".")[1], "base64url").toString("utf8"));
    expect(claims.accountType).toBe("Unknown");
  });

  test("a clinician is told as the word stored today, whichever word the row holds", () => {
    expect(mobileSessionBody(account({ accountType: CLINICIAN })).user.accountType).toBe(CLINICIAN);
    expect(mobileSessionBody(account({ accountType: "Clinician" })).user.accountType).toBe(CLINICIAN);
  });
});
