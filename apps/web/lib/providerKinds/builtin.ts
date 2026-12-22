// apps/web/lib/providerKinds/builtin.ts
//
// The built-in kinds of care provider, as db/migrations/provider_kinds.sql writes them on
// every server (docs/features/clinician-roles, "The list to start with"). This list is for
// code and tests that need to name a built-in row; the SQL file is what a database gets, and
// builtin.test.ts holds the two together.
//
// These six and no more: a further kind is a clinical name and joins both files only with the
// name of the clinician who confirmed it, in the commit that adds it. The proposal's rows
// "Other" (with a profession in the person's own words) and "Not a health professional" (for
// triage accounts) are not clinical names, and are not here yet either: until they are, no
// account can hold a typed profession (users.provider_kind_other stays empty).
//
// An id is worked out from the key, so it is the same on every server: the SQL file does
// `md5('firstline:provider_kind:' || key)::uuid`, and builtinProviderKindId() does the same.
import { createHash } from "node:crypto";
import type { ProviderKindAudience } from "@firstline/shared/user";

export interface BuiltinProviderKind {
  key: string;
  /** The words shown after a person's name. */
  name: string;
  /** The key of the specialty field the kind belongs to; null: offered whatever is in use. */
  field: "anesthesia" | "mental_health" | null;
  audience: ProviderKindAudience;
  /** WHO's ISCO-08 unit group(s), as the proposal's research found them. */
  whoGroup: string | null;
  sort: number;
}

export const BUILTIN_PROVIDER_KINDS: readonly BuiltinProviderKind[] = [
  // Physician or surgeon. The one kind a "Dr." before a name goes with (Kyle, Q47).
  { key: "doctor", name: "Doctor", field: null, audience: "both", whoGroup: "2211, 2212", sort: 10 },
  { key: "clinical_officer", name: "Clinical officer or physician assistant", field: null, audience: "both", whoGroup: "2240", sort: 20 },
  { key: "nurse", name: "Nurse", field: null, audience: "both", whoGroup: "2221", sort: 30 },
  { key: "midwife", name: "Midwife", field: null, audience: "both", whoGroup: "2222", sort: 40 },
  { key: "pharmacist", name: "Pharmacist", field: null, audience: "both", whoGroup: "2262", sort: 50 },
  // Offered only while the organization uses the Anesthesia field.
  { key: "nurse_anesthetist", name: "Nurse anesthetist", field: "anesthesia", audience: "both", whoGroup: "2221", sort: 60 },
];

function idFrom(text: string): string {
  const hex = createHash("md5").update(text).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** The id of a built-in kind on every server. */
export function builtinProviderKindId(key: string): string {
  return idFrom(`firstline:provider_kind:${key}`);
}
