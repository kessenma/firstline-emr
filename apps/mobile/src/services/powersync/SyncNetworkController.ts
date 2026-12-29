// apps/mobile/src/services/powersync/SyncNetworkController.ts
// Network-aware sync controller: disconnects PowerSync on cellular when WiFi-only is enabled

import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import NetInfo, { NetInfoState, NetInfoStateType } from '@react-native-community/netinfo';
import { storage } from '../../utils/mmkv';
import { readPersonString, writePersonValue } from '../../utils/personPreferences';
import { shouldReconnectOnForeground } from '../../utils/syncReconnect';
import { TokenStorage } from '../TokenStorage';
import { PowerSyncService } from './PowerSyncService';
import { errorForLog } from '../../utils/logSafe';

// Kept per person (utils/personPreferences.ts): on a shared phone each person's own choice.
const MMKV_KEY = 'data_sync_wifi_only';

export class SyncNetworkController {
  private static instance: SyncNetworkController;
  private unsubscribeNetInfo: (() => void) | null = null;
  // Back in the foreground: reconnect a stream that went down meanwhile (utils/syncReconnect.ts).
  private appStateSubscription: NativeEventSubscription | null = null;
  private lastAppState: AppStateStatus | null = null;
  private isActive = false;
  // Track whether WE disconnected sync (vs user logout or other disconnect)
  private syncPausedByController = false;
  // Debounce timer for rapid NetInfo events (WiFi toggling, hot reload)
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly DEBOUNCE_MS = 500;

  static getInstance(): SyncNetworkController {
    if (!SyncNetworkController.instance) {
      SyncNetworkController.instance = new SyncNetworkController();
    }
    return SyncNetworkController.instance;
  }

  /**
   * Start monitoring network changes.
   * Call AFTER PowerSync has been initialized.
   */
  start(): void {
    if (this.isActive) return;
    this.isActive = true;

    this.unsubscribeNetInfo = NetInfo.addEventListener((state: NetInfoState) => {
      // Debounce: rapid NetInfo events (WiFi toggling, hot reload) won't spam connect/disconnect
      if (this.debounceTimer) {
        clearTimeout(this.debounceTimer);
      }
      this.debounceTimer = setTimeout(() => {
        this.handleNetworkChange(state);
      }, SyncNetworkController.DEBOUNCE_MS);
    });

    this.lastAppState = AppState.currentState;
    this.appStateSubscription = AppState.addEventListener('change', (next) => {
      void this.handleAppStateChange(next);
    });

    console.log('[SyncNetworkController] Started monitoring');
  }

  /**
   * Stop monitoring. Call on logout before PowerSync disconnect.
   */
  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.unsubscribeNetInfo) {
      this.unsubscribeNetInfo();
      this.unsubscribeNetInfo = null;
    }
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
    this.lastAppState = null;
    this.isActive = false;
    this.syncPausedByController = false;
    console.log('[SyncNetworkController] Stopped monitoring');
  }

  /**
   * Back in the foreground with the sync stream down (iOS stopped the app while the server
   * was away, or a connection died meanwhile): connect again now instead of waiting for the
   * SDK's next retry. A pause chosen by the Wi-Fi only setting stays.
   */
  private async handleAppStateChange(next: AppStateStatus): Promise<void> {
    const previous = this.lastAppState;
    this.lastAppState = next;
    const powerSync = PowerSyncService.getInstance();
    const reconnect = shouldReconnectOnForeground(previous, next, {
      hasDatabase: powerSync.hasDatabase,
      connected: powerSync.isConnected(),
      pausedByNetworkChoice: this.syncPausedByController,
    });
    if (!reconnect) return;
    console.log('[SyncNetworkController] Back in the foreground and not syncing; reconnecting');
    try {
      await powerSync.reconnect();
    } catch (error) {
      console.warn('[SyncNetworkController] Reconnect on foreground failed:', errorForLog(error));
    }
  }

  /**
   * Read the signed-in person's WiFi-only preference from MMKV (not PowerSync — avoids
   * chicken-and-egg). Nobody signed in: off.
   */
  getWifiOnlyPreference(userId: string | null = TokenStorage.getUser()?.id ?? null): boolean {
    const value = readPersonString(storage, MMKV_KEY, userId);
    return value === 'true';
  }

  /**
   * Update the person's preference in MMKV and immediately re-evaluate sync state.
   */
  setWifiOnlyPreference(
    enabled: boolean,
    userId: string | null = TokenStorage.getUser()?.id ?? null,
  ): void {
    writePersonValue(storage, MMKV_KEY, userId, enabled ? 'true' : 'false');
    console.log('[SyncNetworkController] WiFi-only preference set to:', enabled);
    this.evaluateNow();
  }

  /**
   * Force re-evaluation with current network state.
   */
  private async evaluateNow(): Promise<void> {
    try {
      const state = await NetInfo.fetch();
      await this.handleNetworkChange(state);
    } catch (error) {
      console.warn('[SyncNetworkController] evaluateNow failed:', errorForLog(error));
    }
  }

  private async handleNetworkChange(state: NetInfoState): Promise<void> {
    const powerSync = PowerSyncService.getInstance();

    // If PowerSync was never initialized, nothing to do
    if (!powerSync.hasDatabase) return;

    const isWifi = state.type === NetInfoStateType.wifi;
    const isCellular = state.type === NetInfoStateType.cellular;
    const isConnected = state.isConnected;
    const wifiOnly = this.getWifiOnlyPreference();

    console.log('[SyncNetworkController] Network changed:', {
      type: state.type,
      isConnected,
      wifiOnly,
      syncPausedByController: this.syncPausedByController,
    });

    if (!wifiOnly) {
      // Setting is OFF: if we previously paused sync, resume it
      if (this.syncPausedByController && isConnected) {
        console.log('[SyncNetworkController] WiFi-only disabled, reconnecting...');
        try {
          await powerSync.reconnect();
          this.syncPausedByController = false;
        } catch (e) {
          console.error('[SyncNetworkController] Reconnect failed:', errorForLog(e));
        }
      }
      return;
    }

    // WiFi-only is ON
    if (isWifi && isConnected) {
      // On WiFi: ensure sync is running
      if (this.syncPausedByController) {
        console.log('[SyncNetworkController] WiFi detected, reconnecting...');
        try {
          await powerSync.reconnect();
          this.syncPausedByController = false;
        } catch (e) {
          console.error('[SyncNetworkController] Reconnect on WiFi failed:', errorForLog(e));
        }
      }
    } else if (isCellular || (!isWifi && isConnected)) {
      // On cellular or other non-WiFi: pause sync
      if (!this.syncPausedByController && powerSync.isConnected()) {
        console.log('[SyncNetworkController] Non-WiFi detected with WiFi-only enabled, disconnecting sync...');
        try {
          await powerSync.disconnectSync();
          this.syncPausedByController = true;
        } catch (e) {
          console.error('[SyncNetworkController] Disconnect on cellular failed:', errorForLog(e));
        }
      }
    }
    // If no internet at all, PowerSync handles its own reconnection.
    // NetInfo will fire again when connectivity returns, and we re-evaluate.
  }

  destroy(): void {
    this.stop();
    SyncNetworkController.instance = null as any;
  }
}

export const syncNetworkController = SyncNetworkController.getInstance();
