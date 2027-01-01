// The direction decision, case by case (direction.ts), and what a phone then does.
//
// The first table is the pure function. The second part plays whole stories (pick, kill,
// reopen) against a small model of React Native 0.84's own rule, written from its source:
//
//   iOS      React/Modules/RCTI18nUtil.m: right to left when forced, or when allowed and the
//            language the app itself runs in is right to left. This app declares English
//            only (Info.plist), so by itself it stays left to right on an Arabic iPhone.
//   Android  modules/i18nmanager/I18nUtil.kt: right to left when the manifest supports it
//            (ours does) and it is forced, or allowed and its "device language" check says
//            so. In 0.84 that check reads the first of all available locales, not the
//            phone's language. `mirrorsByItself` stands for its answer, both ways.
//
// The model was read, not run: nothing here was seen on a simulator or a device.
import { dirOf, type Direction, type UiLanguage } from '@firstline/shared/i18n';
import { DIRECTION_KEY, askedDirection, decideDirection, type DirectionInput, type DirectionStep } from '../direction';

const RTL = { allowRTL: true, forceRTL: true };
const LTR = { allowRTL: false, forceRTL: false };
const DEFAULTS = { allowRTL: true, forceRTL: false };
const NOTHING: DirectionStep = { set: null, record: undefined, notice: false };

type Row = Omit<DirectionInput, 'wanted' | 'managed'> & { lang: UiLanguage; want: DirectionStep; sees: string };

describe('decideDirection: a build with languages', () => {
  const rows: Row[] = [
    // At start
    { lang: 'en', nativeRtl: false, asked: null, when: 'start', want: { set: LTR, record: 'ltr', notice: false }, sees: 'first start, English: nothing changes on screen' },
    { lang: 'en', nativeRtl: false, asked: 'ltr', when: 'start', want: NOTHING, sees: 'English, left to right' },
    { lang: 'de', nativeRtl: false, asked: 'ltr', when: 'start', want: NOTHING, sees: 'German, left to right' },
    { lang: 'ar', nativeRtl: true, asked: 'rtl', when: 'start', want: NOTHING, sees: 'Arabic, mirrored' },
    { lang: 'ar', nativeRtl: false, asked: null, when: 'start', want: { set: RTL, record: 'rtl', notice: true }, sees: 'first start on an Arabic phone: Arabic text, layout still left to right, the notice' },
    { lang: 'ar', nativeRtl: true, asked: null, when: 'start', want: { set: RTL, record: 'rtl', notice: false }, sees: 'Arabic on a phone that mirrors by itself: mirrored, no notice' },
    { lang: 'ar', nativeRtl: false, asked: 'rtl', when: 'start', want: { set: RTL, record: undefined, notice: false }, sees: 'the wish did not hold: Arabic text, left to right, asked again without a notice' },
    { lang: 'en', nativeRtl: true, asked: null, when: 'start', want: { set: LTR, record: 'ltr', notice: true }, sees: 'English on a phone that mirrors by itself: English, mirrored, the notice' },
    { lang: 'en', nativeRtl: true, asked: 'rtl', when: 'start', want: { set: LTR, record: 'ltr', notice: true }, sees: 'Arabic was chosen and is no longer offered: English, still mirrored, the notice' },
    { lang: 'de', nativeRtl: true, asked: 'rtl', when: 'start', want: { set: LTR, record: 'ltr', notice: true }, sees: 'the same with German' },
    { lang: 'en', nativeRtl: true, asked: 'ltr', when: 'start', want: { set: LTR, record: undefined, notice: false }, sees: 'the wish did not hold: English, mirrored, asked again without a notice' },
    { lang: 'ar', nativeRtl: false, asked: 'ltr', when: 'start', want: { set: RTL, record: 'rtl', notice: true }, sees: 'Arabic came from the device after English ran: Arabic text, left to right, the notice' },
    // Right after a pick (lang is the language picked)
    { lang: 'ar', nativeRtl: false, asked: 'ltr', when: 'pick', want: { set: RTL, record: 'rtl', notice: true }, sees: 'English or German to Arabic: Arabic text, left to right until reopened, the notice' },
    { lang: 'en', nativeRtl: true, asked: 'rtl', when: 'pick', want: { set: LTR, record: 'ltr', notice: true }, sees: 'Arabic to English: English text, mirrored until reopened, the notice' },
    { lang: 'de', nativeRtl: true, asked: 'rtl', when: 'pick', want: { set: LTR, record: 'ltr', notice: true }, sees: 'Arabic to German: German text, mirrored until reopened, the notice' },
    { lang: 'de', nativeRtl: false, asked: 'ltr', when: 'pick', want: { set: LTR, record: 'ltr', notice: false }, sees: 'English to German: no change of direction (the picker still shows its notice)' },
    { lang: 'en', nativeRtl: false, asked: 'rtl', when: 'pick', want: { set: LTR, record: 'ltr', notice: false }, sees: 'Arabic picked, then English again before reopening: the wish for right to left is taken back' },
    { lang: 'ar', nativeRtl: true, asked: 'ltr', when: 'pick', want: { set: RTL, record: 'rtl', notice: false }, sees: 'English picked, then Arabic again before reopening: stays mirrored' },
    { lang: 'ar', nativeRtl: true, asked: 'rtl', when: 'pick', want: { set: RTL, record: 'rtl', notice: false }, sees: 'Arabic picked while Arabic is in use: nothing changes' },
  ];

  it.each(rows)('$when · $lang · started right to left: $nativeRtl · asked before: $asked → $sees', (row) => {
    const { lang, want, ...rest } = row;
    expect(rest.sees).not.toBe('');
    expect(decideDirection({ managed: true, wanted: dirOf(lang), nativeRtl: rest.nativeRtl, asked: rest.asked, when: rest.when })).toEqual(want);
  });

  it('covers every combination, and each answer follows the same three rules', () => {
    let count = 0;
    for (const wanted of ['ltr', 'rtl'] as Direction[]) {
      for (const nativeRtl of [false, true]) {
        for (const asked of [null, 'ltr', 'rtl'] as (Direction | null)[]) {
          for (const when of ['start', 'pick'] as const) {
            count += 1;
            const step = decideDirection({ managed: true, wanted, nativeRtl, asked, when });
            const differs = nativeRtl !== (wanted === 'rtl');
            // 1. What is asked for is always the language's direction, both switches together.
            if (step.set) expect(step.set).toEqual(wanted === 'rtl' ? RTL : LTR);
            // 2. React Native is told whenever this run, or the last wish, is the other way.
            if (differs || asked !== wanted || when === 'pick') expect(step.set).not.toBeNull();
            else expect(step.set).toBeNull();
            // 3. A notice only when this run shows the other direction, and never twice for one wish.
            expect(step.notice).toBe(differs && !(when === 'start' && asked === wanted));
            // The record never names another direction than the one asked for.
            expect([undefined, wanted]).toContain(step.record);
          }
        }
      }
    }
    expect(count).toBe(24);
  });
});

describe('decideDirection: an English-only build', () => {
  it('never touches a phone that never asked (every phone today)', () => {
    for (const wanted of ['ltr', 'rtl'] as Direction[]) {
      for (const nativeRtl of [false, true]) {
        for (const when of ['start', 'pick'] as const) {
          expect(decideDirection({ managed: false, wanted, nativeRtl, asked: null, when })).toEqual(NOTHING);
        }
      }
    }
  });

  it('gives React Native its defaults back once, on a phone that asked under an earlier build', () => {
    for (const asked of ['ltr', 'rtl'] as Direction[]) {
      for (const nativeRtl of [false, true]) {
        expect(decideDirection({ managed: false, wanted: 'ltr', nativeRtl, asked, when: 'start' })).toEqual({
          set: DEFAULTS,
          record: null,
          notice: false,
        });
      }
    }
  });
});

describe('the stored record', () => {
  it('is kept under one key and read strictly', () => {
    expect(DIRECTION_KEY).toBe('ui_direction_asked');
    expect(askedDirection('rtl')).toBe('rtl');
    expect(askedDirection('ltr')).toBe('ltr');
    for (const other of [undefined, null, '', 'RTL', 'true', 1, true, {}]) expect(askedDirection(other)).toBeNull();
  });
});

// ── Whole stories ─────────────────────────────────────────────────────────────────────────

type Platform = 'ios' | 'android';

/** A phone as far as direction goes: React Native's two stored switches and our record. */
class Phone {
  allow = true;
  force = false;
  asked: Direction | null = null;
  nativeRtl = false;
  /** Lets a story lose what was asked for (the app killed before the switches were written). */
  losesWrites = false;
  /** Lets a story stand for a platform that does not follow the switches at all. */
  ignoresSwitches = false;

  constructor(
    readonly platform: Platform,
    /** What the platform's own check answers when nothing is forced (see the top of this file). */
    readonly mirrorsByItself: boolean,
    readonly managed = true,
  ) {}

  /** The app is closed and opened: React Native reads its switches. Returns the step taken. */
  start(lang: UiLanguage): DirectionStep {
    this.nativeRtl = this.ignoresSwitches ? this.mirrorsByItself : this.force || (this.allow && this.mirrorsByItself);
    return this.take(lang, 'start');
  }

  pick(lang: UiLanguage): DirectionStep {
    return this.take(lang, 'pick');
  }

  private take(lang: UiLanguage, when: 'start' | 'pick'): DirectionStep {
    const step = decideDirection({ managed: this.managed, wanted: dirOf(lang), nativeRtl: this.nativeRtl, asked: this.asked, when });
    if (step.set && !this.losesWrites) {
      this.allow = step.set.allowRTL;
      this.force = step.set.forceRTL;
    }
    if (step.record !== undefined) this.asked = step.record;
    return step;
  }
}

const PHONES: { platform: Platform; mirrorsByItself: boolean; name: string }[] = [
  { platform: 'ios', mirrorsByItself: false, name: 'iPhone (the app declares English only)' },
  { platform: 'android', mirrorsByItself: false, name: 'Android, its own check says left to right' },
  { platform: 'android', mirrorsByItself: true, name: 'Android, its own check says right to left' },
];
const LANGS: UiLanguage[] = ['en', 'ar', 'de'];

describe.each(PHONES)('stories on $name', ({ platform, mirrorsByItself }) => {
  /** A phone that has run `lang` long enough to be at rest. */
  function settledIn(lang: UiLanguage): Phone {
    const phone = new Phone(platform, mirrorsByItself);
    phone.start(lang);
    phone.start(lang);
    expect(phone.start(lang)).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(lang === 'ar');
    return phone;
  }

  it.each(LANGS.flatMap((now) => LANGS.map((chosen) => ({ now, chosen }))))(
    'in $now, picks $chosen, the app is killed, then opened again',
    ({ now, chosen }) => {
      const phone = settledIn(now);
      const atPick = phone.pick(chosen);
      // The notice comes exactly when the direction has to change.
      expect(atPick.notice).toBe(dirOf(now) !== dirOf(chosen));
      // Until the app is reopened the layout stays as it started.
      expect(phone.nativeRtl).toBe(now === 'ar');
      // Killed and opened again: the layout is the language's, and nothing more is asked.
      expect(phone.start(chosen)).toEqual(NOTHING);
      expect(phone.nativeRtl).toBe(chosen === 'ar');
    },
  );

  it('Arabic, then back to English: two notices, two reopenings, left to right at the end', () => {
    const phone = settledIn('en');
    expect(phone.pick('ar').notice).toBe(true);
    expect(phone.start('ar')).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(true);
    expect(phone.pick('en').notice).toBe(true);
    expect(phone.start('en')).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(false);
  });

  it('Arabic picked and English picked again before reopening: the next start is left to right', () => {
    const phone = settledIn('en');
    phone.pick('ar');
    expect(phone.pick('en').notice).toBe(false);
    expect(phone.start('en')).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(false);
  });

  it('first start with the device in Arabic: one notice, mirrored from the second start', () => {
    const phone = new Phone(platform, mirrorsByItself);
    const first = phone.start('ar');
    // A phone that mirrors by itself is already right to left and needs no notice.
    expect(first.notice).toBe(!mirrorsByItself);
    expect(phone.start('ar')).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(true);
  });

  it('the phone is set to Arabic and the app runs in English: left to right, at the latest after one reopening', () => {
    const phone = new Phone(platform, mirrorsByItself);
    const first = phone.start('en');
    // Only a phone that mirrors by itself starts the wrong way round and shows the notice.
    expect(phone.nativeRtl).toBe(mirrorsByItself);
    expect(first.notice).toBe(mirrorsByItself);
    expect(phone.start('en')).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(false);
  });

  it('the wish is lost once (killed before it was written): asked again quietly, right at the following start', () => {
    const phone = settledIn('en');
    phone.losesWrites = true;
    expect(phone.pick('ar').notice).toBe(true);
    phone.losesWrites = false;
    const reopened = phone.start('ar');
    expect(phone.nativeRtl).toBe(false);
    expect(reopened).toEqual({ set: RTL, record: undefined, notice: false });
    expect(phone.start('ar')).toEqual(NOTHING);
    expect(phone.nativeRtl).toBe(true);
  });

  it('a platform that never follows the switches gets one notice, not one at every start', () => {
    const phone = new Phone(platform, false);
    phone.ignoresSwitches = true;
    phone.start('en');
    expect(phone.pick('ar').notice).toBe(true);
    for (let i = 0; i < 5; i += 1) expect(phone.start('ar').notice).toBe(false);
  });

  it('an English-only build on a phone that never asked: nothing is ever set', () => {
    const phone = new Phone(platform, mirrorsByItself, false);
    for (let i = 0; i < 3; i += 1) expect(phone.start('en')).toEqual(NOTHING);
    expect([phone.allow, phone.force, phone.asked]).toEqual([true, false, null]);
    // The layout is whatever the platform does by itself, as on main.
    expect(phone.nativeRtl).toBe(mirrorsByItself);
  });

  it('an English-only build after one with Arabic: the defaults come back, quietly, in one start', () => {
    const before = settledIn('ar');
    const phone = new Phone(platform, mirrorsByItself, false);
    Object.assign(phone, { allow: before.allow, force: before.force, asked: before.asked });
    expect(phone.start('en')).toEqual({ set: DEFAULTS, record: null, notice: false });
    expect(phone.start('en')).toEqual(NOTHING);
    expect([phone.allow, phone.force, phone.asked]).toEqual([true, false, null]);
    expect(phone.nativeRtl).toBe(mirrorsByItself);
  });
});
