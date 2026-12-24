// scripts/sync-rig/src/preflight.ts
// Before any scenario: start one headless phone and let it check that it talks to the rig's
// own stack only (src/phone/main.ts `init` refuses otherwise). A phone that would sync with
// another program's PowerSync on this machine, or fall back to a built-in address, stops the
// whole run here with one clear line instead of timing out case by case.
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { HeadlessPhone } from './headless';
import type { Stack } from './stack';

export async function preflight(stack: Stack, outDir: string): Promise<void> {
  const dir = mkdtempSync(join(outDir, 'preflight-'));
  const phone = new HeadlessPhone('preflight', dir, stack);
  try {
    await phone.start();
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    console.error(`The rig refuses to start: ${why}`);
    await phone.dispose(false).catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
    process.exit(2);
  } finally {
    await phone.dispose(false).catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
}
