// The web session and specialties outside the eight compiled into the app
// (docs/features/specialties-and-demo-entry, F36 and phase G5). Until this phase lib/auth.ts
// kept only names from the compiled list, so a browser session of a person holding
// `Anesthesia`, `Mental health` or a made-up name carried no such specialty, while the server
// (lib/dal.ts reads the account on every request) already knew it. Now the session keeps what
// the person holds in the catalogue.
//
// What that changes in a browser, one test each below; what it does not change: any answer of
// the server. Chart access on the server never read the cookie's list.
//
// The database side (the cookie's list read again on every use, the real callbacks against
// real rows) is in read.db.test.ts.
import { beforeAll, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { NextAuthOptions } from "next-auth";
import { evaluateChartAccess } from "@firstline/shared/care-team";
import { CLINICIAN } from "@firstline/shared/user";
import { DoctorSpecialtyList } from "@/data/doctorSpecialty.enum";

const WEB = join(import.meta.dir, "..", "..");
const COMPILED = Object.values(DoctorSpecialtyList) as string[];
/** What lib/auth.ts did to a session's list before this phase. */
const asBefore = (names: string[]) => names.filter((name) => COMPILED.includes(name));

// Other test files replace "@/lib/auth" for the whole run (bun's mock.module). The real module
// is loaded under another specifier, which the mock doesn't replace.
let authOptions: NextAuthOptions;
beforeAll(async () => {
  const real = await import(`${new URL("../auth.ts", import.meta.url).pathname}?real`);
  ({ authOptions } = real as typeof import("@/lib/auth"));
});

const HELD = ["Anesthesia", COMPILED[0], "Made-up specialty"];

describe("a web session keeps what the person holds in the catalogue", () => {
  test("at sign-in the cookie and useSession() carry every name, in order; the compiled eight as before", async () => {
    const signIn = async (doctorSpecialty: string[]) => {
      // The callback signs the cookie's session token: a made-up secret for this call only.
      const before = process.env.NEXTAUTH_SECRET;
      process.env.NEXTAUTH_SECRET = "made-up-nextauth-secret-for-the-web-session-test";
      let token: { doctorSpecialty?: string[] };
      try {
        token = (await authOptions.callbacks!.jwt!({
          token: {},
          user: { id: "55555555-5555-4555-8555-555555555555", email: "noor@example.test", doctorSpecialty },
        } as never)) as { doctorSpecialty?: string[] };
      } finally {
        if (before === undefined) delete process.env.NEXTAUTH_SECRET;
        else process.env.NEXTAUTH_SECRET = before;
      }
      const session = (await authOptions.callbacks!.session!({
        session: { user: {}, expires: "" },
        token,
      } as never)) as { user: { doctorSpecialty?: string[] } };
      return { cookie: token.doctorSpecialty, session: session.user.doctorSpecialty };
    };
    expect(await signIn(HELD)).toEqual({ cookie: HELD, session: HELD });
    expect(asBefore(HELD)).toEqual([COMPILED[0]]);
    // For a person holding only compiled names nothing changes.
    const eight = [COMPILED[3], COMPILED[1]];
    expect(await signIn(eight)).toEqual({ cookie: eight, session: eight });
    expect(asBefore(eight)).toEqual(eight);
  });

  test("lib/auth.ts filters a session's specialties by the compiled list nowhere", () => {
    const source = readFileSync(join(WEB, "lib", "auth.ts"), "utf8");
    expect(source).not.toMatch(/Object\.values\(\s*DoctorSpecialtyList\s*\)/);
    // The two places that set the list: from the account at sign-in, from the database later.
    expect(source.match(/doctorSpecialty: \(user\.doctorSpecialty \|\| \[\]\) as DoctorSpecialtyList\[\]/g)?.length).toBe(1);
    expect(source.match(/extendedToken\.doctorSpecialty = currentRights\.doctorSpecialty as DoctorSpecialtyList\[\]/g)?.length).toBe(1);
    // And the account is read through the specialty module in both.
    expect(source).toContain("extras: personSpecialtiesExtra(),");
    expect(readFileSync(join(WEB, "lib", "webSessions.ts"), "utf8")).toContain("extras: personSpecialtiesExtra(),");
  });
});

describe("what such a session can now do in the browser", () => {
  /** The rule the patient list and the chart page run in the browser, with the session's names. */
  const browserRule = (sessionNames: string[], patientNames: string[]) =>
    evaluateChartAccess({
      accountType: CLINICIAN,
      isAdmin: false,
      userId: "55555555-5555-4555-8555-555555555555",
      userEmail: "noor@example.test",
      doctorSpecialties: sessionNames,
      patient: { specialties: patientNames, careTeam: [] },
      hasChartLook: false,
    }).allowed;

  test("the patient list opens, and the chart page shows, a patient who holds the same specialty", () => {
    // components/patient-dashboard/hooks/use-patient-table.ts (the click on a row) and
    // components/patient-chart/PatientViewModel.tsx (the page) both run this rule. The server
    // sent such a chart before too; the browser put its "ask to join" prompt over it.
    for (const shared of ["Anesthesia", "Made-up specialty"]) {
      expect(`${shared}: ${browserRule(HELD, [shared])}`).toBe(`${shared}: true`);
      expect(`${shared} before: ${browserRule(asBefore(HELD), [shared])}`).toBe(`${shared} before: false`);
    }
    // A compiled name: open before and now. No shared name: closed before and now.
    expect(browserRule(HELD, [COMPILED[0]])).toBe(true);
    expect(browserRule(asBefore(HELD), [COMPILED[0]])).toBe(true);
    expect(browserRule(HELD, [COMPILED[5]])).toBe(false);
    expect(browserRule(HELD, [])).toBe(false);
  });

  test("the screens that read the session's specialties are these, and no other", () => {
    // Each shows or sends the names: the welcome box, the settings page, and the specialty a
    // new medication order or prescription is written under (a prescription is refused
    // without one, so a person holding only `Anesthesia` could not write one on the web).
    const readsTheSession =
      /session\??\.user\??\.doctorSpecialty|\(session\??\.user as any\)\??\.doctorSpecialty|const user = session\.user\b[\s\S]*\buser\.doctorSpecialty/;
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === "node_modules" || name === ".next" || name === "api") continue;
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && readsTheSession.test(readFileSync(full, "utf8"))) {
          found.push(relative(WEB, full));
        }
      }
    };
    for (const dir of ["app", "components", "hooks", "stores"]) walk(join(WEB, dir));
    expect(found.sort()).toEqual([
      "components/home/Home.tsx",
      "components/patient-chart/Medications/med/MedOrderViewModel.ts",
      "components/patient-chart/Medications/rx/RXOrderViewModel.ts",
      "components/patient-chart/PatientViewModel.tsx",
      "components/patient-dashboard/hooks/use-patient-table.ts",
      "components/user-profile/settings/UserSettingsViewModel.ts",
    ]);
  });

  test("an order's specialty text: the names joined, where it was empty", () => {
    // As MedOrderViewModel.ts and RXOrderViewModel.ts build it from the session.
    const orderText = (names: string[] | undefined) => (Array.isArray(names) ? names.join(", ") : names || "Not Selected");
    expect(orderText(["Anesthesia"])).toBe("Anesthesia");
    expect(orderText(asBefore(["Anesthesia"]))).toBe("");
    for (const file of ["med/MedOrderViewModel.ts", "rx/RXOrderViewModel.ts"]) {
      const source = readFileSync(join(WEB, "components", "patient-chart", "Medications", file), "utf8");
      expect(source).toMatch(/Array\.isArray\(session\?\.user\?\.doctorSpecialty\)\s*\?\s*session\.user\.doctorSpecialty\.join\(", "\)/);
    }
    // The prescription route refuses an empty specialty.
    const route = readFileSync(join(WEB, "app", "api", "patient", "[id]", "medications", "rx-order", "route.ts"), "utf8");
    expect(route).toContain("if (!doctorSpecialty || lines.length === 0)");
  });
});
