import * as fs from 'fs';
import * as path from 'path';
import { pickEngine, appleKnowsLanguage, type PickEngineInput } from '../speech/pickEngine';
import { APACHE_LICENCE_2_0 } from '../speech/apacheLicence';
import {
  MIT_LICENCE_SILERO,
  reflowLicence,
  TINYASR_CREDITS,
  TINYASR_CREDIT_LINE,
  TINYASR_PACK_CREDIT,
} from '../speech/tinyAsrCredits';

const base: PickEngineInput = {
  platform: 'ios',
  language: 'en',
  tinyAsrAvailable: true,
  appleAvailable: true,
  appleHasLanguage: true,
  appleOnDevice: false,
  userPrefersTinyAsr: false,
  orgForbidsAppleServers: false,
};

describe('pickEngine', () => {
  // One row per case: what goes in, which engine comes out.
  const table: Array<[string, Partial<PickEngineInput>, 'apple' | 'tinyasr' | null]> = [
    ['iPhone, English, switch off: Apple as before', {}, 'apple'],
    ['iPhone, English, Apple on the phone: Apple', { appleOnDevice: true }, 'apple'],
    ['iPhone, switch on: TinyASR', { userPrefersTinyAsr: true }, 'tinyasr'],
    ['iPhone, switch on, Apple on the phone: the switch wins', { userPrefersTinyAsr: true, appleOnDevice: true }, 'tinyasr'],
    ['iPhone, switch on, library missing: Apple', { userPrefersTinyAsr: true, tinyAsrAvailable: false }, 'apple'],
    ['iPhone, switch on, Pashto: no pack, Apple lacks it: none', { userPrefersTinyAsr: true, language: 'ps', appleHasLanguage: false }, null],
    ['iPhone, Farsi, Apple lacks it: TinyASR', { language: 'fa', appleHasLanguage: false }, 'tinyasr'],
    ['iPhone, org forbids Apple servers, not on the phone: TinyASR', { orgForbidsAppleServers: true }, 'tinyasr'],
    ['iPhone, org forbids Apple servers, on the phone: Apple', { orgForbidsAppleServers: true, appleOnDevice: true }, 'apple'],
    ['iPhone, org forbids, Pashto: none', { orgForbidsAppleServers: true, language: 'ps' }, null],
    ['iPhone without Apple module, no TinyASR: none', { appleAvailable: false, tinyAsrAvailable: false }, null],
    ['Android, English: TinyASR', { platform: 'android' }, 'tinyasr'],
    ['Android, en-US reads as English', { platform: 'android', language: 'en-US' }, 'tinyasr'],
    ['Android, switch value is ignored', { platform: 'android', userPrefersTinyAsr: false, appleAvailable: false }, 'tinyasr'],
    ['Android, library missing on this ABI: none', { platform: 'android', tinyAsrAvailable: false }, null],
    ['Android, Pashto: none', { platform: 'android', language: 'ps' }, null],
  ];

  it.each(table)('%s', (_name, change, expected) => {
    expect(pickEngine({ ...base, ...change })).toBe(expected);
  });

  it('asks Apple for English only until Phase 2', () => {
    expect(appleKnowsLanguage('en-US')).toBe(true);
    expect(appleKnowsLanguage('ar')).toBe(false);
  });
});

describe('TinyASR credits', () => {
  it('carries the Apache 2.0 text exactly as tinyasr ships it', () => {
    const file = fs.readFileSync(
      path.join(__dirname, '../../../ios/TinyAsr/LICENSE-tinyasr'),
      'utf8',
    );
    expect(APACHE_LICENCE_2_0.trim()).toBe(file.trim());
    expect(APACHE_LICENCE_2_0).toContain('Apache License');
    expect(APACHE_LICENCE_2_0).toContain('Version 2.0, January 2004');
  });

  it('the Android copy of the licence is the same file', () => {
    const ios = fs.readFileSync(path.join(__dirname, '../../../ios/TinyAsr/LICENSE-tinyasr'), 'utf8');
    const android = fs.readFileSync(
      path.join(__dirname, '../../../android/app/src/main/cpp/tinyasr/LICENSE-tinyasr'),
      'utf8',
    );
    expect(android).toBe(ios);
  });

  it('names the engine, its publisher and the licence on the line', () => {
    expect(TINYASR_CREDIT_LINE).toBe('Speech recognition by TinyASR (Telegram), Apache 2.0');
    expect(TINYASR_PACK_CREDIT).toContain('Apache 2.0');
  });

  it('every row has a licence text the sheet can show and an https site', () => {
    for (const row of TINYASR_CREDITS) {
      expect(row.siteUrl).toMatch(/^https:\/\//);
      expect(['apache', 'mit', 'ccby']).toContain(row.licenceText);
    }
    expect(MIT_LICENCE_SILERO).toContain('Silero Team');
  });

  it('reflows a licence into paragraphs without changing a word', () => {
    const flowed = reflowLicence(MIT_LICENCE_SILERO);
    expect(flowed.split('\n\n')).toHaveLength(5);
    const words = (s: string) => s.split(/\s+/).filter(Boolean);
    expect(words(flowed)).toEqual(words(MIT_LICENCE_SILERO));
    expect(words(reflowLicence(APACHE_LICENCE_2_0))).toEqual(words(APACHE_LICENCE_2_0));
  });
});
