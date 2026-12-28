"use client";

// What the messages' patient sheet shows a user who can't open the chart: the
// text the patient card in the message already carries (status, priority,
// hospital, specialties; the sheet's title has the anonymised name), the chart
// rule's message and a button to join the care team. No chart data is fetched
// for it.

import React from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  cardSummaryLines,
  JOIN_TO_SEE_DETAILS,
  type PatientCardPayload,
} from "@firstline/shared/patient-share";

interface PatientCardJoinPanelProps {
  card?: PatientCardPayload | null;
  /** The chart rule's message. */
  message?: string | null;
  onJoin: () => void;
}

export function PatientCardJoinPanel({ card, message, onJoin }: PatientCardJoinPanelProps) {
  return (
    <div className="flex flex-col gap-3 p-4 text-sm" data-testid="patient-card-join-panel">
      {cardSummaryLines(card).map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
      <p className="text-foreground">{message || JOIN_TO_SEE_DETAILS}</p>
      <Button intent="primary" type="button" className="w-full" onClick={onJoin}>
        <UserPlus className="h-4 w-4" />
        Join care team
      </Button>
    </div>
  );
}
