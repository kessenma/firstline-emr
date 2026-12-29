// Docs: https://docs.firstline.care/clinicians/prescriptions/
// apps/web/components/patient-chart/Medications/GivenInTheatre.tsx
// "Given in theatre" at the foot of the chart's Medications: what the anesthesia record says
// was given during each of the patient's cases. Read-only. One line per dose that is not
// struck: the time, the drug, the dose and unit as typed, the route; grouped under the case
// and its day, newest case first.
//
// It is a read of the record (GET /api/anesthesia/given), never a copy: nothing here is a
// prescription or a medication order, nothing is added up and no unit is converted. It draws
// only while the anesthesia record (a beta feature) is switched on.
"use client";

import React, { useEffect, useState } from "react";
import { givenInTheatre, type GivenInTheatreSource } from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { useOrg } from "@/components/org/OrgProvider";
import { Heading, Text } from "@/components/ui/text";
import { fetchGivenInTheatre } from "@/components/patient-chart/anesthesia/anesthesiaApi";
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge";

export const GIVEN_TITLE = "Given in theatre";
export const GIVEN_INTRO = "Read from the anesthesia record. These are not prescriptions or medication orders.";
export const GIVEN_EMPTY = "Nothing charted in theatre.";
export const GIVEN_LOADING = "Loading what was given in theatre…";
export const GIVEN_FAILED = "What was given in theatre could not be loaded.";

export type GivenState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "loaded"; cases: readonly GivenInTheatreSource[] };

/** The list itself, drawn from what the route sent. */
export function GivenInTheatreList({ state }: { state: GivenState }) {
  const groups = state.status === "loaded" ? givenInTheatre(state.cases) : [];
  return (
    <section className="flex flex-col gap-3 border-t border-border p-4" data-given-in-theatre aria-label={GIVEN_TITLE}>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Heading level={3} role="cardTitle">
            {GIVEN_TITLE}
          </Heading>
          <BetaBadge />
        </div>
        <Text role="caption" tone="muted">
          {GIVEN_INTRO}
        </Text>
      </div>

      {state.status === "loading" && (
        <Text role="body" tone="muted" ariaRole="status">
          {GIVEN_LOADING}
        </Text>
      )}
      {state.status === "failed" && (
        <Text role="body" tone="default" ariaRole="alert">
          {GIVEN_FAILED}
        </Text>
      )}
      {state.status === "loaded" && groups.length === 0 && (
        <Text role="body" tone="muted" data-given-empty>
          {GIVEN_EMPTY}
        </Text>
      )}

      {groups.map((group) => (
        <div key={group.caseId} className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3" data-given-case={group.caseId}>
          <Text role="bodyStrong" tone="default" className="break-words">
            {`${group.day} · ${group.operation}`}
          </Text>
          <ul className="flex flex-col">
            {group.lines.map((line) => (
              <li
                key={line.id}
                className="grid grid-cols-[4.5rem_1fr] gap-x-3 border-b border-border py-1.5 last:border-b-0 sm:grid-cols-[4.5rem_1fr_8rem]"
                data-given-dose={line.id}
              >
                <Text role="body" tone="default" tabular>
                  {line.time}
                </Text>
                <Text role="body" tone="default" className="min-w-0 break-words">
                  {`${line.drug} ${line.amount}`}
                </Text>
                <Text role="body" tone="muted" className="col-start-2 sm:col-start-3">
                  {line.route ?? "Route not recorded"}
                </Text>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Mounted in the chart's Medications. Absent while the beta feature is off. */
export function GivenInTheatre({ patientId }: { patientId: string }) {
  const on = (useOrg().betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE);
  const [state, setState] = useState<GivenState>({ status: "loading" });

  useEffect(() => {
    if (!on || !patientId) return;
    let stale = false;
    setState({ status: "loading" });
    fetchGivenInTheatre(patientId)
      .then((res) => {
        if (!stale) setState({ status: "loaded", cases: res.cases });
      })
      .catch(() => {
        if (!stale) setState({ status: "failed" });
      });
    return () => {
      stale = true;
    };
  }, [on, patientId]);

  if (!on) return null;
  return <GivenInTheatreList state={state} />;
}

export default GivenInTheatre;
