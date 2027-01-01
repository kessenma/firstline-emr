// app/api/admin/data-exchange/auto-send/_lib/handlers.ts
// The admin routes for automatic sending (lib/fhir/autosend/api.ts → AUTO_SEND_ROUTES): the
// admin check (401 signed out, 403 not an admin), the body/query check (400), then the work in
// lib/fhir/autosend/admin.ts. The work is passed in so the route test runs without a database.
// Every answer is `no-store`: the card polls them.

import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { withAdmin, type AdminDeps, type AdminOptions } from "@/lib/fhir/jobs/http";
import type {
  AutoSendSettingsRequest,
  AutoSendStatus,
  QueueListResponse,
  RetryRequest,
  StartChoiceRequest,
  StartChoiceResponse,
  TickAnswer,
} from "@/lib/fhir/autosend/api";
import type { SendJobActor } from "@/lib/fhir/send/job";
import {
  chooseStart,
  getAutoSendStatus,
  listQueue,
  pauseAutoSend,
  resumeAutoSend,
  retryAutoSend,
  updateAutoSendSettings,
  parseQueueQuery,
  parseRetryRequest,
  parseSettingsRequest,
  parseStartChoice,
  type QueueQuery,
} from "@/lib/fhir/autosend/admin";

export interface AutoSendWork {
  status(): Promise<AutoSendStatus>;
  update(actor: SendJobActor, body: AutoSendSettingsRequest): Promise<AutoSendStatus>;
  start(actor: SendJobActor, body: StartChoiceRequest): Promise<StartChoiceResponse>;
  pause(actor: SendJobActor): Promise<AutoSendStatus>;
  resume(actor: SendJobActor): Promise<AutoSendStatus>;
  retry(actor: SendJobActor, body: RetryRequest): Promise<AutoSendStatus>;
  tick(): Promise<TickAnswer>;
  list(query: QueueQuery): Promise<QueueListResponse>;
}

export interface AutoSendRouteDeps extends AdminDeps {
  work: AutoSendWork;
}

/** What a route file adds: the scope a command-line key needs there (none = web only). */
export type RouteCli = Pick<AdminOptions, "cliScope">;

const realWork: AutoSendWork = {
  status: () => getAutoSendStatus(),
  update: (actor, body) => updateAutoSendSettings(actor, body),
  start: (actor, body) => chooseStart(actor, body),
  pause: (actor) => pauseAutoSend(actor),
  resume: (actor) => resumeAutoSend(actor),
  retry: (actor, body) => retryAutoSend(actor, body),
  // The admin page standing in for a silent telegram-bots container (AD3); loaded on first use.
  tick: async () => {
    const [{ runTick }, { getServerBaseUrl }] = await Promise.all([
      import("@/lib/fhir/autosend/tick"),
      import("@/lib/org/serverUrl"),
    ]);
    return runTick({ from: "admin_page", serverUrl: getServerBaseUrl() });
  },
  list: (query) => listQueue(query),
};

const NO_STORE = { "Cache-Control": "no-store" };

function ok(body: unknown): Response {
  return Response.json(body, { headers: NO_STORE });
}

async function readJson(request: Request, optional = false): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) {
    if (optional) return undefined;
    throw new JobApiError(400, "Send a JSON body");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new JobApiError(400, "Send a JSON body");
  }
}

export function autoSendHandlers(deps: Partial<AutoSendRouteDeps> = {}) {
  const { work: w, ...admin } = deps;
  const work = { ...realWork, ...w };
  // The route file passes `{ cliScope }` where a command-line key may call it (lib/cli/routes.ts).
  const opts = (route: RouteCli) => ({ ...admin, ...route });
  return {
    /** GET /auto-send */
    status: (request: Request, route: RouteCli = {}) => withAdmin(request, async () => ok(await work.status()), opts(route)),
    /** PUT /auto-send */
    update: (request: Request, route: RouteCli = {}) =>
      withAdmin(request, async (actor) => ok(await work.update(actor, parseSettingsRequest(await readJson(request)))), opts(route)),
    /** POST /auto-send/start */
    start: (request: Request, route: RouteCli = {}) =>
      withAdmin(request, async (actor) => ok(await work.start(actor, parseStartChoice(await readJson(request)))), opts(route)),
    /** POST /auto-send/pause */
    pause: (request: Request) => withAdmin(request, async (actor) => ok(await work.pause(actor)), admin),
    /** POST /auto-send/resume */
    resume: (request: Request) => withAdmin(request, async (actor) => ok(await work.resume(actor)), admin),
    /** POST /auto-send/retry (body optional: no body = every failed and needs-attention row) */
    retry: (request: Request) =>
      withAdmin(request, async (actor) => ok(await work.retry(actor, parseRetryRequest(await readJson(request, true)))), admin),
    /** POST /auto-send/tick */
    tick: (request: Request) => withAdmin(request, async () => ok(await work.tick()), admin),
    /** GET /auto-send/patients?state=&cursor= */
    list: (request: Request) => withAdmin(request, async () => ok(await work.list(parseQueueQuery(request.url))), admin),
  };
}

export const handlers = autoSendHandlers();
