// A mic on each text field of the typed note form (NoteCreationSheet → Procedure / SOAP /
// Brief note forms). One controller per open form, so only one field listens at a time.
//
// Tap a field's mic: the words go into that field after what is already there, live as they
// are recognised (through the form's own onChange, so the form's autosave keeps them). Tap
// again, tap another field's mic, or stop talking (the engine ends the session after a few
// seconds of silence): the final text is written and the mic is off. Typing into the field
// while it listens stops the mic and keeps what was typed.
//
// Uses the same speech engine as the dictation sheet (useSpeechToTextEngine). Text rules:
// utils/fieldDictationText.ts.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useSpeechToTextEngine, type SessionEndReason } from './useSpeechToTextEngine';
import {
  appendDictation,
  editedByHand,
  pickSpokenText,
} from '../../../../utils/fieldDictationText';

/** Writes a field's whole text (the form's onChange for that field). */
export type FieldMicWrite = (text: string) => void;

export interface FieldMicController {
  /** Speech recognition can run on this phone (iOS today). */
  ready: boolean;
  /** The field listening now, or null. */
  activeField: string | null;
  /** Why the last start failed (permission, engine), or null. */
  error: string | null;
  /** Start the mic on a field, or stop it when that field is the one listening. */
  toggle: (field: string, value: string, write: FieldMicWrite) => Promise<void>;
  /** Stop the mic, keeping the words. */
  stop: () => Promise<void>;
  /** The field's text changed (typed by hand stops the mic). */
  fieldChanged: (field: string, value: string) => void;
  /** The field left the screen (template switch): the mic goes off, its words stay. */
  release: (field: string) => void;
}

interface Session {
  field: string;
  /** The field's text when the mic started. */
  base: string;
  write: FieldMicWrite;
  /** Every text the mic wrote this session. */
  written: Set<string>;
  lastPartial: string;
  lastWritten: string;
  stopping: boolean;
}

export function useFieldMic(): FieldMicController {
  const sessionRef = useRef<Session | null>(null);
  const [activeField, setActiveField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = useCallback((spoken: string) => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    setActiveField(null);
    const text = appendDictation(session.base, spoken);
    if (text !== session.lastWritten) session.write(text);
  }, []);

  // Silence, the time limit or an engine error ended the session.
  const handleSessionEnded = useCallback((_reason: SessionEndReason, finalText: string) => {
    const session = sessionRef.current;
    if (!session) return;
    finish(pickSpokenText(finalText, session.lastPartial));
  }, [finish]);

  const stt = useSpeechToTextEngine({ onSessionEnded: handleSessionEnded });
  const sttRef = useRef(stt);
  sttRef.current = stt;

  // Live words into the field.
  useEffect(() => {
    const session = sessionRef.current;
    if (!session || session.stopping || !stt.partialResult) return;
    session.lastPartial = stt.partialResult;
    const text = appendDictation(session.base, stt.partialResult);
    if (text === session.lastWritten) return;
    session.lastWritten = text;
    session.written.add(text);
    session.write(text);
  }, [stt.partialResult]);

  // A start that failed (no permission, engine refused) ends the session and says why.
  useEffect(() => {
    if (!stt.error || stt.isListening) return;
    const session = sessionRef.current;
    if (!session) return;
    finish(session.lastPartial);
    setError(stt.error);
  }, [stt.error, stt.isListening, finish]);

  const stop = useCallback(async () => {
    const session = sessionRef.current;
    if (!session || session.stopping) return;
    session.stopping = true;
    const finalText = await sttRef.current.stopListening();
    // The engine's own end event may have finished it already.
    if (sessionRef.current !== session) return;
    finish(pickSpokenText(finalText, session.lastPartial));
  }, [finish]);

  const drop = useCallback(() => {
    if (!sessionRef.current) return;
    sessionRef.current = null;
    setActiveField(null);
    sttRef.current.cancelListening();
  }, []);

  const toggle = useCallback(async (field: string, value: string, write: FieldMicWrite) => {
    const current = sessionRef.current;
    if (current) {
      if (current.stopping) return;
      await stop();
      if (current.field === field) return;
    }
    setError(null);
    sessionRef.current = {
      field,
      base: value,
      write,
      written: new Set(),
      lastPartial: '',
      lastWritten: value,
      stopping: false,
    };
    setActiveField(field);
    await sttRef.current.startListening();
  }, [stop]);

  const fieldChanged = useCallback((field: string, value: string) => {
    const session = sessionRef.current;
    if (!session || session.field !== field) return;
    if (editedByHand(value, session.written, session.base)) drop();
  }, [drop]);

  const release = useCallback((field: string) => {
    if (sessionRef.current?.field === field) drop();
  }, [drop]);

  // The app going to the background stops the mic (the words stay). Not on 'inactive': iOS
  // reports that while its own permission prompt is up, at the first start.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') void stop();
    });
    return () => sub.remove();
  }, [stop]);

  // The form closing turns the mic off; the words are already in the field.
  useEffect(() => () => {
    if (sessionRef.current) {
      sessionRef.current = null;
      sttRef.current.cancelListening();
    }
  }, []);

  return {
    ready: stt.isReady,
    activeField,
    error,
    toggle,
    stop,
    fieldChanged,
    release,
  };
}
