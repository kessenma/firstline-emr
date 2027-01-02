// apps/mobile/src/components/notification-sheets/AdminOnlyNoticeSheet.tsx
//
// An admin notice that reaches someone who isn't an admin (any more): the message and one
// line saying only admins can open it (docs/features/notification-taps, D5). The Admin tab
// isn't there for them, so there is nothing to open.

import React from 'react';
import { ShieldAlert } from 'lucide-react-native';
import { NoticeMessageSheet } from './NoticeMessageSheet';

export const ADMIN_ONLY_NOTE = 'Only admins can open this. Ask an admin if you need it.';

interface AdminOnlyNoticeSheetProps {
  visible: boolean;
  onClose: () => void;
  message?: string | null;
}

export function AdminOnlyNoticeSheet({ visible, onClose, message }: AdminOnlyNoticeSheetProps) {
  return (
    <NoticeMessageSheet
      visible={visible}
      onClose={onClose}
      title="For admins"
      icon={ShieldAlert}
      message={message}
      note={ADMIN_ONLY_NOTE}
      testID="notice-admin-only-sheet"
    />
  );
}
