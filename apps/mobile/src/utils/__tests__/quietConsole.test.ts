import fs from 'fs';
import path from 'path';
import { quietConsoleInRelease } from '../quietConsole';

type Level = 'log' | 'info' | 'debug' | 'warn' | 'error';
const LEVELS: Level[] = ['log', 'info', 'debug', 'warn', 'error'];

/** A stand-in console that remembers what each level was asked to write. */
function recordingConsole() {
  const written: Record<Level, unknown[][]> = { log: [], info: [], debug: [], warn: [], error: [] };
  const target = {} as Record<Level, (...args: unknown[]) => void>;
  for (const level of LEVELS) {
    target[level] = (...args: unknown[]) => {
      written[level].push(args);
    };
  }
  return { target, written };
}

describe('quietConsoleInRelease', () => {
  it('in a release build, log, info and debug write nothing', () => {
    const { target, written } = recordingConsole();
    quietConsoleInRelease(target, false);
    target.log('step done');
    target.info('step done');
    target.debug('step done');
    expect(written.log).toEqual([]);
    expect(written.info).toEqual([]);
    expect(written.debug).toEqual([]);
  });

  it('in a release build, warn and error still write', () => {
    const { target, written } = recordingConsole();
    const { warn, error } = target;
    quietConsoleInRelease(target, false);
    expect(target.warn).toBe(warn);
    expect(target.error).toBe(error);
    target.warn('could not reach the server', 503);
    target.error('upload failed');
    expect(written.warn).toEqual([['could not reach the server', 503]]);
    expect(written.error).toEqual([['upload failed']]);
  });

  it('the quiet levels still take any arguments and return nothing', () => {
    const { target } = recordingConsole();
    quietConsoleInRelease(target, false);
    expect(target.log()).toBeUndefined();
    expect(target.info('a', { b: 1 }, new Error('c'))).toBeUndefined();
  });

  it('a development build is left as it is', () => {
    const { target, written } = recordingConsole();
    const before = { ...target };
    quietConsoleInRelease(target, true);
    for (const level of LEVELS) expect(target[level]).toBe(before[level]);
    target.log('step done');
    expect(written.log).toEqual([['step done']]);
  });

  it('importing the file under a development build (jest) leaves console alone', () => {
    const before = { log: console.log, info: console.info, debug: console.debug };
    jest.isolateModules(() => {
      require('../quietConsole');
    });
    expect(console.log).toBe(before.log);
    expect(console.info).toBe(before.info);
    expect(console.debug).toBe(before.debug);
  });
});

describe('the entry file', () => {
  const entry = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'index.js'), 'utf8');

  it('imports quietConsole before anything else, so no start-up line is written first', () => {
    const imports = [...entry.matchAll(/^\s*import\s[^;]*?['"]([^'"]+)['"];/gm)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(3);
    expect(imports[0]).toBe('./src/utils/quietConsole');
  });

  it('has no require() in front of its imports', () => {
    const firstImport = entry.search(/^\s*import\s/m);
    expect(entry.slice(0, firstImport)).not.toMatch(/\brequire\(/);
  });
});
