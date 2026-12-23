// apps/mobile/src/services/powersync/OfflineAccountSwitcherService.ts
// Offline-first account switching service using PowerSync

import NetInfo from '@react-native-community/netinfo';
import { PowerSyncService } from './PowerSyncService';
import { apiClient } from '../api';
import { TABLES } from '../../db/powerSyncSchema';
import { type StoredAccountType } from '@firstline/shared/user';
import { errorForLog, serverAnswerError } from '../../utils/logSafe';

export type AccountType = StoredAccountType;

/**
 * offline_queue is shared: staff messages, Telegram messages, media, translations and patient
 * photos queue there too and are sent by their own screens. This service reads, counts and
 * deletes only its own rows; it used to take every row and delete the ones it didn't know,
 * so queued messages and photos were lost on the next sync start.
 */
const OWN_ROWS = `table_name IN ('${TABLES.USERS}', '${TABLES.USER_PROFILE_LOGS}')`;

interface ProfileChange {
  field: string;
  oldValue: any;
  newValue: any;
}

interface UserProfileLog {
  id: string;
  userId: string;
  changedBy: string;
  changedAt: string;
  changes: ProfileChange[];
  isAdminAction: boolean;
  createdAt: string;
}

interface OfflineQueueItem {
  id: string;
  operation: 'create' | 'update' | 'delete';
  table_name: string;
  record_id: string;
  data: string; // JSON string
  retry_count: number;
  error: string | null;
  created_at: string;
  attempted_at: string | null;
}

interface AccountSwitchResult {
  success: boolean;
  isOffline: boolean;
  queuedForSync: boolean;
  updatedUser: any;
  error?: string;
}

/**
 * OfflineAccountSwitcherService
 *
 * Handles account type switching with offline-first capabilities:
 * - Optimistic updates to local user state
 * - Queues changes when offline
 * - Syncs to userProfileLogs when back online
 * - Handles conflicts and retries
 */
export class OfflineAccountSwitcherService {
  private static instance: OfflineAccountSwitcherService;

  private constructor() {}

  static getInstance(): OfflineAccountSwitcherService {
    if (!OfflineAccountSwitcherService.instance) {
      OfflineAccountSwitcherService.instance = new OfflineAccountSwitcherService();
    }
    return OfflineAccountSwitcherService.instance;
  }

  /**
   * Switch account type with offline support
   *
   * Flow:
   * 1. Check if online
   * 2. If online: Try API call first
   * 3. If offline or API fails: Queue for later + optimistic update
   * 4. Update local AuthContext immediately
   * 5. When back online: Process queue and create audit log
   */
  async switchAccountType(
    userId: string,
    currentType: AccountType,
    newType: AccountType,
    user: any,
  ): Promise<AccountSwitchResult> {
    console.log('[OfflineAccountSwitcher] Starting account type switch...');
    console.log('[OfflineAccountSwitcher] User ID:', userId);
    console.log('[OfflineAccountSwitcher] Current type:', currentType);
    console.log('[OfflineAccountSwitcher] New type:', newType);

    // Ask the server first whenever the phone has a network. This used to count the phone as
    // offline whenever PowerSync wasn't connected (still connecting, the demo, Wi-Fi only data)
    // and then fell back to a local-only switch on ANY error, so a refused change looked done
    // on the phone while the server (and the Profile screen, which reads it) kept the old type.
    const hasNetwork = await this.hasNetwork();
    if (hasNetwork) {
      const online = await this.switchOnline(userId, newType, user);
      if (online.ok) {
        console.log('[OfflineAccountSwitcher] ✅ Online switch successful');
        return online.result;
      }
      if (online.status !== 0) {
        // The server answered and said no (403 on a demo, 400, 500): don't pretend.
        return {
          success: false,
          isOffline: false,
          queuedForSync: false,
          updatedUser: user,
          error: online.error,
        };
      }
      console.warn('[OfflineAccountSwitcher] ⚠️ Server unreachable, queueing the switch');
    }

    // No network, or the request never reached the server: queue for later.
    const result = await this.switchOffline(userId, currentType, newType, user);
    console.log('[OfflineAccountSwitcher] Offline switch result:', result.success);
    return result;
  }

  /**
   * Online mode: the API call. The server writes the profile log entry itself
   * (PATCH /api/user/{id} inserts into user_profile_logs), so nothing else is sent.
   */
  private async switchOnline(
    userId: string,
    newType: AccountType,
    user: any,
  ): Promise<
    | { ok: true; result: AccountSwitchResult }
    | { ok: false; status: number; error: string }
  > {
    const response = await apiClient.patch(`/api/user/${userId}`, {
      accountType: newType,
    });

    if (response.error || !response.data) {
      return {
        ok: false,
        status: response.status ?? 0,
        error: response.error || 'No data returned from server',
      };
    }

    const savedType = (response.data as { accountType?: AccountType }).accountType ?? newType;
    return {
      ok: true,
      result: {
        success: true,
        isOffline: false,
        queuedForSync: false,
        updatedUser: { ...user, accountType: savedType },
      },
    };
  }

  /**
   * Offline mode: Optimistic update + queue for sync
   */
  private async switchOffline(
    userId: string,
    currentType: AccountType,
    newType: AccountType,
    user: any,
  ): Promise<AccountSwitchResult> {
    try {
      // 1. Queue the account type update
      await this.queueAccountTypeUpdate(userId, currentType, newType);

      // (No separate log entry: the server writes one when the queued PATCH lands.)

      // 3. Update local user object optimistically
      const updatedUser = {
        ...user,
        accountType: newType,
      };

      // 4. Update local PowerSync users table if available
      await this.updateLocalUserTable(userId, newType);

      return {
        success: true,
        isOffline: true,
        queuedForSync: true,
        updatedUser,
      };
    } catch (error) {
      console.error('[OfflineAccountSwitcher] Error in offline switch:', errorForLog(error));
      return {
        success: false,
        isOffline: true,
        queuedForSync: false,
        updatedUser: user,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Queue account type update for sync
   */
  private async queueAccountTypeUpdate(
    userId: string,
    oldType: AccountType,
    newType: AccountType,
  ): Promise<void> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      // Nothing could hold the change until the phone is back online: say so instead of
      // reporting a switch that only this screen would ever see.
      throw new Error(
        "Can't change the account type offline before patient data has synced on this phone. Try again when you're online.",
      );
    }

    const queueItem: Omit<OfflineQueueItem, 'id' | 'created_at'> = {
      operation: 'update',
      table_name: TABLES.USERS,
      record_id: userId,
      data: JSON.stringify({
        accountType: newType,
        oldAccountType: oldType,
      }),
      retry_count: 0,
      error: null,
      attempted_at: null,
    };

    await powerSync.execute(
      `INSERT INTO ${TABLES.OFFLINE_QUEUE}
       (id, operation, table_name, record_id, data, retry_count, error, created_at, attempted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), NULL)`,
      [
        this.generateUUID(),
        queueItem.operation,
        queueItem.table_name,
        queueItem.record_id,
        queueItem.data,
        queueItem.retry_count,
        queueItem.error,
      ],
    );

    console.log('[OfflineAccountSwitcher] ✅ Account type update queued');
  }

  /**
   * Update local PowerSync users table
   */
  private async updateLocalUserTable(
    userId: string,
    newType: AccountType,
  ): Promise<void> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      return;
    }

    try {
      await powerSync.execute(
        `UPDATE ${TABLES.USERS} SET account_type = ? WHERE id = ?`,
        [newType, userId],
      );
      console.log('[OfflineAccountSwitcher] ✅ Local users table updated');
    } catch (error) {
      console.warn('[OfflineAccountSwitcher] Failed to update local users table:', errorForLog(error));
      // Non-blocking error
    }
  }

  /**
   * Process offline queue - sync all pending changes
   */
  async processPendingQueue(): Promise<{
    processed: number;
    succeeded: number;
    failed: number;
  }> {
    console.log('[OfflineAccountSwitcher] Processing pending queue...');

    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      console.warn('[OfflineAccountSwitcher] PowerSync not ready');
      return { processed: 0, succeeded: 0, failed: 0 };
    }

    // Get all pending items
    const pendingItems = await powerSync.query<OfflineQueueItem>(
      `SELECT * FROM ${TABLES.OFFLINE_QUEUE} WHERE ${OWN_ROWS} ORDER BY created_at ASC`,
    );

    console.log('[OfflineAccountSwitcher] Found', pendingItems.length, 'pending items');

    let succeeded = 0;
    let failed = 0;

    for (const item of pendingItems) {
      try {
        await this.processQueueItem(item);
        succeeded++;

        // Remove from queue on success
        await powerSync.execute(
          `DELETE FROM ${TABLES.OFFLINE_QUEUE} WHERE id = ?`,
          [item.id],
        );
      } catch (error) {
        console.error('[OfflineAccountSwitcher] Failed to process queue item:', errorForLog(error));
        failed++;

        // Increment retry count
        await powerSync.execute(
          `UPDATE ${TABLES.OFFLINE_QUEUE}
           SET retry_count = retry_count + 1,
               error = ?,
               attempted_at = datetime('now')
           WHERE id = ?`,
          [error instanceof Error ? error.message : 'Unknown error', item.id],
        );
      }
    }

    console.log('[OfflineAccountSwitcher] Queue processing complete:', {
      processed: pendingItems.length,
      succeeded,
      failed,
    });

    return {
      processed: pendingItems.length,
      succeeded,
      failed,
    };
  }

  /**
   * Process a single queue item
   */
  private async processQueueItem(item: OfflineQueueItem): Promise<void> {
    const data = JSON.parse(item.data);

    if (item.table_name === TABLES.USERS && item.operation === 'update') {
      // Update user account type via API. apiClient answers errors instead of throwing: throw
      // here so a refused or unreachable request stays queued instead of being deleted.
      const response = await apiClient.patch(`/api/user/${item.record_id}`, {
        accountType: data.accountType,
      });
      if (response.error) {
        throw serverAnswerError(response.error, response.status);
      }
    }
    // USER_PROFILE_LOGS items (queued by older builds) are dropped: the server writes the log
    // entry itself when the PATCH above lands, and /api/user-profile-logs has no POST.

    console.log('[OfflineAccountSwitcher] ✅ Queue item processed:', item.id);
  }

  /**
   * Get pending queue count
   */
  async getPendingCount(): Promise<number> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      return 0;
    }

    const result = await powerSync.query<{ count: number }>(
      `SELECT COUNT(*) as count FROM ${TABLES.OFFLINE_QUEUE} WHERE ${OWN_ROWS}`,
    );

    return result[0]?.count || 0;
  }

  /**
   * Get pending queue items
   */
  async getPendingItems(): Promise<OfflineQueueItem[]> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      return [];
    }

    return await powerSync.query<OfflineQueueItem>(
      `SELECT * FROM ${TABLES.OFFLINE_QUEUE} WHERE ${OWN_ROWS} ORDER BY created_at ASC`,
    );
  }

  /**
   * Clear all pending items (for testing/debugging)
   */
  async clearQueue(): Promise<void> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      return;
    }

    await powerSync.execute(`DELETE FROM ${TABLES.OFFLINE_QUEUE} WHERE ${OWN_ROWS}`);
    console.log('[OfflineAccountSwitcher] ✅ Queue cleared');
  }

  /** Whether the phone has a network at all (the server may still be unreachable). */
  private async hasNetwork(): Promise<boolean> {
    try {
      const state = await NetInfo.fetch();
      return state.isConnected !== false;
    } catch {
      return true; // Unknown: try the server; a failed request still falls back to the queue.
    }
  }

  /**
   * Generate UUID v4
   */
  private generateUUID(): string {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  /**
   * Get user's audit log history
   */
  async getUserAuditLogs(userId: string, limit: number = 10): Promise<UserProfileLog[]> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      return [];
    }

    const logs = await powerSync.query<any>(
      `SELECT * FROM ${TABLES.USER_PROFILE_LOGS}
       WHERE user_id = ?
       ORDER BY changed_at DESC
       LIMIT ?`,
      [userId, limit],
    );

    return logs.map((log) => ({
      id: log.id,
      userId: log.user_id,
      changedBy: log.changed_by,
      changedAt: log.changed_at,
      changes: JSON.parse(log.changes),
      isAdminAction: Boolean(log.is_admin_action),
      createdAt: log.created_at,
    }));
  }

  /**
   * Get recent account type changes
   */
  async getRecentAccountTypeChanges(limit: number = 5): Promise<UserProfileLog[]> {
    const powerSync = PowerSyncService.getInstance();

    if (!powerSync.isReady()) {
      return [];
    }

    const logs = await powerSync.query<any>(
      `SELECT * FROM ${TABLES.USER_PROFILE_LOGS}
       WHERE changes LIKE '%accountType%'
       ORDER BY changed_at DESC
       LIMIT ?`,
      [limit],
    );

    return logs.map((log) => ({
      id: log.id,
      userId: log.user_id,
      changedBy: log.changed_by,
      changedAt: log.changed_at,
      changes: JSON.parse(log.changes),
      isAdminAction: Boolean(log.is_admin_action),
      createdAt: log.created_at,
    }));
  }
}

// Export singleton instance
export const offlineAccountSwitcher = OfflineAccountSwitcherService.getInstance();
