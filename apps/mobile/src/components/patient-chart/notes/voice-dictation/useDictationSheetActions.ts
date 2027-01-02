// What the chart's dictation sheet does with the text: Save draft, Publish, Open in the note form,
// closing or cancelling mid-dictation. All of them use the ONE draft the autosave keeps
// (useDictationDraftAutosave), so no action creates a second note.
//
// Used by NotesView. Dictating into an existing draft (Continue → Dictate) updates that draft.

import { useCallback, useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import { t } from '@firstline/shared/i18n';
import type { Note } from '../../../../types/notes';
import type { DictationResult } from './useVoiceDictation';
import {
  useDictationDraftAutosave,
  type DictationAuthor,
  type DictationDraftSession,
} from './useDictationDraftAutosave';
import { dictationFromContent, hasDictatedText } from './dictationDraft';

/** What the note form opens with after the dictation: a draft to edit and/or dictated text. */
export interface DictationFormStart {
  note: Note | null;
  fields: DictationResult | null;
}

export interface UseDictationSheetActionsOptions {
  patientId: string;
  author: DictationAuthor | null;
  visitForNewNote: () => Promise<string | null>;
  /** Hide the dictation sheet. */
  closeSheet: () => void;
  /** A note was saved: show it (Drafts or Published tab). */
  showSaved: (noteId: string, published: boolean) => void;
  /** Close the sheet and open the note form once `start` is known. */
  openForm: (start: Promise<DictationFormStart>) => void;
  intervalMs?: number;
}

export function useDictationSheetActions(opts: UseDictationSheetActionsOptions) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const autosave = useDictationDraftAutosave({
    patientId: opts.patientId,
    author: opts.author,
    visitForNewNote: opts.visitForNewNote,
    intervalMs: opts.intervalMs,
  });
  // The draft being continued (null for a new note), for the sheet's initial text.
  const draftRef = useRef<Note | null>(null);

  /** Start a dictation: a new note (null) or more text for an existing draft. */
  const begin = useCallback(
    (draft: Note | null) => {
      draftRef.current = draft;
      autosave.begin(draft);
    },
    [autosave, draftRef],
  );

  const alertNotSaved = useCallback(() => {
    Alert.alert(
      t('Note not saved'),
      t('The dictated note could not be saved. Your text is kept in the note form so you can try again.'),
    );
  }, []);

  const formStart = useCallback(
    async (session: DictationDraftSession | null, fields: DictationResult, base: Note | null) => {
      const note = await autosave.handOff(session, fields);
      if (note) return { note, fields: null };
      return { note: base, fields: hasDictatedText(fields) ? fields : null };
    },
    [autosave],
  );

  const save = useCallback(
    async (fields: DictationResult, publish: boolean) => {
      const session = autosave.stop();
      const base = draftRef.current;
      draftRef.current = null;
      try {
        const id = await autosave.finish(session, fields, { publish });
        optsRef.current.closeSheet();
        if (id) optsRef.current.showSaved(id, publish);
      } catch (err) {
        console.error('[Dictation] save failed:', err);
        alertNotSaved();
        optsRef.current.openForm(formStart(session, fields, base));
      }
    },
    [autosave, draftRef, alertNotSaved, formStart],
  );

  const saveDraft = useCallback((fields: DictationResult) => save(fields, false), [save]);
  const publish = useCallback((fields: DictationResult) => save(fields, true), [save]);

  /** "Open in the note form": the form edits the autosaved draft (closing it saves it). */
  const openInForm = useCallback(
    (fields: DictationResult) => {
      const session = autosave.stop();
      const base = draftRef.current;
      draftRef.current = null;
      optsRef.current.openForm(formStart(session, fields, base));
    },
    [autosave, draftRef, formStart],
  );

  const askKeepOrDiscard = useCallback(
    (session: DictationDraftSession, onDiscarded?: () => void, onKept?: () => void) => {
      Alert.alert(
        t('Keep this dictation?'),
        t('What you dictated so far is in a draft note.'),
        [
          {
            text: t('Discard'),
            style: 'destructive',
            onPress: () => {
              void autosave
                .discard(session)
                .catch(err => console.warn('[Dictation] discard failed:', err))
                .then(() => onDiscarded?.());
            },
          },
          {
            text: t('Keep as draft'),
            onPress: () => {
              onKept?.();
              void autosave
                .finish(session, session.latest ?? {}, { publish: false })
                .then(id => {
                  if (id) optsRef.current.showSaved(id, false);
                })
                .catch(err => console.warn('[Dictation] keep failed:', err));
            },
          },
        ],
        { cancelable: false },
      );
    },
    [autosave],
  );

  /** The sheet was closed (X, swipe, backdrop) without saving. Safe to call more than once. */
  const sheetClosed = useCallback(() => {
    draftRef.current = null;
    if (!autosave.hasUnsavedDictation()) {
      autosave.stop();
      return;
    }
    const session = autosave.stop();
    if (session) askKeepOrDiscard(session);
  }, [autosave, draftRef, askKeepOrDiscard]);

  /** Hands-Free's Cancel mid-dictation: keep (and close) or discard (and start again). */
  const handsFreeCancel = useCallback(
    (fields: DictationResult) => {
      if (!autosave.hasUnsavedDictation() && !hasDictatedText(fields)) return;
      const base = draftRef.current;
      const session = autosave.stop();
      if (!session) return;
      if (hasDictatedText(fields) || !session.latest) session.latest = fields;
      askKeepOrDiscard(
        session,
        () => autosave.begin(base),
        () => {
          draftRef.current = null;
          optsRef.current.closeSheet();
        },
      );
    },
    [autosave, draftRef, askKeepOrDiscard],
  );

  /** The text the sheet opens with (the continued draft's own text). */
  const initialContent = useCallback((): DictationResult | undefined => {
    const draft = draftRef.current;
    return draft ? dictationFromContent(draft.content) : undefined;
  }, [draftRef]);

  return useMemo(
    () => ({
      begin,
      saveDraft,
      publish,
      openInForm,
      sheetClosed,
      handsFreeCancel,
      initialContent,
      report: autosave.report,
      currentText: autosave.latestText,
    }),
    [begin, saveDraft, publish, openInForm, sheetClosed, handsFreeCancel, initialContent, autosave],
  );
}
