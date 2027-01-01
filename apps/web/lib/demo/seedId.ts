// apps/web/lib/demo/seedId.ts
//
// The id of a seeded row, worked out from its table and key (lib/demo/seed.ts uses it for every
// row it writes). Apart from the seed so that code which only needs an id (the profile, list
// routes: lib/demo/setupMissions.ts) doesn't load the seed data. lib/demo/seed.ts re-exports it.

import { createHash } from "crypto";

// Built from a phrase at load time, so no long constant sits in the source.
const SEED_NAMESPACE = createHash("sha1")
  .update("firstline-demo-seed")
  .digest()
  .subarray(0, 16);

/**
 * The id of a seeded row: a UUID (version 5 layout) worked out from the table
 * and the row's key. The same key gives the same id on every server and after
 * every reset, so sessions, open charts, links and phone sync survive a reset.
 */
export function seedId(table: string, key: string): string {
  const bytes = createHash("sha1")
    .update(SEED_NAMESPACE)
    .update(`${table}:${key}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join("-");
}
