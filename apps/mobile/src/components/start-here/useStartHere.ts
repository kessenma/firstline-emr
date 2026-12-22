// apps/mobile/src/components/start-here/useStartHere.ts
// Which "Start here" the signed-in account gets on this phone, if any. It reads only what the
// phone already holds (the signed-in user and the organization's profile, both kept offline).
import { useAuth } from '../../contexts/AuthContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { startHereContent, startHereKind, type StartHereContent } from './startHereContent';

export function useStartHere(): { content: StartHereContent | null; isAdmin: boolean } {
  const { user } = useAuth();
  const { enabled } = useAnesthesiaFeature();
  const kind = startHereKind(user, { anesthesiaOn: enabled });
  return { content: kind ? startHereContent(kind) : null, isAdmin: user?.isAdmin === true };
}
