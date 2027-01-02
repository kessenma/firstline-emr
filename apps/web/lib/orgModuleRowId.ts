// apps/web/lib/orgModuleRowId.ts
//
// The id of a module's switch row (`org_modules.id`), worked out from the module key, the same on
// every server, as built-in specialties' ids are (lib/specialties/builtin.ts). The table's check
// `org_modules_id_from_key` computes the same value in Postgres.

import { createHash } from "node:crypto";

export function orgModuleRowId(key: string): string {
  const hex = createHash("md5").update(`firstline:org_module:${key}`).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
