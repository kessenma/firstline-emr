// scripts/sync-rig/src/preflight.ts
// Before any scenario:
// 1. the rig's @powersync/common must be the one the phone app installs: a dependency update
//    that moves one and not the other would test a sync client the app does not ship;
// 2. one headless phone starts and checks that it talks to the rig's own stack only
//    (src/phone/main.ts `init` refuses otherwise). A phone that would sync with another
//    program's PowerSync on this machine, or fall back to a built-in address, stops the whole
//    run here with one clear line instead of timing out case by case.
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { HeadlessPhone } from './headless';
import { MOBILE_SRC, RIG_DIR, type Stack } from './stack';

function refuse(why: string): never {
  console.error(`The rig refuses to start: ${why}`);
  process.exit(2);
}

/** Version of the @powersync/common a package folder resolves (its own node_modules). */
function powersyncCommonOf(dir: string): string {
  try {
    const folder = realpathSync(join(dir, 'node_modules', '@powersync', 'common'));
    return String(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version);
  } catch {
    return 'not installed';
  }
}

export function checkPowerSyncVersions(): void {
  const app = powersyncCommonOf(join(MOBILE_SRC, '..'));
  const rig = powersyncCommonOf(RIG_DIR);
  if (app !== rig) {
    refuse(
      `@powersync/common differs: the phone app has ${app}, the rig ${rig}. Move @powersync/node and ` +
        '@powersync/common in scripts/sync-rig/package.json to the release that goes with the app\'s version.',
    );
  }
}

export async function preflight(stack: Stack, outDir: string): Promise<void> {
  checkPowerSyncVersions();
  const dir = mkdtempSync(join(outDir, 'preflight-'));
  const phone = new HeadlessPhone('preflight', dir, stack);
  let why: string | null = null;
  try {
    await phone.start();
  } catch (error) {
    why = error instanceof Error ? error.message : String(error);
  } finally {
    await phone.dispose(false).catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  }
  if (why) refuse(why);
}
