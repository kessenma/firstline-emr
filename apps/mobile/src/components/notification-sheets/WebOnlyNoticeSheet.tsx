// apps/mobile/src/components/notification-sheets/WebOnlyNoticeSheet.tsx
//
// A notice about a page only the web has (docs/features/notification-taps, Q5): the message
// and an "Open on the web" row. A part from the shared list (ADMIN_WEB_ONLY_PARTS, e.g. a
// mission's anesthesia settings) uses WebOnlyPartRow, so the phone says the same line as the
// admin screens; any other page uses the same row with a plain line.

import React from 'react';
import { Globe } from 'lucide-react-native';
import { NoticeMessageSheet } from './NoticeMessageSheet';
import { WebLinkRow, WebOnlyPartRow } from '../admin/shared/WebOnlyPartRow';
import type { AdminWebOnlyPart } from '../../utils/admin/webOnlyParts';
import type { Target } from '../../utils/notifications/target';

/** Said when the page has no line of its own in the shared list. */
export const WEB_ONLY_PAGE_WHY = "This page isn't in the app yet, so it opens on the web.";

interface WebOnlyNoticeSheetProps {
  visible: boolean;
  onClose: () => void;
  message?: string | null;
  /** What the row names (a section's title); "This page" otherwise. */
  title?: string;
  part?: AdminWebOnlyPart;
  /** From targetFor: `{ web: <server path or address> }`. */
  full?: Target;
  onOpen: (target: Target) => void;
}

export function WebOnlyNoticeSheet({ visible, onClose, message, title, part, full, onOpen }: WebOnlyNoticeSheetProps) {
  const path = full && 'web' in full ? full.web : undefined;
  return (
    <NoticeMessageSheet
      visible={visible}
      onClose={onClose}
      title="Open on the web"
      icon={Globe}
      message={message}
      testID="notice-web-sheet"
    >
      {part && path?.startsWith('/') ? (
        <WebOnlyPartRow part={part} title={title ?? 'This page'} path={path} testID="notice-web-open" />
      ) : (
        <WebLinkRow
          title={title ?? 'This page'}
          why={WEB_ONLY_PAGE_WHY}
          onPress={() => {
            if (full) onOpen(full);
          }}
          disabled={!full}
          testID="notice-web-open"
        />
      )}
    </NoticeMessageSheet>
  );
}
