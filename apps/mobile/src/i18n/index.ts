// apps/mobile/src/i18n/index.ts
//
// The language of this phone (docs/features/languages, contract.md → Phone specifics).
//
//   startLanguage()            called once while App.tsx loads, before any screen is drawn.
//                              Reads storage and the cached organization profile; no network,
//                              nothing awaited. Sets the facade's language and loads its
//                              catalog from the bundle.
//   settleDirectionAtStart()   called once after the app is on screen: asks React Native
//                              for the language's direction and shows the notice if needed.
//   chooseLanguage(lang)       the picker: stores the choice, switches the texts drawn from
//                              now on, asks for the direction, shows the notice.
//
// The choice belongs to the phone, not to an account or a server. In an English-only build
// none of this reads or writes anything except one look at `DIRECTION_KEY`.
import { useSyncExternalStore } from 'react';
import { SOURCE_LANGUAGE, dirOf, setLanguage, type UiLanguage } from '@firstline/shared/i18n';
import { orgProfileStore } from '../services/OrgProfileService';
import { storage } from '../utils/mmkv';
import { buildIsMarked } from './buildMark';
import { CARRIED_LANGUAGES, bundledCatalog } from './catalogs';
import { deviceLanguageTags } from './device';
import { decideDirection } from './direction';
import { applyDirection, nativeIsRtl, readAskedDirection, showReopenNotice } from './directionEffect';
import { LANGUAGE_KEY, languageAtStart, offeredOnPhone, serverLanguagesOf, storedChoice, type StartLanguage } from './language';

export interface LanguageState {
  /** The language in use. */
  lang: UiLanguage;
  /** Why it is in use: the person's choice, the device's language, or the fallback. */
  from: StartLanguage['from'];
}

const ENGLISH_ONLY: readonly UiLanguage[] = [SOURCE_LANGUAGE];

let state: LanguageState | null = null;
let settled = false;
const listeners = new Set<() => void>();

/** What the server the phone points at offers, from its cached profile; null when it says nothing. */
function serverLanguages(): UiLanguage[] | null {
  try {
    return serverLanguagesOf(orgProfileStore.getSnapshot().profile);
  } catch {
    return null;
  }
}

function readStored(): unknown {
  try {
    return storage.getString(LANGUAGE_KEY);
  } catch {
    return undefined;
  }
}

/** The languages offered here and now. English only unless the build and the server both offer more. */
export function offeredLanguagesNow(): readonly UiLanguage[] {
  if (!buildIsMarked()) return ENGLISH_ONLY;
  return offeredOnPhone({ marked: true, carried: CARRIED_LANGUAGES, server: serverLanguages() });
}

/**
 * Decides the language and makes it the facade's. Runs once; later calls return the same
 * answer. Nothing is awaited and nothing is fetched, so it is done before the first screen.
 */
export function startLanguage(): LanguageState {
  if (state) return state;
  if (!buildIsMarked()) {
    state = { lang: SOURCE_LANGUAGE, from: 'default' };
    return state;
  }
  const stored = readStored();
  const offered = offeredLanguagesNow();
  const chosen = storedChoice(stored);
  // The device is asked only when its answer can matter: more than English is offered and
  // the person has no usable choice of their own.
  const askDevice = offered.length > 1 && !(chosen && offered.includes(chosen));
  const start = languageAtStart({ stored, deviceTags: askDevice ? deviceLanguageTags() : [], offered });
  if (start.lang !== SOURCE_LANGUAGE) setLanguage(start.lang, bundledCatalog(start.lang));
  state = { lang: start.lang, from: start.from };
  return state;
}

/** Asks React Native for the direction of the language in use. Once per run. */
export function settleDirectionAtStart(): void {
  if (settled) return;
  settled = true;
  const { lang } = startLanguage();
  applyDirection(
    decideDirection({
      managed: buildIsMarked(),
      wanted: dirOf(lang),
      nativeRtl: nativeIsRtl(),
      asked: readAskedDirection(),
      when: 'start',
    }),
  );
}

/**
 * The person picked a language. Returns false when it is not offered here. Texts drawn
 * from now on use it; screens already open keep theirs until they draw again, and the
 * direction changes at the next start, so the notice asks to close and reopen the app.
 */
export function chooseLanguage(lang: UiLanguage): boolean {
  if (!offeredLanguagesNow().includes(lang)) return false;
  const before = startLanguage();
  const sameChoice = storedChoice(readStored()) === lang;
  if (before.lang === lang && sameChoice) return true;
  storage.set(LANGUAGE_KEY, lang);
  if (before.lang === lang) {
    // The device's language, now also the person's choice: nothing on screen changes.
    state = { lang, from: 'choice' };
    listeners.forEach((listener) => listener());
    return true;
  }
  setLanguage(lang, bundledCatalog(lang));
  state = { lang, from: 'choice' };
  listeners.forEach((listener) => listener());
  const noticed = applyDirection(
    decideDirection({
      managed: true,
      wanted: dirOf(lang),
      nativeRtl: nativeIsRtl(),
      asked: readAskedDirection(),
      when: 'pick',
    }),
  );
  if (!noticed) showReopenNotice();
  return true;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The language in use; draws again when the person picks another. */
export function useLanguageState(): LanguageState {
  return useSyncExternalStore(subscribe, startLanguage);
}

/** The offered languages; draws again when the server's profile changes. */
export function useOfferedLanguages(): readonly UiLanguage[] {
  // The profile is only the signal: the list itself is worked out from it.
  useSyncExternalStore(orgProfileStore.subscribe, orgProfileStore.getSnapshot);
  return offeredLanguagesNow();
}
