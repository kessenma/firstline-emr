// apps/mobile/src/services/myCasesReminder.ts
// The 5-minute draft reminder (D10), a local notification that works offline. The rules are in
// utils/myCases/reminder.ts; this file holds the editing session, listens to the app going to
// the background and back, and talks to Notifee. Every Notifee call is guarded: on a phone that
// never granted notifications (a demo phone, someone who said no) nothing is scheduled, nothing
// is asked again, and the Draft banner on the Theatre list is the reminder.
import { AppState, Platform, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import notifee, { AndroidImportance, AuthorizationStatus, TriggerType } from '@notifee/react-native';
import { dayLabel, draftChangeCount } from '@firstline/shared/my-cases';
import {
  DRAFT_REMINDER_ID,
  NO_SESSION,
  afterEdit,
  afterScheduled,
  onBackground,
  onForeground,
  reminderText,
  shouldAskPermission,
  type EditedDraft,
  type NotificationPermission,
  type ReminderSession,
} from '../utils/myCases/reminder';
import { draftDataOf } from '../utils/myCases/rows';
import { storageUtils } from '../utils/storage';
import { orgProfileStore } from './OrgProfileService';
import { SURGERY_MODULE, moduleOnNow } from '../hooks/useModule';
import { errorForLog } from '../utils/logSafe';

const ASKED_KEY = 'myCases.notificationAsked';

async function permission(): Promise<NotificationPermission> {
  try {
    const s = await notifee.getNotificationSettings();
    if (s.authorizationStatus === AuthorizationStatus.NOT_DETERMINED) return 'not_asked';
    if (s.authorizationStatus >= AuthorizationStatus.AUTHORIZED) return 'granted';
    return 'denied';
  } catch {
    return 'unknown';
  }
}

async function unpublishedChanges(d: EditedDraft): Promise<number> {
  try {
    const { powerSyncService } = require('./powersync/PowerSyncService') as typeof import('./powersync/PowerSyncService');
    const rows = await powerSyncService.query<{ data: string | null }>(
      'SELECT data FROM case_list_drafts WHERE scope_key = ? AND day = ? ORDER BY edited_at DESC LIMIT 1',
      [d.scopeKey, d.day],
    );
    return rows[0] ? draftChangeCount(draftDataOf(rows[0].data, new Date(0).toISOString())) : 0;
  } catch {
    return 0;
  }
}

class DraftReminderService {
  private session: ReminderSession = NO_SESSION;
  private subscription: NativeEventSubscription | null = null;
  private asking = false;

  /** Listens to the app state; called once the signed-in navigator is up. */
  start(): void {
    if (this.subscription) return;
    this.subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'background') void this.wentToBackground();
      else if (state === 'active') void this.cameBack();
    });
  }

  stop(): void {
    this.subscription?.remove();
    this.subscription = null;
    void this.cancel();
    this.session = NO_SESSION;
  }

  /** A planner changed a draft on this phone. The first edit ever asks for notifications once. */
  edited(d: EditedDraft): void {
    this.session = afterEdit(this.session, d);
    void this.askOnce();
  }

  /** The day was published or discarded: the session ends and a waiting reminder goes. */
  published(): void {
    this.session = NO_SESSION;
    void this.cancel();
  }

  /** For tests and the docs: the session as it is. */
  current(): ReminderSession {
    return this.session;
  }

  private async askOnce(): Promise<void> {
    if (this.asking) return;
    this.asking = true;
    try {
      const askedBefore = storageUtils.get(ASKED_KEY) === true;
      const now = await permission();
      if (!shouldAskPermission({ askedBefore, permission: now, isDemo: orgProfileStore.isDemo() })) return;
      storageUtils.set(ASKED_KEY, true);
      await notifee.requestPermission();
    } catch (error) {
      console.warn('[my-cases] notification permission not asked:', errorForLog(error));
    } finally {
      this.asking = false;
    }
  }

  private async wentToBackground(): Promise<void> {
    const edited = this.session.edited;
    if (!edited) return;
    // The reminder is the surgery module's (org-modules seam, D12): none while it is off.
    if (!moduleOnNow(SURGERY_MODULE)) return;
    const decision = onBackground(this.session, {
      now: Date.now(),
      unpublishedChanges: await unpublishedChanges(edited),
      permission: await permission(),
    });
    if (decision.kind !== 'schedule') return;
    try {
      if (Platform.OS === 'android') {
        await notifee.createChannel({ id: 'default', name: 'Default Channel', importance: AndroidImportance.HIGH });
      }
      const words = reminderText(dayLabel(decision.day));
      await notifee.createTriggerNotification(
        {
          id: DRAFT_REMINDER_ID,
          title: words.title,
          body: words.body,
          data: { type: 'case_list', kind: 'draft_unpublished', missionId: decision.missionId ?? 'org', day: decision.day },
          android: { channelId: 'default', pressAction: { id: 'default' } },
          ios: { sound: 'default' },
        },
        { type: TriggerType.TIMESTAMP, timestamp: decision.at },
      );
      this.session = afterScheduled(this.session, decision.at);
    } catch (error) {
      console.warn('[my-cases] draft reminder not scheduled:', errorForLog(error));
    }
  }

  private async cameBack(): Promise<void> {
    const { session, cancel } = onForeground(this.session, Date.now());
    this.session = session;
    if (cancel) await this.cancel();
  }

  private async cancel(): Promise<void> {
    try {
      await notifee.cancelNotification(DRAFT_REMINDER_ID);
    } catch {
      // nothing scheduled, or notifications unavailable: nothing to do
    }
  }
}

export const draftReminder = new DraftReminderService();
