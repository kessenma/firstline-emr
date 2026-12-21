// apps/mobile/src/services/powersync/uploadRefusals.ts
// Changes made on this phone that the server refused for good (see uploadOutcome.ts). They
// are no longer in the upload queue, and the next sync puts the server's version back on the
// phone, so this list is the only place the person learns that an edit didn't go through.
// Shown in the sync sheet (SyncStatusSheet) until dismissed. In memory: a restart clears it.
//
// Pure: no React Native imports.

export interface UploadRefusal {
  table: string;
  op: string;
  recordId: string;
  status: number;
  /** The server's sentence, shown to the person. */
  message: string;
  at: string;
}

const MAX_KEPT = 20;

const LABELS: Record<string, string> = {
  patients: 'A patient change',
  notes: 'A note',
  patient_care_team: 'A care team change',
  users: 'A profile change',
  telegram_link_codes: 'A Telegram link code',
};

/** What the refused change was, in words. */
export function refusalLabel(table: string): string {
  return LABELS[table] ?? 'A change';
}

/** The sync sheet's line for the list, or null when there is nothing to show. */
export function refusalSummary(list: readonly UploadRefusal[]): string | null {
  if (list.length === 0) return null;
  const latest = list[list.length - 1];
  const head = `${refusalLabel(latest.table)} wasn't saved on the server: ${latest.message}`;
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
