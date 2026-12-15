// packages/shared/src/cli/contract.ts
// The CLI contract version (OpenEMR plan, Phase 8 → CD13). `GET /api/cli/info` answers it, and a
// CLI whose major differs stops with "Download the CLI again". Raise the minor for additions an
// older CLI can ignore; raise the major when an older CLI would misread an answer.

export const CLI_CONTRACT = "1.0";

/**
 * Where each server offers the CLI that matches it (CD1, P8-E): built into the web image's
 * public/cli/, a public route in apps/web/proxy.ts. "Download the CLI again" points here.
 */
export const CLI_DOWNLOAD_PATH = "/cli/firstline.mjs";

/** The major part of a contract version ("1.0" → 1); NaN when it isn't one. */
export function contractMajor(version: string): number {
  const m = /^(\d+)\.(\d+)$/.exec(version.trim());
  return m ? Number(m[1]) : Number.NaN;
}

/** Whether a CLI built for `cliContract` can talk to a server answering `serverContract`. */
export function contractsMatch(cliContract: string, serverContract: string): boolean {
  const a = contractMajor(cliContract);
  return Number.isFinite(a) && a === contractMajor(serverContract);
}
