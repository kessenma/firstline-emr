import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  dobToFhirDate,
  fhirDateToStoredDob,
  fromFhirDateTime,
  parseFhirDate,
  toFhirDate,
  toFhirInstant,
} from "./dates";

// The time zone is pinned per child process (TZ in its environment), not by assigning
// process.env.TZ here: another test file replaces the whole process.env object, after which an
// assignment no longer reaches the runtime.
const DATES_MODULE = join(import.meta.dir, "dates.ts");

interface ProbeResult {
  offsetMinutes: number;
  /** What a date picker sends for 15 May 1990: local midnight as an ISO instant. */
  pickerIso: string;
  /** dobToFhirDate of each input, read in this zone. */
  fhir: Record<string, string | null>;
  /** fhirDateToStoredDob → ISO, then dobToFhirDate again. */
  back: Record<string, { stored: string | null; fhir: string | null }>;
}

function probe(tz: string, inputs: string[]): ProbeResult {
  const code = `
    const { dobToFhirDate, fhirDateToStoredDob } = await import(${JSON.stringify(DATES_MODULE)});
    const inputs = JSON.parse(process.env.DOB_INPUTS);
    const fhir = {}, back = {};
    for (const input of inputs) {
      // Writers store new Date(input), whatever the input's form.
      const f = dobToFhirDate(new Date(input)) ?? null;
      fhir[input] = f;
      const stored = fhirDateToStoredDob(f).date;
      back[input] = { stored: stored ? stored.toISOString() : null, fhir: dobToFhirDate(stored) ?? null };
    }
    console.log(JSON.stringify({
      offsetMinutes: new Date(1990, 4, 15).getTimezoneOffset(),
      pickerIso: new Date(1990, 4, 15).toISOString(),
      fhir, back,
    }));
  `;
  const run = spawnSync(process.execPath, ["-e", code], {
    env: { ...process.env, TZ: tz, DOB_INPUTS: JSON.stringify(inputs) },
    encoding: "utf8",
  });
  if (run.status !== 0) throw new Error(`probe in ${tz} failed: ${run.stderr}`);
  return JSON.parse(run.stdout.trim().split("\n").pop() as string);
}

// One zone east of Greenwich and one west (the two the plan asks for), plus the far ends.
const ZONES = ["Asia/Amman", "America/New_York"] as const;
const EXTRA_ZONES = ["Pacific/Auckland", "Pacific/Pago_Pago", "Asia/Kolkata", "UTC"] as const;
const ALL_ZONES = [...ZONES, ...EXTRA_ZONES];

describe("date of birth round trip, TZ pinned per process", () => {
  // Every zone's picker value, collected first so each can be read on a server in every zone.
  const pickerIso = Object.fromEntries(ALL_ZONES.map((tz) => [tz, probe(tz, []).pickerIso]));

  test("pinning works: local midnight differs between the two zones", () => {
    expect(pickerIso["Asia/Amman"]).toBe("1990-05-14T21:00:00.000Z");
    expect(pickerIso["America/New_York"]).toBe("1990-05-15T04:00:00.000Z");
  });

  for (const serverTz of ZONES) {
    test(`YYYY-MM-DD input, server in ${serverTz}`, () => {
      const r = probe(serverTz, ["1990-05-15", "1944-02-29"]);
      expect(r.fhir["1990-05-15"]).toBe("1990-05-15");
      expect(r.back["1990-05-15"]).toEqual({
        stored: "1990-05-15T00:00:00.000Z",
        fhir: "1990-05-15",
      });
      expect(r.fhir["1944-02-29"]).toBe("1944-02-29");
    });

    test(`ISO input from a date picker in any zone, server in ${serverTz}`, () => {
      const inputs = Object.values(pickerIso);
      const r = probe(serverTz, inputs);
      for (const iso of inputs) {
        expect(`${iso} → ${r.fhir[iso]}`).toBe(`${iso} → 1990-05-15`);
        // Import stores the same value the web writer would.
        expect(r.back[iso]).toEqual({ stored: "1990-05-15T00:00:00.000Z", fhir: "1990-05-15" });
      }
    });
  }

  test("the result never depends on the server's zone", () => {
    const input = "2001-01-01T23:30:00.000Z";
    const results = ALL_ZONES.map((tz) => probe(tz, [input]).fhir[input]);
    expect(new Set(results)).toEqual(new Set(["2001-01-02"]));
  });
});

describe("date of birth, zone-independent inputs", () => {
  test("ISO input with an explicit offset", () => {
    expect(dobToFhirDate(new Date("1990-05-15T00:00:00.000+03:00"))).toBe("1990-05-15");
    expect(dobToFhirDate(new Date("1990-05-15T00:00:00.000-05:00"))).toBe("1990-05-15");
    expect(dobToFhirDate(new Date("1990-05-15T00:00:00.000+12:00"))).toBe("1990-05-15");
    expect(dobToFhirDate("1990-05-15T00:00:00.000Z")).toBe("1990-05-15");
  });

  test("dates before 1970 and leap days", () => {
    expect(dobToFhirDate(new Date("1944-02-29"))).toBe("1944-02-29");
    expect(dobToFhirDate("1944-02-28T22:00:00.000Z")).toBe("1944-02-29");
  });

  test("missing and unreadable values give nothing", () => {
    expect(dobToFhirDate(null)).toBeUndefined();
    expect(dobToFhirDate(undefined)).toBeUndefined();
    expect(dobToFhirDate("")).toBeUndefined();
    expect(dobToFhirDate("not a date")).toBeUndefined();
  });
});

describe("toFhirDate / toFhirInstant", () => {
  test("UTC calendar date and instant", () => {
    expect(toFhirDate(new Date("2026-12-13T02:00:00Z"))).toBe("2026-12-13");
    expect(toFhirDate("2026-12-13T23:59:00-05:00")).toBe("2026-12-14");
    expect(toFhirInstant("2026-12-13T02:00:00+01:00")).toBe("2026-12-13T01:00:00.000Z");
    expect(toFhirDate(null)).toBeUndefined();
  });
});

describe("parseFhirDate", () => {
  test("precision", () => {
    expect(parseFhirDate("1990")).toEqual({
      year: 1990,
      month: null,
      day: null,
      precision: "year",
    });
    expect(parseFhirDate("1990-05")?.precision).toBe("month");
    expect(parseFhirDate("1990-05-15")?.precision).toBe("day");
    expect(parseFhirDate("1990-05-15T23:30:00+14:00")).toEqual({
      year: 1990,
      month: 5,
      day: 15,
      precision: "day",
    });
  });

  test("impossible dates are refused", () => {
    expect(parseFhirDate("1990-02-30")).toBeNull();
    expect(parseFhirDate("1990-13-01")).toBeNull();
    expect(parseFhirDate("15/05/1990")).toBeNull();
    expect(parseFhirDate("")).toBeNull();
  });

  test("partial birth dates aren't stored", () => {
    expect(fhirDateToStoredDob("1990")).toEqual({ date: null, precision: "year" });
    expect(fhirDateToStoredDob("1990-05")).toEqual({ date: null, precision: "month" });
    expect(fhirDateToStoredDob("garbage")).toEqual({ date: null, precision: null });
  });

  test("a birth date written as a dateTime keeps its written date", () => {
    const { date } = fhirDateToStoredDob("1990-05-15T23:30:00+14:00");
    expect(date?.toISOString()).toBe("1990-05-15T00:00:00.000Z");
  });
});

describe("fromFhirDateTime", () => {
  test("instants, partial values and bad input", () => {
    expect(fromFhirDateTime("2026-12-12T10:00:00+02:00")?.toISOString()).toBe(
      "2026-12-12T08:00:00.000Z",
    );
    expect(fromFhirDateTime("2026-12-12T10:00:00.25Z")?.toISOString()).toBe(
      "2026-12-12T10:00:00.250Z",
    );
    expect(fromFhirDateTime("2020")?.toISOString()).toBe("2020-01-01T00:00:00.000Z");
    expect(fromFhirDateTime("2020-02-30")).toBeNull();
    expect(fromFhirDateTime(undefined)).toBeNull();
  });
});
