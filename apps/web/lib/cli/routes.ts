// lib/cli/routes.ts
// Every data-exchange route and command-line route, with what a command-line token may do there
// (OpenEMR plan, Phase 8 → CD5, P8-A). `scope` is the route's `cliScope` (or, for the connection
// routes, the scope of the guard's action); null means web only, with the reason. routes.test.ts
// reads the route files and fails when a route is missing here or its code says otherwise, so a
// new route can't ship without deciding.

import type { CliScopeRequirement } from "@firstline/shared/cli";

export interface CliRouteRule {
  /** e.g. "POST /api/admin/data-exchange/jobs" (folder names as in app/api). */
  route: string;
  /** What a CLI token needs here; null = refused (web only). */
  scope: CliScopeRequirement | null;
  /** Why, in a few words. Kinds checked inside the handler are named here too. */
  note: string;
}

const DX = "/api/admin/data-exchange";
const WEB_ONLY_Q147 = "web only (Q147)";

export const CLI_ROUTE_RULES: readonly CliRouteRule[] = [
  // Jobs (Phase 2 contract, CD5): listing and reading need any scope.
  { route: `GET ${DX}/jobs`, scope: "any", note: "firstline jobs" },
  { route: `POST ${DX}/jobs`, scope: "any", note: "export (export_all) or import (upload), checked per kind" },
  { route: `GET ${DX}/jobs/[id]`, scope: "any", note: "firstline jobs show" },
  { route: `POST ${DX}/jobs/[id]/step`, scope: "any", note: "the job kind's scope, checked inside" },
  { route: `POST ${DX}/jobs/[id]/confirm`, scope: "any", note: "the job kind's scope, checked inside" },
  { route: `POST ${DX}/jobs/[id]/cancel`, scope: "any", note: "the job kind's scope, checked inside" },
  { route: `POST ${DX}/jobs/[id]/undo`, scope: "any", note: "import (a pull: import or openemr), checked inside" },
  { route: `POST ${DX}/jobs/[id]/hand-over`, scope: "any", note: "CLI only; the job kind's scope, checked inside (CD16)" },
  { route: `GET ${DX}/jobs/[id]/files/[resourceType]`, scope: "export", note: "export files" },
  { route: `GET ${DX}/jobs/[id]/patient-names`, scope: null, note: "web only: names for the send screen" },
  // P8-0 additions.
  { route: `GET ${DX}/lookup`, scope: "any", note: "record numbers and mission names" },
  { route: `GET ${DX}/patients/[ref]/bundle`, scope: "export", note: "firstline export patient" },
  { route: `GET ${DX}/practitioners`, scope: null, note: "web only: People from imported files" },
  // OpenEMR connection (guard.ts → CONNECTION_CLI_SCOPES, CD12).
  { route: `GET ${DX}/connection`, scope: "openemr", note: "status" },
  { route: `POST ${DX}/connection`, scope: "openemr", note: "connect" },
  { route: `PATCH ${DX}/connection`, scope: null, note: "document category: web only (Q147)" },
  { route: `DELETE ${DX}/connection`, scope: null, note: "disconnect: web only (Q147)" },
  { route: `POST ${DX}/connection/certificate`, scope: "openemr", note: "trusted certificate check" },
  { route: `POST ${DX}/connection/test`, scope: "openemr", note: "test pull / send" },
  { route: `GET ${DX}/connection/sign-in`, scope: null, note: "the OpenEMR sign-in is a browser step (CD12)" },
  { route: `GET ${DX}/connection/callback`, scope: null, note: "the OpenEMR sign-in is a browser step (CD12)" },
  { route: `POST ${DX}/connection/pull`, scope: "openemr", note: "pull" },
  { route: `POST ${DX}/connection/readiness`, scope: "openemr", note: "send readiness" },
  { route: `POST ${DX}/connection/send`, scope: "openemr", note: "send" },
  // Automatic sending and API clients stay in the web (Q147).
  { route: `GET ${DX}/auto-send`, scope: null, note: WEB_ONLY_Q147 },
  { route: `PUT ${DX}/auto-send`, scope: null, note: WEB_ONLY_Q147 },
  { route: `GET ${DX}/auto-send/patients`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/auto-send/pause`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/auto-send/resume`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/auto-send/retry`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/auto-send/start`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/auto-send/tick`, scope: null, note: "the open page's fallback tick" },
  { route: `GET ${DX}/api-clients`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/api-clients`, scope: null, note: WEB_ONLY_Q147 },
  { route: `PUT ${DX}/api-clients/[id]`, scope: null, note: WEB_ONLY_Q147 },
  { route: `POST ${DX}/api-clients/[id]/revoke`, scope: null, note: WEB_ONLY_Q147 },
  // Command-line keys themselves: made and revoked in the web only (CD3).
  { route: `GET ${DX}/cli-keys`, scope: null, note: "keys are managed in the web" },
  { route: `POST ${DX}/cli-keys`, scope: null, note: "keys are made in the web, for oneself" },
  { route: `DELETE ${DX}/cli-keys/[id]`, scope: null, note: "keys are revoked in the web (or firstline logout)" },
];
