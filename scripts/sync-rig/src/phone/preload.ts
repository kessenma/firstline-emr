// scripts/sync-rig/src/phone/preload.ts
// Loaded before the headless phone starts (bun --preload). It stands in for the React Native
// modules at the edges, so the phone app's own files (PowerSyncService, TokenStorage, config,
// LocalDataGuard, the upload modules) load and run unchanged under Bun.
//
// Stand-ins, and what each one costs in fidelity: README.md, "What is real and what is not".
import { plugin } from 'bun';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installNet, net } from './net';

const PHONE_DIR = process.env.RIG_PHONE_DIR;
if (!PHONE_DIR) throw new Error('RIG_PHONE_DIR is not set');
mkdirSync(PHONE_DIR, { recursive: true });

// A release build: the app's release rules run, including "encrypted connections only".
(globalThis as any).__DEV__ = false;

// The rig's one exception to that rule: plain http to its OWN stack on this machine.
// `src/headless.ts` names the stack's web and sync addresses in RIG_STACK_ORIGINS; each must be
// on a loopback host, or the phone refuses to start. Nothing else is allowed in plain http,
// and the app's own rule for real builds (utils/encryptedTransport.ts) is not changed.
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const stackOrigins = (process.env.RIG_STACK_ORIGINS ?? '').split(',').filter(Boolean);
if (stackOrigins.length === 0) throw new Error('RIG_STACK_ORIGINS is not set (the rig names its own stack there)');
const allowedHostPorts = new Set(
  stackOrigins.map((origin) => {
    const u = new URL(origin);
    if (u.protocol !== 'http:' || !LOOPBACK_HOSTS.has(u.hostname) || !u.port) {
      throw new Error(`The rig allows plain http only to its own stack on this machine, not to ${origin}`);
    }
    return u.host;
  }),
);
/** True for an http:// or ws:// address on the rig's own stack. */
function rigStackPlainAddress(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url.trim());
    return (u.protocol === 'http:' || u.protocol === 'ws:') && allowedHostPorts.has(u.host);
  } catch {
    return false;
  }
}
(globalThis as any).__rigStackPlainAddress = rigStackPlainAddress;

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

// The app's transport rule, loaded with one addition: its `isPlainTransport` is renamed and
// wrapped so that an address on the rig's own stack does not count as plain. Every check in
// the file goes through that function (usableAddress, powersyncAddressProblem). The rule
// itself (`plainTransportAllowed`, which follows __DEV__) runs as written.
const TRANSPORT_FILE = /apps\/mobile\/src\/utils\/encryptedTransport\.ts$/;
const APP_DECLARATION = 'export function isPlainTransport(';
plugin({
  name: 'sync-rig-loopback-allowance',
  setup(build) {
    build.onLoad({ filter: TRANSPORT_FILE }, (args) => {
      const text = readFileSync(args.path, 'utf8');
      if (text.split(APP_DECLARATION).length !== 2) {
        throw new Error(`sync rig: ${args.path} no longer declares "${APP_DECLARATION}" once; update src/phone/preload.ts`);
      }
      const contents =
        text.replace(APP_DECLARATION, 'function appIsPlainTransport(') +
        '\n// Added by the sync rig (scripts/sync-rig/src/phone/preload.ts), never in the app.\n' +
        'export function isPlainTransport(url: string | null | undefined): boolean {\n' +
        '  return appIsPlainTransport(url) && !(globalThis as any).__rigStackPlainAddress(url);\n' +
        '}\n';
      return { loader: 'ts', contents };
    });
  },
});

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
        // localLeftovers.ts clears React Native's cookies through this module at "remove data".
        TurboModuleRegistry: {
          get: (name: string) => (name === 'Networking' ? { clearCookies: (done: (ok: boolean) => void) => done(true) } : null),
        },
        AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
        Linking: { openURL: async () => {} },
        // LocalDataGuard's "Share a copy" of held anesthesia changes; the rig never presses it.
        Share: { share: async () => ({ action: 'dismissedAction' }) },
      }),
    );
    build.module('react-native-mmkv', () => {
      // One file per store id, as MMKV keeps one file per instance. The default store keeps
      // the file name it always had. localLeftovers.ts copies the entries to a spare store,
      // empties the main one and copies them back (importAllFrom), then deletes the spare.
      const fileFor = (id?: string) => (!id || id === 'mmkv.default' ? 'mmkv.json' : `mmkv-${id.replace(/[^a-z0-9_-]/gi, '_')}.json`);
      const stores = new Map<string, any>();
      const makeStore = (id?: string) => {
        const file = fileFor(id);
        // MMKV hands every caller of one id the same store: share one in-memory copy per file.
        if (stores.has(file)) return stores.get(file);
        const m = fileMap(file);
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
          importAllFrom: (other: any) => {
            const keys: string[] = other.getAllKeys();
            for (const k of keys) m.set(k, other.__raw(k));
            return keys.length;
          },
          __raw: (k: string) => m.get(k),
        };
        stores.set(file, store);
        return store;
      };
      const deleteMMKV = (id: string) => {
        const file = fileFor(id);
        stores.delete(file);
        if (existsSync(join(PHONE_DIR!, file))) unlinkSync(join(PHONE_DIR!, file));
        return true;
      };
      return { loader: 'object', exports: { createMMKV: (o?: { id?: string }) => makeStore(o?.id), deleteMMKV, MMKV: class {} } };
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
        // The picker's copies and the network cache live here (pickedFiles.ts, localLeftovers.ts).
        CachesDirectoryPath: join(PHONE_DIR!, 'Caches'),
        TemporaryDirectoryPath: join(PHONE_DIR!, 'tmp'),
        exists: async (p: string) => existsSync(p),
        unlink: async (p: string) => rmSync(p, { recursive: true, force: false }),
        mkdir: async (p: string) => void mkdirSync(p, { recursive: true }),
        readDir: async (p: string) =>
          readdirSync(p, { withFileTypes: true }).map((d) => ({
            name: d.name,
            path: join(p, d.name),
            isFile: () => d.isFile(),
            isDirectory: () => d.isDirectory(),
          })),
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
