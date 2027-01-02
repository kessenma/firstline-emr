// apps/mobile/src/hooks/useMissionPhrases.ts
//
// The sentences about missions on the patient dashboard and in Profile, in the organisation's
// word for "mission" (programs D2: the profile's `missionWord`; a demo visitor who answered
// "Telehealth" gets Program, org-modules D14). The table is @firstline/shared/org's
// missionPhrases, the web's too. A profile without the word (a server from before it, nothing
// cached yet) reads as Mission: every sentence as it was.

import { useMemo } from 'react';
import { missionPhrases, type MissionPhrases } from '@firstline/shared/org';
import { useOrgProfile } from './useOrgProfile';

export function useMissionPhrases(): MissionPhrases {
  const word = useOrgProfile().profile?.missionWord;
  return useMemo(() => missionPhrases(word), [word]);
}
