// apps/mobile/src/components/notification-sheets/NotificationSheetHost.tsx
//
// The Notifications tab's quick sheets (docs/features/notification-taps, D5). The host is always
// mounted and shows the sheet of the notice in `current` (`visible={!!current}` per sheet):
// - a sheet is mounted closed the first time its kind is needed and stays mounted after, so
//   it never mounts already open (BottomSheet.tsx: such a sheet silently never appears);
// - the last notice of each kind is kept, so a sheet keeps its content while it slides away;
// - `current.count` changes on every tap, so tapping the same card again opens it again;
// - a sheet's late "closed" report is ignored once another kind is open (a push tapped while a
//   sheet was up opens its own sheet in its place).
// Every sheet's primary button opens `target.full`, which targetFor built.

import React, { useEffect, useRef, useState } from 'react';
import type { Notification } from '../../viewModels/NotificationsViewModel';
import {
  targetFor,
  type SheetKind,
  type SheetTarget,
  type Target,
  type TargetContext,
} from '../../utils/notifications/target';
import type { NoticeForSheet } from '../../utils/notifications/openTarget';
import { noticeLinks } from '@firstline/shared/notifications';
import { NewSignupsSheet } from './NewSignupsSheet';
import { UnassignedPatientSheet } from './UnassignedPatientSheet';
import { FeedbackAlertSheet } from './FeedbackAlertSheet';
import { OnboardingSheet } from './OnboardingSheet';
import { MissionUpdateSheet } from './MissionUpdateSheet';
import { AdminNotificationSheet } from './AdminNotificationSheet';
import { AccountNoticeSheet } from './AccountNoticeSheet';
import { WebOnlyNoticeSheet } from './WebOnlyNoticeSheet';
import { AdminOnlyNoticeSheet } from './AdminOnlyNoticeSheet';

/** A notice open in the host. */
export interface OpenNotice {
  target: SheetTarget;
  notice: NoticeForSheet;
  /** A new number per tap (the same card tapped again opens again). */
  count: number;
}

export interface SheetEntryProps {
  visible: boolean;
  target: SheetTarget;
  notice: NoticeForSheet;
  onClose: () => void;
  /** Closes the sheet and opens what its button points at. */
  onOpen: (target: Target) => void;
  context: TargetContext;
}

/** A row-shaped notice for the sheets that read a whole notification (the admin notice sheet). */
function asNotification(notice: NoticeForSheet): Notification {
  return {
    methods: [],
    read: true,
    createdAt: new Date().toISOString(),
    ...(notice as Partial<Notification>),
    _id: notice._id ?? notice.notificationId ?? 'notice',
    message: notice.message ?? '',
    // An announcement's push says `admin_notification`; the sheet names it as the list does.
    type: notice.type && notice.type !== 'admin_notification' ? (notice.type as Notification['type']) : 'announcement',
  } as Notification;
}

const text = (notice: NoticeForSheet) => notice.message ?? null;

/** One entry per sheet kind (D5). A new kind of sheet is one line here and one in targetFor. */
export const SHEETS: Record<SheetKind, React.FC<SheetEntryProps>> = {
  newSignups: ({ visible, target, onClose, onOpen }) => (
    <NewSignupsSheet visible={visible} onClose={onClose} onOpenFull={() => target.full && onOpen(target.full)} />
  ),
  unassignedPatient: ({ visible, target, onClose, onOpen }) => (
    <UnassignedPatientSheet
      visible={visible}
      patientId={target.patientId ?? ''}
      onClose={onClose}
      onOpenFull={() => target.full && onOpen(target.full)}
    />
  ),
  onboarding: ({ visible, onClose, onOpen, context }) => (
    <OnboardingSheet
      visible={visible}
      onClose={onClose}
      onOpenThread={(threadId) =>
        onOpen(targetFor({ type: 'message', redirectTo: noticeLinks.messagesThread(threadId) }, context))
      }
    />
  ),
  announcement: ({ visible, target, notice, onClose, onOpen }) => (
    <AdminNotificationSheet
      visible={visible}
      notification={asNotification(notice)}
      onClose={onClose}
      action={target.full}
      onOpen={onOpen}
    />
  ),
  feedback: ({ visible, target, onClose, onOpen }) => (
    <FeedbackAlertSheet visible={visible} onClose={onClose} onOpenFull={() => target.full && onOpen(target.full)} />
  ),
  mission: ({ visible, target, notice, onClose, onOpen }) => (
    <MissionUpdateSheet
      visible={visible}
      missionId={target.missionId ?? null}
      missionLinkId={target.missionLinkId ?? null}
      missionName={target.missionName ?? null}
      message={text(notice)}
      onClose={onClose}
      full={target.full}
      onOpen={onOpen}
    />
  ),
  account: ({ visible, target, notice, onClose, onOpen }) => (
    <AccountNoticeSheet visible={visible} onClose={onClose} message={text(notice)} full={target.full} onOpen={onOpen} />
  ),
  webOnly: ({ visible, target, notice, onClose, onOpen }) => (
    <WebOnlyNoticeSheet
      visible={visible}
      onClose={onClose}
      message={text(notice)}
      title={target.webTitle}
      part={target.webPart}
      full={target.full}
      onOpen={onOpen}
    />
  ),
  adminOnly: ({ visible, notice, onClose }) => (
    <AdminOnlyNoticeSheet visible={visible} onClose={onClose} message={text(notice)} />
  ),
};

interface NotificationSheetHostProps {
  current: OpenNotice | null;
  onClose: () => void;
  /** Opens a sheet button's target (the screen's openTarget). */
  onOpen: (target: Target) => void;
  context: TargetContext;
}

export function NotificationSheetHost({ current, onClose, onOpen, context }: NotificationSheetHostProps) {
  // The last notice of each kind ever opened: those sheets stay mounted.
  const last = useRef<Partial<Record<SheetKind, OpenNotice>>>({});
  if (current) last.current[current.target.sheet] = current;

  // Kinds whose sheet has been mounted closed at least once: only those may open.
  const [ready, setReady] = useState<ReadonlySet<SheetKind>>(() => new Set());
  const kind = current?.target.sheet;
  useEffect(() => {
    if (kind && !ready.has(kind)) setReady((prev) => new Set(prev).add(kind));
  }, [kind, ready]);

  const open = (target: Target) => {
    onClose();
    onOpen(target);
  };

  // A sheet that finishes closing reports it (onClose) after the animation. When another kind
  // has opened meanwhile (a tapped push), that late report must not close the new one.
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const closeIfCurrent = (k: SheetKind) => {
    if (kindRef.current === k) onClose();
  };

  return (
    <>
      {(Object.keys(last.current) as SheetKind[]).map((k) => {
        const entry = last.current[k]!;
        const Sheet = SHEETS[k];
        return (
          <Sheet
            key={k}
            visible={kind === k && ready.has(k)}
            target={entry.target}
            notice={entry.notice}
            onClose={() => closeIfCurrent(k)}
            onOpen={open}
            context={context}
          />
        );
      })}
    </>
  );
}
