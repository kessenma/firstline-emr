// apps/web/lib/medgemma/memory.ts
//
// Free memory before a batch on this server (docs/features/medgemma, R5, D10). Only when the
// admin says the model runs on this server: under 4 GB available, the batch waits for the next
// slot and the admins are told once a day ("MedGemma waited: 2 GB free, it needs 4").
//
// What counts is Linux's MemAvailable in /proc/meminfo, which a container sees for the whole
// server (the figure the README's 8 GB ARM run used). Where there is no /proc/meminfo (a Mac
// running the dev server), the free figure is unknown and the batch runs.
import { readFile } from "node:fs/promises";
import { MEDGEMMA_FREE_MEMORY_NEEDED_GB, MEDGEMMA_MIDBATCH_MAX_PRESSURE, MEDGEMMA_MIDBATCH_MIN_FREE_GB } from "@firstline/shared/medgemma";

const GB = 1024 ** 3;

/** MemAvailable in bytes from the text of /proc/meminfo, or null. */
export function parseMemAvailable(text: string): number | null {
  const m = /^MemAvailable:\s+(\d+)\s*kB/m.exec(text);
  return m ? Number(m[1]) * 1024 : null;
}

export async function readFreeMemoryBytes(read: () => Promise<string> = () => readFile("/proc/meminfo", "utf8")): Promise<number | null> {
  try {
    return parseMemAvailable(await read());
  } catch {
    return null;
  }
}

/** One decimal, in GB. */
export const asGb = (bytes: number) => Math.floor((bytes / GB) * 10) / 10;

export type MemoryDecision =
  | { run: true; freeGb: number | null }
  | { run: false; freeGb: number; detail: string };

/** Whether a batch may start on this server, and the admins' line when it may not. */
export function decideOnMemory(freeBytes: number | null): MemoryDecision {
  if (freeBytes === null) return { run: true, freeGb: null };
  const freeGb = asGb(freeBytes);
  if (freeBytes >= MEDGEMMA_FREE_MEMORY_NEEDED_GB * GB) return { run: true, freeGb };
  return {
    run: false,
    freeGb,
    detail: `MedGemma waited: ${freeGb} GB free, it needs ${MEDGEMMA_FREE_MEMORY_NEEDED_GB}`,
  };
}

// ── Before every patient (Builds and the model) ────────────────────────────────────────────
// A build started any other way than through the hold (Coolify's dashboard, a git auto-deploy,
// a backup, another app) shows here: available memory under the mid-batch floor, or programs
// waiting for memory (Linux's pressure figure, PSI). /proc/pressure/memory is the whole server's,
// as /proc/meminfo is, also inside a container; kernels without PSI have no such file.

/** `some avg10` from the text of /proc/pressure/memory, or null. */
export function parsePressureSomeAvg10(text: string): number | null {
  const m = /^some\s+avg10=(\d+(?:\.\d+)?)/m.exec(text);
  return m ? Number(m[1]) : null;
}

export async function readMemoryPressure(read: () => Promise<string> = () => readFile("/proc/pressure/memory", "utf8")): Promise<number | null> {
  try {
    return parsePressureSomeAvg10(await read());
  } catch {
    return null;
  }
}

export type MidBatchDecision =
  | { run: true }
  | { run: false; reason: "memory" | "pressure"; freeGb: number | null; pressure: number | null };

/** May the batch go on to the next patient? Unknown figures never pause it. */
export function decideMidBatch(freeBytes: number | null, pressure: number | null): MidBatchDecision {
  const freeGb = freeBytes === null ? null : asGb(freeBytes);
  if (freeBytes !== null && freeBytes < MEDGEMMA_MIDBATCH_MIN_FREE_GB * GB) return { run: false, reason: "memory", freeGb, pressure };
  if (pressure !== null && pressure > MEDGEMMA_MIDBATCH_MAX_PRESSURE) return { run: false, reason: "pressure", freeGb, pressure };
  return { run: true };
}
