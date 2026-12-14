// lib/fhir/send/index.ts
// What the lead wires in (phase 3 → P3-C): `sendStep` for the job registry's `send` slot,
// `createSendJob` and `readinessFor` for the connection routes.
//
// - Clients: the connection row → P3-A's signed-in FHIR client plus OpenEMR's own API over the
//   same sign-in (P3-G, remote/openemrApi.ts). Registered by default; tests and scripts can swap
//   it with setSendClientFactory (null makes every step fail with a content-free message).
// - Notes and surgeries: P3-G's senders (./notes, ./surgeries).

import type { FhirConnection } from "@/db/schema/dataExchange";
import type { StepFunction } from "../jobs/types";
import { clientFromConnection, lockedClientFromConnection, openEmrHttpFor, type ConnectionPatch } from "../remote/connection";
import { createOpenEmrApi } from "../remote/openemrApi";
import { RemoteError } from "../remote/types";
import { sendNotes } from "./notes";
import { makeSendStep } from "./step";
import { sendSurgery } from "./surgeries";
import type { SendClientFactory, SendClients } from "./types";

type ClientOptions = Parameters<typeof clientFromConnection>[1];

export interface SendClientFactoryOptions {
  /** HTTP settings (tests and the local test server's certificate). */
  http?: ClientOptions["http"];
  /** Encryption key (tests); defaults to FHIR_CONNECTION_KEY. */
  key?: ClientOptions["key"];
  /** Writes rotated refresh tokens back to the row; defaults to the app database. */
  saveRow?: (connection: FhirConnection, patch: ConnectionPatch) => Promise<void>;
}

export const SIGN_IN_FIRST = "Sign in to OpenEMR first";

/**
 * The real factory: the stored sign-in → { fhir, api } for one connection row. Without a `saveRow`
 * override, refreshes run under the connection row's lock with the newest stored token and
 * access tokens are shared within the process (Phase 6, AD5), so a manual run and automatic
 * sending (or two web processes) never refresh with the same token.
 */
export function makeSendClientFactory(opts: SendClientFactoryOptions = {}): SendClientFactory {
  return async (connection: FhirConnection): Promise<SendClients> => {
    if (!connection.sendClientId || !connection.refreshTokenEnc) throw new RemoteError("auth", SIGN_IN_FIRST);
    const client = opts.saveRow
      ? clientFromConnection(connection, {
          saveRow: (patch) => opts.saveRow!(connection, patch),
          http: opts.http,
          key: opts.key,
        })
      : lockedClientFromConnection(connection, { http: opts.http, key: opts.key });
    return { fhir: client, api: createOpenEmrApi(openEmrHttpFor(connection, client)) };
  };
}

let currentFactory: SendClientFactory | null = makeSendClientFactory();

/** Replace the client factory (tests, scripts); null turns sending off. */
export function setSendClientFactory(factory: SendClientFactory | null): void {
  currentFactory = factory;
}

export const SEND_NOT_AVAILABLE = "Sending to OpenEMR is not available yet on this server";

export const sendStep: StepFunction = makeSendStep({
  clients: async (connection) => {
    if (!currentFactory) throw new Error(SEND_NOT_AVAILABLE);
    return currentFactory(connection);
  },
  sendNotes,
  sendSurgery,
}) as unknown as StepFunction;

/** The factory in use (the one setSendClientFactory swapped in), for automatic sending. */
export const currentSendClients: SendClientFactory = async (connection) => {
  if (!currentFactory) throw new Error(SEND_NOT_AVAILABLE);
  return currentFactory(connection);
};

export { sendNotes } from "./notes";
export { sendSurgery } from "./surgeries";
export { createSendJob, readinessFor, parseSelection, resolveSelection } from "./job";
export { makeSendStep, connectionSystem } from "./step";
export type { SendStepDeps } from "./step";
export * from "./types";
