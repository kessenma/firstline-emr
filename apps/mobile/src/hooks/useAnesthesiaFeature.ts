// apps/mobile/src/hooks/useAnesthesiaFeature.ts
// The one gate of the anesthesia record (plan D21): on when the organization's profile lists the
// beta feature. Every entry point reads it; with it off nothing of the record renders and none
// of its queries run. The rule itself is utils/anesthesia/feature.ts.
import { useOrgProfile } from './useOrgProfile';
import { isAnesthesiaOn } from '../utils/anesthesia/feature';

export function useAnesthesiaFeature(): { enabled: boolean } {
  const { profile } = useOrgProfile();
  return { enabled: isAnesthesiaOn(profile) };
}
