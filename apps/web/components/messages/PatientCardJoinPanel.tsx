"use client";

// What the messages' patient sheet shows a user who can't open the chart: the
// text the patient card in the message already carries (name, status,
// priority, hospital, specialties), the chart rule's message and a button to
// join the care team. No chart data is fetched for it.

import React from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAnonymizedName } from "@firstline/shared/patient-utils";
import {
  cardSummaryLines,
  JOIN_TO_SEE_DETAILS,
  type PatientCardPayload,
} from "@firstline/shared/patient-share";

interface PatientCardJoinPanelProps {
  card?: PatientCardPayload | null;
  /** Name from the server's refusal, used when there is no card. */
  displayName?: string | null;
  /** The chart rule's message. */
  message?: string | null;
  onJoin: () => void;
}

export function PatientCardJoinPanel({ card, displayName, message, onJoin }: PatientCardJoinPanelProps) {
  const name = card ? getAnonymizedName(card.firstName, card.lastName) : displayName || "";
  return (
    <div className="flex flex-col gap-3 p-4 text-sm" data-testid="patient-card-join-panel">
      {name ? <p className="font-medium text-foreground">{name}</p> : null}
      {cardSummaryLines(card).map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
      <p className="text-foreground">{message || JOIN_TO_SEE_DETAILS}</p>
      <Button type="button" className="w-full" onClick={onJoin}>
        <UserPlus className="h-4 w-4 mr-2" />
        Join care team
      </Button>
    </div>
  );
}
