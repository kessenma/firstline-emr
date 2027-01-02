// The seen set belongs to the phone (F6): sign-out, "remove this phone's data", a switch of
// account or server and leaving the demo keep it, so the next person on the phone sees no
// repeat. Nothing in the app removes keys by a list it could be put on: the removal code names
// its keys or sweeps by prefix, and the store's rewrite keeps every entry still there. This file
// reads the source and fails when that changes, and runs the rewrite with the key in the store.
import fs from 'fs';
import path from 'path';
import { AppendOnlyStore } from '../../testing/appendOnlyStore';

jest.mock('react-native-mmkv', () => {
  const { AppendOnlyStore: Store } = jest.requireActual('../../testing/appendOnlyStore');
  const stores = new Map<string, unknown>();
  return {
    createMMKV: jest.fn(({ id }: { id: string }) => {
      if (!stores.has(id)) stores.set(id, new Store());
      return stores.get(id);
    }),
    deleteMMKV: jest.fn((id: string) => stores.delete(id)),
  };
});
jest.mock('../../utils/mmkv', () => {
  const { AppendOnlyStore: Store } = jest.requireActual('../../testing/appendOnlyStore');
  return { storage: new Store() };
});
jest.mock('../../services/pickedFiles', () => ({ removePickerFiles: jest.fn(async () => 0) }));
jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/cache',
  exists: jest.fn(async () => false),
  unlink: jest.fn(async () => undefined),
}));

import { SEEN_KEY, readStoredSeen, writeStoredSeen } from '../seenStore';
import { scrubKeyValueStore } from '../../services/localLeftovers';

const SRC = path.resolve(__dirname, '../..');
const OWN = path.resolve(__dirname, '..');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === '__mocks__' || file === OWN) continue;
      sourceFiles(file, out);
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(file);
    }
  }
  return out;
}

const files = sourceFiles(SRC).concat(path.resolve(SRC, '../App.tsx'));
const read = (file: string) => fs.readFileSync(file, 'utf8');
const rel = (file: string) => path.relative(path.resolve(SRC, '..'), file);

describe("What's new's seen set outlives sign-out and data removal", () => {
  it('reads the app’s source', () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it('nothing outside src/whatsNew names the key', () => {
    const users = files.filter((file) => read(file).includes(SEEN_KEY));
    expect(users.map(rel)).toEqual([]);
  });

  it('the key carries no prefix a sweep by prefix would catch', () => {
    // Sweeps go by '@fajr_emr:' (server settings, org profiles) and the call jobs' own prefix.
    expect(SEEN_KEY.startsWith('@')).toBe(false);
    expect(SEEN_KEY).toMatch(/^whatsNew\.[a-zA-Z]+$/);
  });

  it('nothing empties the whole key-value store', () => {
    const callers = files.filter((file) => /\bstorage(Helpers)?\.clearAll\(/.test(read(file)) && rel(file) !== 'src/utils/mmkv.ts');
    expect(callers.map(rel)).toEqual([]);
  });

  it('"remove this phone\'s data" rewrites the store and keeps the seen set', () => {
    const { storage } = jest.requireMock('../../utils/mmkv') as { storage: AppendOnlyStore };
    writeStoredSeen('["0000abcd","1234beef"]');
    storage.set('user', JSON.stringify({ firstName: 'Testname' }));
    storage.remove('user');
    expect(scrubKeyValueStore(storage as never)).toBe(true);
    expect(readStoredSeen()).toBe('["0000abcd","1234beef"]');
    expect(storage.getString('user')).toBeUndefined();
  });
});
