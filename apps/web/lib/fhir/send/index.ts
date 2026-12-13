// lib/fhir/send/index.ts
// What the lead wires in (phase 3 → P3-C): `sendStep` for the job registry's `send` slot,
// `createSendJob` and `readinessFor` for the connection routes.
//
// Two placeholders until the parallel packages merge:
// - the client factory: P3-A's signed-in FhirClient + OpenEmrApi for the connection. Register it
//   once at startup with setSendClientFactory (or replace `currentFactory` below); without one a
//   step fails with a content-free "not available yet" message;
// - P3-G's note and surgery senders: swap notesNotYetSent / surgeryNotYetSent for
//   `sendNotes` from ./notes and `sendSurgery` from ./surgeries.

import type { StepFunction } from "../jobs/types";
import { makeSendStep } from "./step";
import { notesNotYetSent, surgeryNotYetSent } from "./stubs";
import type { SendClientFactory } from "./types";

let currentFactory: SendClientFactory | null = null;

/** Register P3-A's client factory (called once at startup, or from tests). */
export function setSendClientFactory(factory: SendClientFactory | null): void {
  currentFactory = factory;
}

export const SEND_NOT_AVAILABLE = "Sending to OpenEMR is not available yet on this server";

export const sendStep: StepFunction = makeSendStep({
  clients: async (connection) => {
    if (!currentFactory) throw new Error(SEND_NOT_AVAILABLE);
    return currentFactory(connection);
  },
  sendNotes: notesNotYetSent,
  sendSurgery: surgeryNotYetSent,
}) as unknown as StepFunction;

export { createSendJob, readinessFor, parseSelection, resolveSelection } from "./job";
export { makeSendStep, connectionSystem } from "./step";
export type { SendStepDeps } from "./step";
export * from "./types";
