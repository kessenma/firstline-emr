// lib/fhir/api/readWiring.ts
//
// What P7-B adds to the API, in the shapes the lead wires in (handlers.ts, guard.ts are
// single-writer files):
//
//   handlers.ts: export const API_HANDLERS: ApiHandlers = { ...READ_API_HANDLERS, ... };
//   guard.ts:    export const guardHooks: GuardHooks = { ...READ_GUARD_HOOKS };
//                (or `Object.assign(guardHooks, READ_GUARD_HOOKS)` where the route is set up)

import type { ApiHandlers } from "./handlers";
import type { GuardHooks } from "./guard";
import { metadataHandler } from "./metadata";
import { readHandler } from "./read";
import { searchHandler } from "./search";
import { takeRateBudget } from "./rate";
import { countUsage } from "./usage";

export const READ_API_HANDLERS: Pick<ApiHandlers, "metadata" | "read" | "search"> = {
  metadata: metadataHandler,
  read: readHandler,
  search: searchHandler,
};

export const READ_GUARD_HOOKS: Required<GuardHooks> = {
  rate: (args) => takeRateBudget(args),
  usage: countUsage,
};
