// apps/mobile/src/components/demo/leaveDemoPrompt.ts
//
// "Leave the demo?" and its two answers, asked by the demo banner and, while the banner is
// closed, by Profile (DemoLeaveButton). Leaving itself is services/DemoService.ts.

import { Alert } from 'react-native';
import { leaveDemo } from '../../services/DemoService';

export const LEAVE_DEMO_TEXT = {
  action: 'Leave the demo',
  title: 'Leave the demo?',
  message:
    "You'll be signed out, your demo account is cleared, and the demo's data is removed from this phone.",
  cancel: 'Stay',
} as const;

/** Ask, and leave on yes. `onLeaving(true)` while it runs, `false` once it is done. */
export function askToLeaveDemo(logout: () => Promise<void>, onLeaving: (leaving: boolean) => void): void {
  Alert.alert(LEAVE_DEMO_TEXT.title, LEAVE_DEMO_TEXT.message, [
    { text: LEAVE_DEMO_TEXT.cancel, style: 'cancel' },
    {
      text: LEAVE_DEMO_TEXT.action,
      style: 'destructive',
      onPress: () => {
        onLeaving(true);
        void leaveDemo(logout).finally(() => onLeaving(false));
      },
    },
  ]);
}
