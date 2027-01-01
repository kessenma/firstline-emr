// apps/web/lib/modules.test.ts
// The server side of the modules seam (lib/modules.ts): what the profile carries, what gates
// read, and the refusal. Readers are swapped for stand-ins in place (no mock.module, which would
// last for the whole run) and put back after each test.
import { afterEach, describe, expect, test } from "bun:test";
import { ANESTHESIA_RECORD_FEATURE, featureOffMessage } from "@firstline/shared/beta-features";
import { moduleOffMessage } from "@firstline/shared/modules";
import {
  enabledModules,
  isModuleEnabled,
  moduleOffBody,
  moduleOffRefusal,
  moduleReaders,
  noticeModule,
  profileSwitches,
  type ModuleSwitchRow,
} from "./modules";

const real = { ...moduleReaders };
afterEach(() => Object.assign(moduleReaders, real));

/** Stand-ins: the Beta switch on or off, stored module rows, and a count of Beta reads. */
function given(opts: { beta: boolean; rows?: ModuleSwitchRow[]; betaThrows?: boolean }) {
  const reads = { betaFeature: 0 };
  moduleReaders.betaFeatures = async () => {
    if (opts.betaThrows) throw new Error("database down");
    return opts.beta ? [ANESTHESIA_RECORD_FEATURE] : [];
  };
  moduleReaders.betaFeature = async () => {
    reads.betaFeature += 1;
    return opts.beta;
  };
  moduleReaders.switchRows = async () => opts.rows ?? [];
  return reads;
}

describe("the profile's switch fields (one helper for the API and the layout)", () => {
  test("no stored switch, Beta off: surgery on, as today", async () => {
    given({ beta: false });
    expect(await profileSwitches()).toEqual({ betaFeatures: [], modules: ["surgery"] });
    expect(await enabledModules()).toEqual(["surgery"]);
  });

  test("no stored switch, Beta on: surgery and the anesthesia record", async () => {
    given({ beta: true });
    expect(await profileSwitches()).toEqual({
      betaFeatures: [ANESTHESIA_RECORD_FEATURE],
      modules: ["surgery", "anesthesia_record"],
    });
  });

  test("never throws: a failed read gives the defaults", async () => {
    given({ beta: true, betaThrows: true });
    moduleReaders.switchRows = async () => {
      throw new Error("no table");
    };
    expect(await profileSwitches()).toEqual({ betaFeatures: [], modules: ["surgery"] });
  });

  test("a stored switch (Phase 1) turns surgery off, and the anesthesia record with it", async () => {
    given({ beta: true, rows: [{ key: "surgery", enabled: false }] });
    expect(await profileSwitches()).toEqual({ betaFeatures: [ANESTHESIA_RECORD_FEATURE], modules: [] });
  });
});

describe("isModuleEnabled (gates, pages, the sweep, the sender)", () => {
  test("surgery is on with today's data and costs no Beta read", async () => {
    const reads = given({ beta: false });
    expect(await isModuleEnabled("surgery")).toBe(true);
    expect(reads.betaFeature).toBe(0);
  });

  test("the anesthesia record follows its Beta switch while surgery is on", async () => {
    given({ beta: true });
    expect(await isModuleEnabled("anesthesia_record")).toBe(true);
    given({ beta: false });
    expect(await isModuleEnabled("anesthesia_record")).toBe(false);
  });

  test("the anesthesia record is off while surgery is off, whatever its Beta switch", async () => {
    const reads = given({ beta: true, rows: [{ key: "surgery", enabled: false }] });
    expect(await isModuleEnabled("surgery")).toBe(false);
    expect(await isModuleEnabled("anesthesia_record")).toBe(false);
    expect(reads.betaFeature).toBe(0);
  });
});

describe("refusals (D10)", () => {
  test("the anesthesia record's refusal is word for word the Beta gate's old one", async () => {
    given({ beta: false });
    expect(await moduleOffRefusal("anesthesia_record")).toEqual({
      error: featureOffMessage(ANESTHESIA_RECORD_FEATURE),
      code: "feature_off",
    });
  });

  test("with surgery off, the anesthesia refusal names surgery (switch that on first)", async () => {
    given({ beta: true, rows: [{ key: "surgery", enabled: false }] });
    expect(await moduleOffRefusal("anesthesia_record")).toEqual(moduleOffBody("surgery"));
    expect(moduleOffBody("surgery").error).toBe(moduleOffMessage("surgery"));
  });

  test("a module that is on is not refused", async () => {
    given({ beta: true });
    expect(await moduleOffRefusal("surgery")).toBeNull();
    expect(await moduleOffRefusal("anesthesia_record")).toBeNull();
  });
});

describe("the module of a notice (D12)", () => {
  test("a named kind takes its module from the catalog", () => {
    expect(noticeModule({ notice: "case_list.put_on", category: "case_list" })).toBe("surgery");
    expect(noticeModule({ notice: "anesthesia.request_closed", category: "case_list" })).toBe("anesthesia_record");
    expect(noticeModule({ notice: "anesthesia.list_changed" })).toBe("anesthesia_record");
    expect(noticeModule({ notice: "patient.created", category: "patient_action" })).toBeNull();
  });

  test("a case-list notice that names no kind belongs to surgery, as before the catalog said", () => {
    expect(noticeModule({ category: "case_list" })).toBe("surgery");
  });

  test("other notices belong to no module", () => {
    expect(noticeModule({ category: "patient_actions" })).toBeNull();
    expect(noticeModule({})).toBeNull();
  });
});
