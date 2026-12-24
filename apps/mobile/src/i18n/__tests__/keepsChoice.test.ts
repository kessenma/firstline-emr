// The choice belongs to the phone: sign-out, a switch of account, a switch of server and
// leaving the demo keep it. They can only lose it by emptying the phone's whole key-value
// store, or by naming one of the feature's two keys. Nothing in the app does either today;
// this file reads the source and fails when that changes, so the change is made knowingly.
import fs from 'fs';
import path from 'path';
import { DIRECTION_KEY } from '../direction';
import { LANGUAGE_KEY } from '../language';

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

describe('the choice outlives sign-out, account switch, server switch and the demo', () => {
  it('reads the app’s source', () => {
    expect(files.length).toBeGreaterThan(500);
  });

  it('nothing empties the whole key-value store', () => {
    // The helper in utils/mmkv.ts offers it; nobody may call it without thinking of the language.
    const callers = files.filter((file) => /\bstorage(Helpers)?\.clearAll\(/.test(read(file)) && rel(file) !== 'src/utils/mmkv.ts');
    expect(callers.map(rel)).toEqual([]);
  });

  it('nothing outside this folder names the feature’s keys', () => {
    const quoted = (key: string) => new RegExp(`['"\`]${key}['"\`]`);
    const users = files.filter((file) => quoted(LANGUAGE_KEY).test(read(file)) || quoted(DIRECTION_KEY).test(read(file)));
    expect(users.map(rel)).toEqual([]);
  });

  it('the keys carry no prefix that a sweep by prefix would catch', () => {
    // Sweeps in the app go by prefix (call transcription jobs, server services, org profile).
    for (const key of [LANGUAGE_KEY, DIRECTION_KEY]) {
      expect(key.startsWith('@fajr_emr:')).toBe(false);
      expect(key).toMatch(/^ui_[a-z_]+$/);
    }
    // src/testing/ holds stand-ins for tests (appendOnlyStore.ts models the store's file and
    // has its own getAllKeys); the app never runs them.
    const sweeps = files
      .filter((file) => !rel(file).startsWith('src/testing/') && /getAllKeys\(\)/.test(read(file)))
      .map(rel)
      .sort();
    expect(sweeps).toEqual(['src/components/patient-chart/video-call/hooks/useCallTranscriptionJobs.ts', 'src/utils/mmkv.ts']);
  });
});
