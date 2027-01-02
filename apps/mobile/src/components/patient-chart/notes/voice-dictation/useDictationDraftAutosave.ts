// Crash-safe dictation: keeps what is being dictated in ONE draft procedure note while it runs.
//
// The draft is created as soon as any field (or the sentence being spoken) has text, then updated
// every few seconds while the text changes, at once when the speaker moves to another field, and
// at once when the app goes to the background. These writes make no edit record
// (skipEditRecord); the final Save draft / Publish makes one. Dictating into an existing draft
// updates that draft instead of creating one. The rules are pure in dictationDraft.ts.
//
// Used by NotesView; the dictation views report their text through onDictationChange
// (useDictationReport.ts).

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { useNoteMutations } from '../../../../hooks/useNotes';
import type { Note, NoteContent } from '../../../../types/notes';
import type { DictationResult } from './useVoiceDictation';
import {
  dictationFromContent,
  dictationKey,
  draftContentWith,
  hasDictatedText,
  newDictatedContent,
  nextAutosaveStep,
} from './dictationDraft';

/** How often a draft is updated while the text keeps changing. */
export const DICTATION_AUTOSAVE_MS = 3000;

export interface DictationAuthor {
  id: string;
  name: string;
  email: string;
}

/** One dictation, from opening the sheet to saving, discarding or closing it. */
export interface DictationDraftSession {
  /** The draft the dictation continues, or null for a new note. */
  readonly base: Note | null;
  active: boolean;
  draftId: string | null;
  /** True when this session created the draft (Discard may delete only such a draft). */
  createdHere: boolean;
  encounterId: string | null;
  createdAt: string | null;
  /** The text the draft held when the session began. */
  readonly baseKey: string;
  lastWrittenKey: string | null;
  latest: DictationResult | null;
  lastField: string | undefined;
}

export interface UseDictationDraftAutosaveOptions {
  patientId: string;
  author: DictationAuthor | null;
  /** The visit for a new dictated note (NotesView.visitForDictatedNote). */
  visitForNewNote: () => Promise<string | null>;
  intervalMs?: number;
}

export interface DictationDraftAutosave {
  /** Start a session: for a new note (null) or to continue an existing draft. */
  begin: (base: Note | null) => void;
  /** The views' current text (live sentence included) and the field being dictated. */
  report: (fields: DictationResult, currentField?: string) => void;
  /** Write the latest text now (app to the background). */
  flush: () => Promise<void>;
  /** True when this session has text that is not in a saved note yet, or created a draft. */
  hasUnsavedDictation: () => boolean;
  /** The latest text of the active session. */
  latestText: () => DictationResult | undefined;
  /** End the active session now (later reports are ignored) and write its latest text. */
  stop: () => DictationDraftSession | null;
  /** The final save: one update with an edit record (or a create when no draft exists). */
  finish: (
    session: DictationDraftSession | null,
    fields: DictationResult,
    opts: { publish: boolean },
  ) => Promise<string | null>;
  /** Write the latest text without an edit record and return the draft as a Note (note form). */
  handOff: (session: DictationDraftSession | null, fields: DictationResult) => Promise<Note | null>;
  /** Undo the session: delete a draft it created, or put back an existing draft's text. */
  discard: (session: DictationDraftSession | null) => Promise<void>;
}

function newSession(base: Note | null): DictationDraftSession {
  const baseKey = dictationKey(dictationFromContent(base?.content));
  return {
    base,
    active: true,
    draftId: base?.id ?? null,
    createdHere: false,
    encounterId: base?.encounterId ?? null,
    createdAt: null,
    baseKey,
    lastWrittenKey: base ? baseKey : null,
    latest: null,
    lastField: undefined,
  };
}

export function useDictationDraftAutosave(
  options: UseDictationDraftAutosaveOptions,
): DictationDraftAutosave {
  const { createNote, updateNote, deleteNote } = useNoteMutations();
  const intervalMs = options.intervalMs ?? DICTATION_AUTOSAVE_MS;

  // Latest options in a ref: the returned functions stay stable and the writes use fresh values.
  const optsRef = useRef(options);
  optsRef.current = options;
  const mutRef = useRef({ createNote, updateNote, deleteNote });
  mutRef.current = { createNote, updateNote, deleteNote };

  const sessionRef = useRef<DictationDraftSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Writes run one after another, so the create finishes before any update of that draft.
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  // One queued autosave is enough: it reads the latest text when it runs.
  const queuedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const enqueue = useCallback((job: () => Promise<void>): Promise<void> => {
    const run = chainRef.current.then(job).catch(err => {
      console.warn('[DictationAutosave] write failed:', err);
    });
    chainRef.current = run;
    return run;
  }, []);

  const contentFor = useCallback(
    (s: DictationDraftSession, fields: DictationResult): NoteContent => {
      const authorName = optsRef.current.author?.name ?? '';
      const existing = s.base?.content ?? newDictatedContent(authorName, {});
      return draftContentWith(existing as Record<string, unknown>, fields) as unknown as NoteContent;
    },
    [],
  );

  /** Write the session's latest text without an edit record (create the draft if needed). */
  const writeLatest = useCallback(
    async (s: DictationDraftSession) => {
      const { author, patientId, visitForNewNote } = optsRef.current;
      const fields = s.latest;
      if (!fields || !author || !patientId) return;
      const step = nextAutosaveStep({ draftId: s.draftId, fields, lastWrittenKey: s.lastWrittenKey });
      if (step === 'none') return;
      const key = dictationKey(fields);
      if (step === 'create') {
        const encounterId = await visitForNewNote();
        const id = await mutRef.current.createNote({
          patientId,
          noteType: 'procedure',
          content: newDictatedContent(author.name, fields) as unknown as NoteContent,
          authorId: author.id,
          authorName: author.name,
          email: author.email,
          draft: true,
          encounterId,
        });
        s.draftId = id;
        s.createdHere = true;
        s.encounterId = encounterId;
        s.createdAt = new Date().toISOString();
        s.lastWrittenKey = key;
        return;
      }
      await mutRef.current.updateNote(s.draftId!, {
        content: contentFor(s, fields),
        editorId: author.id,
        editorName: author.name,
        skipEditRecord: true,
      });
      s.lastWrittenKey = key;
    },
    [contentFor],
  );

  const queueAutosave = useCallback(
    (s: DictationDraftSession) => {
      if (queuedRef.current) return chainRef.current;
      queuedRef.current = true;
      return enqueue(async () => {
        queuedRef.current = false;
        await writeLatest(s);
      });
    },
    [enqueue, writeLatest],
  );

  const begin = useCallback(
    (base: Note | null) => {
      clearTimer();
      if (sessionRef.current) sessionRef.current.active = false;
      sessionRef.current = newSession(base);
    },
    [clearTimer],
  );

  const report = useCallback(
    (fields: DictationResult, currentField?: string) => {
      const s = sessionRef.current;
      if (!s || !s.active) return;
      s.latest = fields;
      const moved =
        currentField !== undefined && s.lastField !== undefined && currentField !== s.lastField;
      if (currentField !== undefined) s.lastField = currentField;

      if ((!s.draftId && hasDictatedText(fields)) || moved) {
        // The first text creates the draft at once; a move to another field saves at once.
        clearTimer();
        void queueAutosave(s);
        return;
      }
      if (!s.draftId || timerRef.current) return;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (s.active) void queueAutosave(s);
      }, intervalMs);
    },
    [clearTimer, queueAutosave, intervalMs],
  );

  const flush = useCallback(async () => {
    const s = sessionRef.current;
    if (!s || !s.active) return chainRef.current;
    clearTimer();
    return queueAutosave(s);
  }, [clearTimer, queueAutosave]);

  const hasUnsavedDictation = useCallback(() => {
    const s = sessionRef.current;
    if (!s || !s.active) return false;
    if (s.createdHere) return true;
    return !!s.latest && dictationKey(s.latest) !== s.baseKey;
  }, []);

  const latestText = useCallback(() => {
    const s = sessionRef.current;
    return s && s.active && s.latest ? s.latest : undefined;
  }, []);

  const stop = useCallback((): DictationDraftSession | null => {
    const s = sessionRef.current;
    if (!s || !s.active) return null;
    clearTimer();
    s.active = false;
    sessionRef.current = null;
    void enqueue(() => writeLatest(s));
    return s;
  }, [clearTimer, enqueue, writeLatest]);

  const finish = useCallback(
    async (
      session: DictationDraftSession | null,
      fields: DictationResult,
      { publish }: { publish: boolean },
    ): Promise<string | null> => {
      const s = session ?? newSession(null);
      s.active = false;
      s.latest = fields;
      await chainRef.current;
      const { author, patientId, visitForNewNote } = optsRef.current;
      if (!author || !patientId) throw new Error('No signed-in author or patient');
      if (s.draftId) {
        await mutRef.current.updateNote(s.draftId, {
          content: contentFor(s, fields),
          draft: !publish,
          editorId: author.id,
          editorName: author.name,
          skipEditRecord: false,
        });
        s.lastWrittenKey = dictationKey(fields);
        return s.draftId;
      }
      const id = await mutRef.current.createNote({
        patientId,
        noteType: 'procedure',
        content: newDictatedContent(author.name, fields) as unknown as NoteContent,
        authorId: author.id,
        authorName: author.name,
        email: author.email,
        draft: !publish,
        encounterId: await visitForNewNote(),
      });
      s.draftId = id;
      s.createdHere = true;
      return id;
    },
    [contentFor],
  );

  const handOff = useCallback(
    async (session: DictationDraftSession | null, fields: DictationResult): Promise<Note | null> => {
      const s = session ?? newSession(null);
      s.active = false;
      s.latest = fields;
      // enqueue() logs a failed write and goes on: the form still opens on the draft if it exists.
      await enqueue(() => writeLatest(s));
      if (!s.draftId) return null;
      const content = contentFor(s, fields);
      if (s.base) return { ...s.base, content };
      const { author, patientId } = optsRef.current;
      const now = new Date().toISOString();
      return {
        id: s.draftId,
        patientId,
        email: author?.email ?? '',
        noteType: 'procedure',
        date: s.createdAt ?? now,
        authorName: author?.name ?? null,
        authorId: author?.id ?? null,
        attendingPhysicianId: null,
        attendingPhysicianName: null,
        content,
        draft: true,
        encounterId: s.encounterId,
        createdAt: s.createdAt ?? now,
        updatedAt: now,
      };
    },
    [enqueue, writeLatest, contentFor],
  );

  const discard = useCallback(async (session: DictationDraftSession | null) => {
    if (!session) return;
    session.active = false;
    await chainRef.current;
    if (session.draftId && session.createdHere) {
      await mutRef.current.deleteNote(session.draftId);
      return;
    }
    const base = session.base;
    if (base && session.lastWrittenKey !== session.baseKey) {
      const author = optsRef.current.author;
      await mutRef.current.updateNote(base.id, {
        content: base.content ?? undefined,
        editorId: author?.id,
        editorName: author?.name,
        skipEditRecord: true,
      });
    }
  }, []);

  // App to the background: write now, a crash or kill may follow.
  useEffect(() => {
    const sub = AppState.addEventListener('change', next => {
      if (next === 'background' || next === 'inactive') void flush();
    });
    return () => sub.remove();
  }, [flush]);

  // Chart closed while dictating: keep what was said.
  useEffect(
    () => () => {
      clearTimer();
      const s = sessionRef.current;
      if (s && s.active) {
        s.active = false;
        void enqueue(() => writeLatest(s));
      }
    },
    [clearTimer, enqueue, writeLatest],
  );

  return useMemo(
    () => ({ begin, report, flush, hasUnsavedDictation, latestText, stop, finish, handOff, discard }),
    [begin, report, flush, hasUnsavedDictation, latestText, stop, finish, handOff, discard],
  );
}
