// apps/mobile/src/services/powersync/uploadRefusals.ts
// Changes made on this phone that the server refused for good (see uploadOutcome.ts). They
// are no longer in the upload queue, and the next sync puts the server's version back on the
// phone, so this list is the only place the person learns that an edit didn't go through.
// Shown in the sync sheet (SyncStatusSheet) until dismissed. In memory: a restart clears it.
//
// Pure: no React Native imports.
import type { ListItemKind } from '@firstline/shared/clinical';

export interface UploadRefusal {
  table: string;
  op: string;
  recordId: string;
  status: number;
  /** The server's sentence, shown to the person. */
  message: string;
  at: string;
  /** What it was, in words, where the table alone says too little: {@link refusedEntryLabel}. */
  entry?: string;
  /** The patient whose chart it was for. For the sync sheet only: never logged. */
  patientName?: string;
}

const MAX_KEPT = 20;

const LABELS: Record<string, string> = {
  patients: 'A patient change',
  notes: 'A note',
  patient_care_team: 'A care team change',
  users: 'A profile change',
  telegram_link_codes: 'A Telegram link code',
  patient_list_items: 'A list entry',
  patient_encounters: 'A visit',
  patient_observations: 'A vital or lab result',
};

/** What the refused change was, in words. */
export function refusalLabel(table: string): string {
  return LABELS[table] ?? 'A change';
}

/**
 * Only the server makes Telegram link codes (rig finding F2). An earlier build made a code
 * offline, showed it and queued its row; sending that row only made the server create a new,
 * different code. Such a row is not sent, and the sync sheet shows this sentence for it.
 */
export const OFFLINE_LINK_CODE_NOT_SENT =
  'Link codes are made only by the server now, so the code shown offline will not work. Make a new one while connected.';

const LIST_ENTRY_NOUNS: Record<string, string> = {
  problem: 'a problem',
  surgery: 'a surgery',
  family_history: 'a family history entry',
  allergy: 'an allergy',
  medication: 'a medicine',
} satisfies Record<ListItemKind, string>;

const READING_NOUNS: Record<string, string> = {
  vital_signs: 'a vital sign',
  laboratory: 'a lab result',
};

/**
 * What a refused list entry, visit, vital or lab result was, in words: "An allergy", "A change
 * to a medicine", "The removal of a visit". `changed` holds the columns of the queued change,
 * `localRow` the row as the phone holds it (an edit's own columns don't say the kind).
 * Undefined for other tables and for a kind this build doesn't know: the table's label is used.
 */
export function refusedEntryLabel(
  table: string,
  op: string,
  changed: Record<string, unknown> | null | undefined,
  localRow?: Record<string, unknown> | null,
): string | undefined {
  const row = { ...localRow, ...changed };
  let noun: string | undefined;
  if (table === 'patient_list_items') noun = LIST_ENTRY_NOUNS[String(row.kind)];
  if (table === 'patient_observations') noun = READING_NOUNS[String(row.category)];
  if (table === 'patient_encounters') noun = 'a visit';
  if (!noun) return undefined;
  if (op === 'PUT') return noun.charAt(0).toUpperCase() + noun.slice(1);
  // The phone removes an entry by setting this status (it never deletes).
  return changed?.status === 'entered_in_error' ? `The removal of ${noun}` : `A change to ${noun}`;
}

/** The sync sheet's line for the list, or null when there is nothing to show. */
export function refusalSummary(list: readonly UploadRefusal[]): string | null {
  if (list.length === 0) return null;
  const latest = list[list.length - 1];
  const what = latest.entry ?? refusalLabel(latest.table);
  const whose = latest.patientName ? ` for ${latest.patientName}` : '';
  const head = `${what}${whose} wasn't saved on the server: ${latest.message}`;
  return list.length === 1 ? head : `${head} (and ${list.length - 1} more)`;
}

type Listener = (list: readonly UploadRefusal[]) => void;

function createUploadRefusalStore() {
  let list: UploadRefusal[] = [];
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach(l => l(list));
  return {
    record(refusal: UploadRefusal) {
      list = [...list, refusal].slice(-MAX_KEPT);
      emit();
    },
    list(): readonly UploadRefusal[] {
      return list;
    },
    dismissAll() {
      if (list.length === 0) return;
      list = [];
      emit();
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export const uploadRefusalStore = createUploadRefusalStore();
export { createUploadRefusalStore };
