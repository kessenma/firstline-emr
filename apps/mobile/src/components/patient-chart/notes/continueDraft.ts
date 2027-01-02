// How a draft is continued from its card (DraftedNoteCard's Continue): by voice or by typing.
// Uses the app's usual Alert with buttons (no action-sheet component exists in the app).

import { Alert } from 'react-native';
import { t } from '@firstline/shared/i18n';

export interface ContinueDraftActions {
  /** Open the note form on the draft (the old Edit). */
  onType: () => void;
  /** Open voice dictation on the draft; absent when dictation is off. */
  onDictate?: () => void;
}

/** Continue a draft: asks Dictate or Type, or goes straight to typing when dictation is off. */
export function continueDraft({ onType, onDictate }: ContinueDraftActions): void {
  if (!onDictate) {
    onType();
    return;
  }
  Alert.alert(t('Continue this draft'), t('Add to it by voice, or type in the note form.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Type'), onPress: onType },
    { text: t('Dictate'), onPress: onDictate },
  ]);
}
