import type { PatientCardPayload } from './types';

/**
 * What a patient sheet in messages shows someone who can't open the chart:
 * the text the card in the message already carries, minus clinical text
 * (the chief complaint; cards carry no diagnosis). The name is shown separately, anonymised.
 */
export function cardSummaryLines(card: PatientCardPayload | null | undefined): string[] {
  if (!card) return [];
  const lines: string[] = [];
  const row = [
    card.status,
    card.priority && card.priority !== 'Not Selected' ? card.priority : null,
    card.hospital,
  ].filter(Boolean);
  if (row.length) lines.push(row.join(' · '));
  if (card.specialties?.length) lines.push(`Specialties: ${card.specialties.join(', ')}`);
  return lines;
}

export const JOIN_TO_SEE_DETAILS = "Join this patient's care team to see their details.";
