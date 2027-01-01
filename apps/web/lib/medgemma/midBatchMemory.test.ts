// The mid-batch memory check (docs/features/medgemma, Builds and the model): available memory
// and Linux's memory pressure, read before every patient when the model runs on this server.
// No database, no model.
import { describe, expect, test } from "bun:test";
import { decideMidBatch, parsePressureSomeAvg10, readMemoryPressure } from "./memory";

const GB = 1024 ** 3;

describe("memory pressure (/proc/pressure/memory)", () => {
  const text = "some avg10=23.51 avg60=4.10 avg300=0.88 total=123456\nfull avg10=11.00 avg60=1.00 avg300=0.20 total=6543\n";

  test("reads `some avg10`", () => {
    expect(parsePressureSomeAvg10(text)).toBe(23.51);
    expect(parsePressureSomeAvg10("some avg10=0.00 avg60=0.00 avg300=0.00 total=0\n")).toBe(0);
  });

  test("odd text: unknown", () => {
    expect(parsePressureSomeAvg10("")).toBeNull();
    expect(parsePressureSomeAvg10("full avg10=3.00 avg60=0 avg300=0 total=1")).toBeNull();
  });

  test("a server without the file (no PSI, a Mac): unknown, no throw", async () => {
    expect(await readMemoryPressure(async () => text)).toBe(23.51);
    expect(await readMemoryPressure(async () => Promise.reject(new Error("ENOENT")))).toBeNull();
  });
});

describe("the mid-batch decision", () => {
  test("enough memory and a quiet server: run", () => {
    expect(decideMidBatch(3 * GB, 0.4)).toEqual({ run: true });
    expect(decideMidBatch(1.5 * GB, 20)).toEqual({ run: true });
  });

  test("under 1.5 GB available: pause for memory, with the figure", () => {
    expect(decideMidBatch(1.2 * GB, 0)).toEqual({ run: false, reason: "memory", freeGb: 1.2, pressure: 0 });
    expect(decideMidBatch(1.49 * GB, null)).toEqual({ run: false, reason: "memory", freeGb: 1.4, pressure: null });
  });

  test("pressure over 20: pause for pressure even with memory available", () => {
    expect(decideMidBatch(2.4 * GB, 31.5)).toEqual({ run: false, reason: "pressure", freeGb: 2.4, pressure: 31.5 });
  });

  test("nothing can be read (no /proc): run", () => {
    expect(decideMidBatch(null, null)).toEqual({ run: true });
    expect(decideMidBatch(null, 45)).toEqual({ run: false, reason: "pressure", freeGb: null, pressure: 45 });
  });
});
