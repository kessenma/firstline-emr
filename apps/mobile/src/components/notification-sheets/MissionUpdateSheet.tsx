// apps/mobile/src/components/notification-sheets/MissionUpdateSheet.tsx
// A mission update notice: the mission's sheet (MissionInfoSheet), found in PowerSync by id,
// then by the name in an old message. When the mission isn't on this phone (not synced to this
// person, deleted, an old notice without an id), the message and a button to the missions in
// Profile, never a tap that shows nothing (docs/features/notification-taps, D5).

import React, { useRef } from 'react';
import { Globe } from 'lucide-react-native';
import { MissionInfoSheet } from '../../screens/user-profile/components/MissionInfoSheet';
import { useMissions, type MissionOption } from '../../hooks/useMissions';
import { NoticeMessageSheet } from './NoticeMessageSheet';
import type { Target } from '../../utils/notifications/target';

export const MISSION_NOT_ON_PHONE_NOTE =
  "This mission isn't on this phone. Your missions are listed in your profile.";

interface MissionUpdateSheetProps {
  visible: boolean;
  /** The row's sourceId (looked up first). */
  missionId: string | null;
  /** The id in an old /missions/<id> link (looked up next). */
  missionLinkId?: string | null;
  missionName: string | null;
  message?: string | null;
  onClose: () => void;
  /** From targetFor: Profile, opened at its missions. */
  full?: Target;
  onOpen: (target: Target) => void;
}

/** The mission a notice names: by sourceId, then the old link's id, then the name (old notices). */
export function findNoticeMission(
  missions: MissionOption[],
  missionId: string | null,
  missionName: string | null,
  missionLinkId: string | null = null,
): MissionOption | null {
  return (
    (missionId ? missions.find((m) => m.id === missionId) : null) ??
    (missionLinkId ? missions.find((m) => m.id === missionLinkId) : null) ??
    (missionName ? missions.find((m) => m.name.toLowerCase() === missionName.toLowerCase()) : null) ??
    null
  );
}

export function MissionUpdateSheet({
  visible,
  missionId,
  missionLinkId = null,
  missionName,
  message,
  onClose,
  full,
  onOpen,
}: MissionUpdateSheetProps) {
  const { missions, loading } = useMissions();
  const mission = findNoticeMission(missions, missionId, missionName, missionLinkId);
  // Keep the last mission while the sheet closes, so its content doesn't blank mid-slide.
  const shown = useRef<MissionOption | null>(null);
  if (mission) shown.current = mission;

  return (
    <>
      <MissionInfoSheet visible={visible && !!mission} onClose={onClose} mission={mission ?? shown.current} />
      <NoticeMessageSheet
        visible={visible && !mission && !loading}
        onClose={onClose}
        title={missionName ?? 'Mission update'}
        icon={Globe}
        message={message}
        note={MISSION_NOT_ON_PHONE_NOTE}
        action={full ? { label: 'Open my missions', onPress: () => onOpen(full), testID: 'notice-mission-open' } : null}
        testID="notice-mission-missing-sheet"
      />
    </>
  );
}
