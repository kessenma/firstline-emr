import { summarizePatientCardText } from '../patient-share/codec';

/**
 * Short readable text for messages whose `text` is a JSON payload rather than prose
 * (patient cards, care-team lead requests, call summaries), for thread-list previews and
 * notification bodies. Patient cards give initials only (`getAnonymizedName`), never the full
 * name. Returns null for ordinary messages: callers keep their own text/media handling.
 */
export function structuredMessagePreview(
  type: string | null | undefined,
  text: string | null | undefined,
): string | null {
  switch (type) {
    case 'patient-card':
      return summarizePatientCardText(text ?? '');
    case 'lead-request':
      return 'Care team lead request';
    case 'call-summary':
      return 'Call summary';
    default:
      return null;
  }
}
