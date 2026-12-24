// apps/mobile/src/i18n/buildMark.tsx
//
// Does this build look its text up? (docs/features/languages, contract.md → Phone specifics)
//
// The build-time marker runs only when the bundle is made with `UI_LANGUAGES` offering more
// than English. It then wraps English text on screens in a lookup call. Nothing else tells
// the running app how it was built, so this file asks the marker's own work: it holds one
// small piece of screen text and checks whether drawing it asks the translator.
//
// In an English-only build, and in every test, the text is plain and the answer is no.
// `__tests__/buildMark.test.tsx` runs the real marker over this file, so a change of the
// marker's rules that would leave the text below unmarked fails a test.
import React from 'react';
import { Text } from 'react-native';
import { currentI18n, setActiveI18n, type I18n } from '@firstline/shared/i18n';

/** Never shown. The marker wraps the word below when it runs over this file. */
function MarkedText() {
  return <Text>Language</Text>;
}

/** True when calling `draw` asks the translator for a text. The translator in use is put back. */
export function looksTextUp(draw: () => unknown): boolean {
  let asked = false;
  const before = currentI18n();
  const listening: I18n = {
    lang: 'en',
    dir: 'ltr',
    t: (message) => {
      asked = true;
      return typeof message === 'string' ? message : message.message;
    },
    plural: (count, forms) => {
      asked = true;
      return count === 1 ? forms.one : forms.other;
    },
    has: () => false,
    formats: before.formats,
    withFormats: (formats) => before.withFormats(formats),
  };
  setActiveI18n(listening);
  try {
    draw();
  } catch {
    asked = false;
  } finally {
    setActiveI18n(before);
  }
  return asked;
}

let answer: boolean | null = null;

/** True in a build made with the marker on. Asked once, then remembered. */
export function buildIsMarked(): boolean {
  if (answer === null) answer = looksTextUp(MarkedText);
  return answer;
}
