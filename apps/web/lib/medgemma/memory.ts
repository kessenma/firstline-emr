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
import { MEDGEMMA_FREE_MEMORY_NEEDED_GB } from "@firstline/shared/medgemma";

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
