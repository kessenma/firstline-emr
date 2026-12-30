// apps/mobile/src/components/notification-sheets/AccountNoticeSheet.tsx
//
// Account notices (docs/features/notification-taps, Q4): set up two-factor sign-in again,
// the staff bot linked or unlinked, added to / removed from a mission, a mission deleted, a
// join request reviewed, a profile change denied. The message, and a button to Profile (to
// the authenticator setup when the notice asks for two-factor again).

import React from 'react';
import { ShieldCheck, UserRound } from 'lucide-react-native';
import { NoticeMessageSheet } from './NoticeMessageSheet';
import type { Target } from '../../utils/notifications/target';

interface AccountNoticeSheetProps {
  visible: boolean;
  onClose: () => void;
  message?: string | null;
  /** From targetFor: Profile, with `open: 'twoFactor'` for a two-factor notice. */
  full?: Target;
  onOpen: (target: Target) => void;
}

export function accountNoticeAsksTwoFactor(full: Target | undefined): boolean {
  return !!full && 'screen' in full && full.screen === 'Profile' && full.params.open === 'twoFactor';
}

export function AccountNoticeSheet({ visible, onClose, message, full, onOpen }: AccountNoticeSheetProps) {
  const twoFactor = accountNoticeAsksTwoFactor(full);
  return (
    <NoticeMessageSheet
      visible={visible}
      onClose={onClose}
      title={twoFactor ? 'Two-factor sign-in' : 'Your account'}
      icon={twoFactor ? ShieldCheck : UserRound}
      message={message}
      action={
        full
          ? {
              label: twoFactor ? 'Set up two-factor sign-in' : 'Open your profile',
              onPress: () => onOpen(full),
              testID: 'notice-account-open',
            }
          : null
      }
      testID="notice-account-sheet"
    />
  );
}
