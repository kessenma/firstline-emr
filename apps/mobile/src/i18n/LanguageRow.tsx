// apps/mobile/src/i18n/LanguageRow.tsx
//
// The language choice in Settings: one card per offered language, each named in its own
// language. Shown only when more than one language is offered here.
//
// Picking one stores it on this phone and switches the texts drawn from then on. The
// direction, and screens that are already open, follow when the app is closed and opened
// again; the notice says so (see `index.ts` → chooseLanguage).
import React from 'react';
import { FSI, LANGUAGE_NAMES, PDI, isUiLanguage, type UiLanguage } from '@firstline/shared/i18n';
import { RadioCardField } from '../components/form/RadioCardField';
import { reviewStatusFile } from './catalogs';
import { chooseLanguage, useLanguageState, useOfferedLanguages } from './index';
import { draftLanguages } from './language';

// A language's name and its draft note are written in that language and never translated.
// Both notes are machine drafts until a native speaker has read them (the same two as on
// the web: apps/web/components/i18n/LanguagePicker.tsx).
const DRAFT_NOTES: Partial<Record<UiLanguage, string>> = {
  de: 'Entwurf, noch nicht geprüft',
  ar: 'مسودة، لم تُراجع بعد',
};

/** Each text keeps the direction of its own first letter, whatever the screen around it. */
function ownDirection(text: string): string {
  return FSI + text + PDI;
}

export function LanguageRow(): React.ReactElement | null {
  const { lang } = useLanguageState();
  const offered = useOfferedLanguages();
  if (offered.length < 2) return null;
  const drafts = draftLanguages(reviewStatusFile(), offered);

  return (
    <RadioCardField
      label="Language"
      value={lang}
      onChange={(value) => {
        if (isUiLanguage(value)) chooseLanguage(value);
      }}
      direction="vertical"
      size="small"
      options={offered.map((code) => {
        const note = drafts.includes(code) ? DRAFT_NOTES[code] : undefined;
        return {
          label: ownDirection(LANGUAGE_NAMES[code]),
          value: code,
          description: note ? ownDirection(note) : undefined,
        };
      })}
    />
  );
}
