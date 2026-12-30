// apps/mobile/src/viewModels/admin/useAdminMedicalLicence.ts
//
// An admin opens a person's medical licences (GET /api/admin/get-medical-license, signed
// addresses for 30 minutes) in the full-screen viewer, as the web's licence modal does.
// Admin parity M1b. The profile screen has its own hook for the signed-in person's own
// licences (screens/user-profile/hooks/useProfileMedicalLicense.ts); this one is for anyone
// an admin looks at, and keeps the answer's shape ({ licenses, userName }).

import { useCallback, useRef, useState } from 'react';
import { fetchMedicalLicences } from '../../utils/admin/userSectionsApi';
import type { ViewerMediaItem } from '../../components/ui/FullScreenMediaViewer';
import type { MedicalLicenceFile } from '../../types/admin';

export const NO_LICENCE_MESSAGE = 'No medical licence has been uploaded for this person.';

/** The licences as viewer items: one page per licence, captioned with its specialty. */
export function licenceViewerItems(files: readonly MedicalLicenceFile[], userId: string): ViewerMediaItem[] {
  return files
    .filter(f => typeof f.signedUrl === 'string' && f.signedUrl.length > 0)
    .map((f, i) => {
      const pdf = f.mimeType === 'application/pdf' || /\.pdf(\?|$)/i.test(f.signedUrl);
      return {
        id: `${userId}-licence-${i}`,
        uri: f.signedUrl,
        type: pdf ? 'pdf' : 'image',
        caption: `Licence: ${f.specialty || 'General'}`,
        mimeType: f.mimeType,
        fileName: `${(f.specialty || 'licence').replace(/[^A-Za-z0-9]+/g, '-')}${pdf ? '.pdf' : ''}`,
        originalUrl: f.signedUrl,
      } as ViewerMediaItem;
    });
}

export interface AdminLicenceState {
  /** Whose licences are open (or loading), null when closed. */
  openFor: { userId: string; name: string } | null;
  items: ViewerMediaItem[];
  loading: boolean;
  error: string | null;
}

export function useAdminMedicalLicence() {
  const [state, setState] = useState<AdminLicenceState>({
    openFor: null,
    items: [],
    loading: false,
    error: null,
  });
  // A late answer for someone else is dropped.
  const askedFor = useRef<string | null>(null);

  const open = useCallback(async (userId: string, name: string) => {
    askedFor.current = userId;
    setState({ openFor: { userId, name }, items: [], loading: true, error: null });
    const result = await fetchMedicalLicences(userId);
    if (askedFor.current !== userId) return;
    if (!result.ok) {
      setState(s => ({
        ...s,
        loading: false,
        error: result.status === 404 ? NO_LICENCE_MESSAGE : result.message,
      }));
      return;
    }
    const items = licenceViewerItems(result.data.licenses ?? [], userId);
    setState(s => ({
      ...s,
      openFor: { userId, name: result.data.userName || name },
      items,
      loading: false,
      error: items.length === 0 ? NO_LICENCE_MESSAGE : null,
    }));
  }, []);

  const close = useCallback(() => {
    askedFor.current = null;
    setState({ openFor: null, items: [], loading: false, error: null });
  }, []);

  /** Signed addresses last 30 minutes: the viewer's retry asks again. */
  const refresh = useCallback(async (index: number): Promise<string | null> => {
    const userId = askedFor.current;
    if (!userId) return null;
    const result = await fetchMedicalLicences(userId);
    if (!result.ok) return null;
    const items = licenceViewerItems(result.data.licenses ?? [], userId);
    setState(s => ({ ...s, items }));
    return items[index]?.uri ?? null;
  }, []);

  return { ...state, open, close, refresh };
}
