import fs from 'fs';
import path from 'path';
import { gunzipSync } from 'zlib';
import { ICD10CM_COMMON, ICD10CM_COMMON_EDITION } from '../../data/icd10cmCommon';
import { ICD10CM_EXTRA, ICD10CM_EXTRA_EDITION } from '../../data/icd10cmExtra';
import { PHONE_CODE_LIST_SIZES } from '@firstline/shared/org';
import {
  chooseCodeResults,
  codeSearchUrl,
  codeSourceLine,
  fetchServerCodes,
  offlineCodeCount,
  parseServerCodeResults,
  searchOfflineCodes,
} from '../icd10Codes';

// The server's list, the file the phone list is built from (scripts/phone-codes/build.ts).
const SERVER_FILE = path.resolve(
  __dirname,
  `../../../../web/data/codes/icd10cm-${ICD10CM_COMMON_EDITION}.tsv.gz`,
);

function serverTitles(): Map<string, string> {
  const text = gunzipSync(fs.readFileSync(SERVER_FILE)).toString('utf8');
  const map = new Map<string, string>();
  for (const line of text.split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const tab = line.indexOf('\t');
    map.set(line.slice(0, tab), line.slice(tab + 1));
  }
  return map;
}

describe('bundled ICD-10-CM list', () => {
  const entries = ICD10CM_COMMON.map((l) => {
    const tab = l.indexOf('\t');
    return { code: l.slice(0, tab), display: l.slice(tab + 1) };
  });

  it('every code is in the server list with the same title', () => {
    const server = serverTitles();
    expect(server.size).toBeGreaterThan(70000);
    const wrong = entries.filter((e) => server.get(e.code) !== e.display);
    expect(wrong).toEqual([]);
  });

  it('stays small: a few thousand codes, under 300 KB gzipped', () => {
    expect(entries.length).toBeGreaterThan(2000);
    expect(entries.length).toBeLessThanOrEqual(5000);
    const gz = require('zlib').gzipSync(Buffer.from(ICD10CM_COMMON.join('\n'))).length;
    expect(gz).toBeLessThan(300 * 1024);
  });

  it('is sorted, without duplicates, and keeps only initial-encounter injury codes', () => {
    const codes = entries.map((e) => e.code);
    expect([...codes].sort()).toEqual(codes);
    expect(new Set(codes).size).toBe(codes.length);
    const later = codes.filter((c) => /^[ST]/.test(c) && c.replace('.', '').length === 7 && !c.endsWith('A'));
    expect(later).toEqual([]);
  });

  it('has the codes used in the demo data and common conditions', () => {
    const codes = new Set(entries.map((e) => e.code));
    for (const c of ['E11.9', 'J45.909', 'M54.50', 'S82.201A', 'T84.52XA', 'I10', 'B54', 'E43', 'A09']) {
      expect(codes.has(c)).toBe(true);
    }
  });
});

describe('searchOfflineCodes', () => {
  it('finds a code prefix with or without the dot', () => {
    const found = searchOfflineCodes('E11').map((r) => r.code);
    expect(found.length).toBeGreaterThan(5);
    expect(found.every((c) => c.startsWith('E11'))).toBe(true);
    expect(searchOfflineCodes('E119')[0].code).toBe('E11.9');
  });

  it('finds words in any order, shortest title first', () => {
    const found = searchOfflineCodes('mellitus type 2');
    expect(found.map((r) => r.code)).toContain('E11.9');
    const lengths = found.map((r) => r.display.length);
    expect([...lengths].sort((a, b) => a - b)).toEqual(lengths);
    expect(searchOfflineCodes('malaria').length).toBeGreaterThan(0);
  });

  it('returns at most 50 and nothing for short queries', () => {
    expect(searchOfflineCodes('diab').length).toBeLessThanOrEqual(50);
    expect(searchOfflineCodes('d')).toEqual([]);
  });

  it('searches the larger list only when the organization picks it (Q93)', () => {
    expect(searchOfflineCodes('trichomoniasis')).toEqual([]);
    expect(searchOfflineCodes('trichomoniasis', undefined, 'extended').map((r) => r.code)).toContain('A59.9');
    // The larger list still has every common code
    expect(searchOfflineCodes('E119', undefined, 'extended')[0].code).toBe('E11.9');
    expect(offlineCodeCount('common')).toBe(ICD10CM_COMMON.length);
    expect(offlineCodeCount('extended')).toBe(ICD10CM_COMMON.length + ICD10CM_EXTRA.length);
  });
});

describe('the larger list (Q93)', () => {
  const extra = ICD10CM_EXTRA.map((l) => {
    const tab = l.indexOf('\t');
    return { code: l.slice(0, tab), display: l.slice(tab + 1) };
  });

  it('every added code is in the server list with the same title, same edition', () => {
    expect(ICD10CM_EXTRA_EDITION).toBe(ICD10CM_COMMON_EDITION);
    const server = serverTitles();
    const wrong = extra.filter((e) => server.get(e.code) !== e.display);
    expect(wrong).toEqual([]);
  });

  it('adds only new codes, sorted, initial-encounter injuries only, about 6,000 together', () => {
    const common = new Set(ICD10CM_COMMON.map((l) => l.slice(0, l.indexOf('\t'))));
    const codes = extra.map((e) => e.code);
    expect(codes.filter((c) => common.has(c))).toEqual([]);
    expect([...codes].sort()).toEqual(codes);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.filter((c) => /^[ST]/.test(c) && c.replace('.', '').length === 7 && !c.endsWith('A'))).toEqual([]);
    const total = common.size + codes.length;
    expect(total).toBeGreaterThan(5000);
    expect(total).toBeLessThanOrEqual(7000);
    const gz = require('zlib').gzipSync(Buffer.from(ICD10CM_EXTRA.join('\n'))).length;
    expect(gz).toBeLessThan(100 * 1024);
  });

  it('matches the sizes the admin setting shows', () => {
    expect(PHONE_CODE_LIST_SIZES.common).toBe(ICD10CM_COMMON.length);
    expect(PHONE_CODE_LIST_SIZES.extended).toBe(ICD10CM_COMMON.length + ICD10CM_EXTRA.length);
  });

  it('says where results come from, without "common" for the larger list', () => {
    const base = { source: 'phone' as const, checking: false, results: [{ code: 'A59.9', display: 'x' }] };
    expect(codeSourceLine({ ...base, offlineCount: 3922 })).toBe('From the 3,922 common codes on this phone.');
    expect(codeSourceLine({ ...base, offlineCount: 5969, codeList: 'extended' })).toBe(
      'From the 5,969 codes on this phone.',
    );
  });
});

describe('server search helpers', () => {
  it('builds the route URL from getApiUrl()', () => {
    expect(codeSearchUrl('https://x.example/api', ' type 2 ')).toBe(
      'https://x.example/api/icd10/search?q=type%202',
    );
    expect(codeSearchUrl('https://x.example/api/', 'E11.9')).toBe(
      'https://x.example/api/icd10/search?q=E11.9',
    );
  });

  it('reads the route answer and rejects other shapes', () => {
    expect(
      parseServerCodeResults({ results: [{ code: 'A00.0', description: 'Cholera' }, { code: 5 }] }),
    ).toEqual([{ code: 'A00.0', display: 'Cholera' }]);
    expect(parseServerCodeResults({ error: 'Unauthorized' })).toBeNull();
    expect(parseServerCodeResults(null)).toBeNull();
  });

  it('shows the server answer only for the same query', () => {
    const offline = [{ code: 'E11.9', display: 'x' }];
    const server = { query: 'diab', results: [{ code: 'E08.9', display: 'y' }] };
    expect(chooseCodeResults('diab ', offline, server)).toEqual({ results: server.results, source: 'server' });
    expect(chooseCodeResults('diabe', offline, server)).toEqual({ results: offline, source: 'phone' });
    expect(chooseCodeResults('diab', offline, null).source).toBe('phone');
  });

  it('fetchServerCodes sends the token and falls back to null on any failure', async () => {
    const calls: { url: string; auth: string }[] = [];
    const ok = async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, auth: init.headers.Authorization });
      return { ok: true, json: async () => ({ results: [{ code: 'Q90.9', description: 'Down syndrome, unspecified' }] }) };
    };
    await expect(
      fetchServerCodes('down syndrome', { apiBase: 'https://x.example/api', token: 't1', fetchImpl: ok }),
    ).resolves.toEqual([{ code: 'Q90.9', display: 'Down syndrome, unspecified' }]);
    expect(calls).toEqual([{ url: 'https://x.example/api/icd10/search?q=down%20syndrome', auth: 'Bearer t1' }]);

    const offline = async () => {
      throw new TypeError('Network request failed');
    };
    const notOk = async () => ({ ok: false, json: async () => ({}) });
    const opts = { apiBase: 'https://x.example/api', token: 't1' };
    await expect(fetchServerCodes('down', { ...opts, fetchImpl: offline })).resolves.toBeNull();
    await expect(fetchServerCodes('down', { ...opts, fetchImpl: notOk })).resolves.toBeNull();
    await expect(fetchServerCodes('down', { ...opts, token: null, fetchImpl: ok })).resolves.toBeNull();
    await expect(fetchServerCodes('d', { ...opts, fetchImpl: ok })).resolves.toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('fetchServerCodes gives up after the timeout', async () => {
    const hang = (_url: string, init: { signal?: AbortSignal }) =>
      new Promise<never>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    await expect(
      fetchServerCodes('down', { apiBase: 'https://x.example/api', token: 't', fetchImpl: hang, timeoutMs: 20 }),
    ).resolves.toBeNull();
  });
});
