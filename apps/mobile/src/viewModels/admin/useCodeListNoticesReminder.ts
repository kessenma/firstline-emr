// apps/mobile/src/viewModels/admin/useCodeListNoticesReminder.ts
//
// The code list notices reminder card at the top of the phone's admin dashboard (admin parity
// M7; the web's useCodeListNoticesReminder). Asked when the dashboard opens and again on each
// pull to refresh (`reloadKey`). Closing it hides it at once and is saved with the account, so
// it stays closed on the web and other phones too (Q124); if saving fails it shows again on the
// next visit, as on the web. No answer (offline) shows nothing: it is only a reminder.

import { useCallback, useEffect, useRef, useState } from 'react';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  dismissCodeListNoticesReminder,
  loadCodeListNoticesReminder,
  reminderVisible,
  type CodeListNoticesReminder,
} from '../../utils/admin/codeListNotices';

export interface CodeListNoticesReminderVm {
  visible: boolean;
  /** The built-in "Code lists" section, to show and copy. */
  section: string | null;
  showText: boolean;
  toggleText: () => void;
  copy: () => void;
  copied: boolean;
  dismiss: () => void;
}

export function useCodeListNoticesReminder(reloadKey = 0): CodeListNoticesReminderVm {
  const [data, setData] = useState<CodeListNoticesReminder | null>(null);
  const [closedHere, setClosedHere] = useState(false);
  const [showText, setShowText] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    void loadCodeListNoticesReminder().then(result => {
      // A failed check keeps what was known (nothing on the first visit).
      if (live && result.ok) setData(result.data);
    });
    return () => {
      live = false;
    };
  }, [reloadKey]);

  useEffect(
    () => () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const section = data?.section ?? null;

  const copy = useCallback(() => {
    if (!section) return;
    Clipboard.setString(section);
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }, [section]);

  const dismiss = useCallback(() => {
    setClosedHere(true);
    void dismissCodeListNoticesReminder().then(result => {
      if (result.ok) setData(d => (d ? { ...d, dismissed: true } : d));
    });
  }, []);

  return {
    visible: reminderVisible(data, closedHere),
    section,
    showText,
    toggleText: () => setShowText(v => !v),
    copy,
    copied,
    dismiss,
  };
}
