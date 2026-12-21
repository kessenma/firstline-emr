// apps/mobile/src/stores/useChartLookStore.ts
//
// The signed-in person's 24-hour looks (rules: @firstline/shared/care-team chart-look.ts):
// which charts they may open outside their care team and specialties, and until when.
// Filled from GET /api/patient/chart-looks when the phone is online and from each look the
// person starts here. Memory only, and tied to one person (`owner`): another person's
// session reads nothing from it. A look always needs the server to start, so a phone that
// has been offline since it started knows no looks; the chart then shows the join prompt.

import { create } from 'zustand';
import { isLookActive, type ChartLook } from '@firstline/shared/care-team';
import { apiClient } from '../services/api';

interface ChartLookState {
  owner: string | null;
  looks: ChartLook[];
  setLooks: (owner: string, looks: ChartLook[]) => void;
  addLook: (owner: string, look: ChartLook) => void;
}

export const useChartLookStore = create<ChartLookState>((set) => ({
  owner: null,
  looks: [],
  setLooks: (owner, looks) => set({ owner, looks }),
  addLook: (owner, look) =>
    set((state) => ({
      owner,
      looks: [
        ...(state.owner === owner ? state.looks.filter((l) => l.patientId !== look.patientId) : []),
        look,
      ],
    })),
}));

/** The running look at this patient's chart for this person, if any. */
export function activeLookFor(
  state: Pick<ChartLookState, 'owner' | 'looks'>,
  owner: string | null | undefined,
  patientId: string,
  now: Date = new Date(),
): ChartLook | null {
  if (!owner || state.owner !== owner) return null;
  return state.looks.find((l) => l.patientId === patientId && isLookActive(l, now)) ?? null;
}

/** Fetch this person's running looks. Keeps what is known when the server can't be reached. */
export async function refreshChartLooks(owner: string): Promise<void> {
  const res = await apiClient.get<{ looks?: ChartLook[] }>('/api/patient/chart-looks');
  if (res.status === 200 && Array.isArray(res.data?.looks)) {
    useChartLookStore.getState().setLooks(owner, res.data.looks);
  }
}

export type StartLookOutcome =
  | { ok: true; look: ChartLook | null }
  | { ok: false; message: string };

/** Start a 24-hour look (needs the server). */
export async function startChartLook(
  owner: string,
  patientId: string,
  reason: string,
): Promise<StartLookOutcome> {
  const res = await apiClient.post<{ look?: ChartLook; error?: string }>(
    `/api/patient/${encodeURIComponent(patientId)}/chart-look`,
    { reason },
  );
  if ((res.status === 200 || res.status === 201) && res.data?.look) {
    useChartLookStore.getState().addLook(owner, res.data.look);
    return { ok: true, look: res.data.look };
  }
  // The chart opens anyway (joined the care team meanwhile).
  if (res.status === 409) return { ok: true, look: null };
  if (res.status === 0) {
    return { ok: false, message: 'Starting a 24-hour look needs a connection. Try again when you are online.' };
  }
  // A server without 24-hour looks (older version) answers 404 with no message of its own.
  if (res.status === 404 && !/patient not found/i.test(res.error ?? '')) {
    return { ok: false, message: "This server doesn't offer 24-hour looks yet." };
  }
  const message = (res.data?.error ?? res.error ?? '').trim();
  return {
    ok: false,
    message: message && !/^Request failed:?\s*$/i.test(message) ? message : 'Could not start the 24-hour look.',
  };
}
