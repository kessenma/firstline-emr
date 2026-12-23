// scripts/sync-rig/src/phone/preload.ts
// Loaded before the headless phone starts (bun --preload). It stands in for the React Native
// modules at the edges, so the phone app's own files (PowerSyncService, TokenStorage, config,
// LocalDataGuard, the upload modules) load and run unchanged under Bun.
//
// Stand-ins, and what each one costs in fidelity: README.md, "What is real and what is not".
import { plugin } from 'bun';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installNet, net } from './net';

const PHONE_DIR = process.env.RIG_PHONE_DIR;
if (!PHONE_DIR) throw new Error('RIG_PHONE_DIR is not set');
mkdirSync(PHONE_DIR, { recursive: true });

(globalThis as any).__DEV__ = false;

// macOS's own SQLite cannot load extensions and PowerSync's core is one: use Homebrew's.
if (process.platform === 'darwin') {
  const { Database } = await import('bun:sqlite');
  const lib = process.env.RIG_SQLITE_LIB ?? '/opt/homebrew/opt/sqlite/lib/libsqlite3.dylib';
  if (!existsSync(lib)) throw new Error(`No SQLite with extension loading at ${lib} (brew install sqlite, or set RIG_SQLITE_LIB)`);
  Database.setCustomSQLite(lib);
}

installNet();

/** A small key-value file: the phone's storage survives a kill, like MMKV and the Keychain. */
function fileMap(name: string) {
  const file = join(PHONE_DIR!, name);
  let data: Record<string, any> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const save = () => writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
  return {
    get: (k: string) => data[k],
    set: (k: string, v: any) => {
      data[k] = v;
      save();
    },
    del: (k: string) => {
      delete data[k];
      save();
    },
    keys: () => Object.keys(data),
    clear: () => {
      data = {};
      save();
    },
  };
}

/** What the app told the person through Alert.alert, and which button the rig pressed. */
export interface ToldAlert {
  at: number;
  title: string;
  message: string;
  buttons: string[];
  pressed: string | null;
}
const alerts = {
  list: [] as ToldAlert[],
  /** Button texts to press, most wanted first. Else the cancel button, else nothing. */
  prefer: [] as string[],
};
// The phone's main file reads these (a preload and an import may be two module copies).
(globalThis as any).__rigAlerts = alerts;

function alertStandIn(title: string, message?: string, buttons?: any[], options?: any): void {
  const list = Array.isArray(buttons) ? buttons : [];
  let chosen = list.find((b) => alerts.prefer.includes(b?.text));
  // A person gives up on "Try again" after a couple of rounds.
  if (chosen?.text === 'Try again' && alerts.list.filter((a) => a.pressed === 'Try again').length >= 2) chosen = undefined;
  if (!chosen) chosen = list.find((b) => b?.style === 'cancel');
  alerts.list.push({
    at: Date.now(),
    title: String(title ?? ''),
    message: String(message ?? ''),
    buttons: list.map((b) => String(b?.text ?? '')),
    pressed: chosen?.text ?? null,
  });
  // Pressed on a later tick, as a person would.
  setTimeout(() => {
    if (chosen?.onPress) chosen.onPress();
    else if (!chosen) options?.onDismiss?.();
  }, 0);
}

const object = (exports: Record<string, unknown>) => () => ({ loader: 'object' as const, exports });

plugin({
  name: 'sync-rig-react-native-edges',
  setup(build) {
    build.module(
      'react-native',
      object({
        Platform: { OS: 'ios', Version: '0', select: (o: any) => o?.ios ?? o?.default },
        Settings: { get: () => undefined, set: () => {} },
        Alert: { alert: alertStandIn },
        NativeModules: {},
        AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
        Linking: { openURL: async () => {} },
      }),
    );
    build.module('react-native-mmkv', () => {
      const m = fileMap('mmkv.json');
      const store = {
        getString: (k: string) => (typeof m.get(k) === 'string' ? m.get(k) : undefined),
        getNumber: (k: string) => (typeof m.get(k) === 'number' ? m.get(k) : undefined),
        getBoolean: (k: string) => (typeof m.get(k) === 'boolean' ? m.get(k) : undefined),
        set: (k: string, v: any) => m.set(k, v),
        remove: (k: string) => m.del(k),
        delete: (k: string) => m.del(k),
        contains: (k: string) => m.get(k) !== undefined,
        getAllKeys: () => m.keys(),
        clearAll: () => m.clear(),
      };
      return { loader: 'object', exports: { createMMKV: () => store, MMKV: class {} } };
    });
    build.module('react-native-keychain', () => {
      const m = fileMap('keychain.json');
      return {
        loader: 'object',
        exports: {
          ACCESSIBLE: { AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu', WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'wu' },
          STORAGE_TYPE: { AES_GCM_NO_AUTH: 'aes' },
          getGenericPassword: async (o: any) => {
            const v = m.get(o?.service ?? 'default');
            return v ? { username: v.username, password: v.password, service: o?.service } : false;
          },
          setGenericPassword: async (username: string, password: string, o: any) => {
            m.set(o?.service ?? 'default', { username, password });
            return { service: o?.service };
          },
          resetGenericPassword: async (o: any) => {
            m.del(o?.service ?? 'default');
            return true;
          },
        },
      };
    });
    build.module(
      '@dr.pogodin/react-native-fs',
      object({
        DocumentDirectoryPath: join(PHONE_DIR!, 'Documents'),
        LibraryDirectoryPath: PHONE_DIR!,
        exists: async (p: string) => existsSync(p),
        unlink: async (p: string) => unlinkSync(p),
      }),
    );
    build.module('react-native-device-info', () => {
      const id = `rig-${PHONE_DIR!.split('/').pop()}`;
      return { loader: 'object', exports: { default: { getUniqueId: async () => id }, getUniqueId: async () => id } };
    });
    build.module('@react-native-community/netinfo', () => {
      const state = () => ({
        isConnected: net.api === 'up',
        isInternetReachable: net.api === 'up',
        type: net.api === 'up' ? 'wifi' : 'none',
      });
      const api = { fetch: async () => state(), addEventListener: () => () => {} };
      return { loader: 'object', exports: { default: api, ...api } };
    });
    build.module('@powersync/react-native', async () => ({
      loader: 'object',
      exports: await import(join(import.meta.dir, 'ps-shim.ts')),
    }));
  },
});
