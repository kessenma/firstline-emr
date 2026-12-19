// apps/web/components/patient-chart/care-team/joinPrompt.ts
//
// What the chart page's join prompt (RequestChartAccessModal) is given. Two
// cases: the server refused the chart (GET /api/patient/{id} answered 403, so
// no chart was loaded and the id comes from the page's URL), or the chart
// loaded and the screen's own rule check (evaluateChartAccess) refused it.

import { getAnonymizedName } from "@firstline/shared/patient-utils";

export interface ServerRefusal {
  /** The patient id from the page's URL. */
  patientId: string;
  message: string | null;
  patientName?: string;
}

export interface JoinPromptInput {
  /** Set when the chart GET answered 403. */
  refused: ServerRefusal | null;
  /** The loaded chart's patient id ('' when no chart loaded). */
  loadedPatientId: string;
  loadedPatient?: { firstName?: string | null; lastName?: string | null } | null;
  /** The screen rule's message for a loaded chart. */
  ruleMessage: string | null;
}

export interface JoinPromptProps {
  patientId: string;
  patientName?: string;
  message: string | null;
}

export function joinPromptFor(input: JoinPromptInput): JoinPromptProps {
  if (input.refused) {
    return {
      patientId: input.refused.patientId,
      patientName: input.refused.patientName,
      message: input.refused.message,
    };
  }
  return {
    patientId: input.loadedPatientId,
    patientName: input.loadedPatient
      ? getAnonymizedName(input.loadedPatient.firstName, input.loadedPatient.lastName)
      : undefined,
    message: input.ruleMessage,
  };
}
