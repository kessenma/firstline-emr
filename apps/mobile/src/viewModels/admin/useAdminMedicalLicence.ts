// apps/mobile/src/viewModels/admin/useAdminMedicalLicence.ts
//
// An admin opens a person's medical licences (GET /api/admin/get-medical-license, signed
// addresses for 30 minutes) in the full-screen viewer, as the web's licence modal does.
// Admin parity M1b (New signups). The licences are read by the phone's one licence reader
// (utils/admin/existingUserActions.ts fetchUserLicenses, which reads the answer with
// utils/admin/medicalLicenseAnswer.ts), the same one Existing Users and the profile's own
// licence sheet use.

import { useCallback, useRef, useState } from 'react';
import { fetchUserLicenses } from '../../utils/admin/existingUserActions';
import { licenseViewerItems } from '../../utils/admin/medicalLicenseAnswer';
import type { ViewerMediaItem } from '../../components/ui/FullScreenMediaViewer';

export const NO_LICENCE_MESSAGE = 'No medical licence has been uploaded for this person.';

export interface AdminLicenceState {
  /** Whose licences are open (or loading), null when closed. */
  openFor: { userId: string; name: string } | null;
  items: ViewerMediaItem[];
  loading: boolean;
  error: string | null;
}

const sentence = (e: unknown) => (e instanceof Error && e.message ? e.message : "Couldn't load the licence");

export function useAdminMedicalLicence() {
  const [state, setState] = useState<AdminLicenceState>({
    openFor: null,
    items: [],
    loading: false,
    error: null,
  });
  // A late answer for someone else is dropped.
  const askedFor = useRef<{ userId: string; name: string } | null>(null);

  const open = useCallback(async (userId: string, name: string) => {
    const asked = { userId, name };
    askedFor.current = asked;
    setState({ openFor: asked, items: [], loading: true, error: null });
    try {
      // No licence uploaded (404) reads as an empty list.
      const items = licenseViewerItems(await fetchUserLicenses(userId), name);
      if (askedFor.current !== asked) return;
      setState(s => ({ ...s, items, loading: false, error: items.length === 0 ? NO_LICENCE_MESSAGE : null }));
    } catch (e) {
      if (askedFor.current !== asked) return;
      setState(s => ({ ...s, loading: false, error: sentence(e) }));
    }
  }, []);

  const close = useCallback(() => {
    askedFor.current = null;
    setState({ openFor: null, items: [], loading: false, error: null });
  }, []);

  /** Signed addresses last 30 minutes: the viewer's retry asks again. */
  const refresh = useCallback(async (index: number): Promise<string | null> => {
    const asked = askedFor.current;
    if (!asked) return null;
    try {
      const items = licenseViewerItems(await fetchUserLicenses(asked.userId), asked.name);
      if (askedFor.current !== asked) return null;
      setState(s => ({ ...s, items }));
      return items[index]?.uri ?? null;
    } catch {
      return null;
    }
  }, []);

  return { ...state, open, close, refresh };
}
