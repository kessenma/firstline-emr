// Hands-free dictation state machine for the Hands-Free tab.
// Voice-guided flow: IDLE → PROMPTING → LISTENING → [next field | REVIEW]
// Uses TTS prompts + native streaming STT for fully hands-free operation.
// Real-time partial results — no separate "transcribing" phase.

import { useState, useCallback, useRef, useEffect } from 'react';
import { useSpeechToTextEngine, type SessionEndReason } from './useSpeechToTextEngine';
import { useDictationTTS } from '../../../../hooks/useDictationTTS';
import type { DictationResult } from './useVoiceDictation';
import type { DictationField } from './useFieldDictation';
import { useVoiceCommandWords } from '../../../../hooks/useVoiceCommandWords';
import {
  DEFAULT_COMMAND_WORDS,
  findCommandAtEnd,
  type VoiceCommand,
} from '../../../../utils/voiceCommandWords';
import { handsFreePlan, nextHandsFreeIndex } from './dictationDraft';

export type HandsFreeState =
  | 'idle'
  | 'prompting'
  | 'listening'
  | 'review';

const FIELD_ORDER: DictationField[] = ['procedureName', 'diagnosis', 'notes', 'plan'];

const FIELD_PROMPTS: Record<DictationField, string> = {
  procedureName: 'Describe the procedure name.',
  diagnosis: 'Now describe the diagnosis.',
  notes: 'Describe the procedure details and any findings.',
  plan: 'Finally, describe the post-operative plan.',
};

const FIELD_LABELS: Record<DictationField, string> = {
  procedureName: 'Procedure Name',
  diagnosis: 'Diagnosis',
  notes: 'Notes',
  plan: 'Plan',
};

const TRANSITION_PROMPT = 'Got it. Moving on.';
const backPrompt = (field: DictationField) => `Back to ${FIELD_LABELS[field]}.`;
const COMPLETION_PROMPT = 'All done. Check your note, then save it.';
// When the chart keeps the dictation as a draft while it runs (useDictationDraftAutosave).
const COMPLETION_PROMPT_DRAFT = 'All done. Your note is saved as a draft. Check it, then publish it.';
const TTS_TO_STT_DELAY_MS = 250;
const DEBUG_PREFIX = '[VoiceDictation:HandsFree]';

// The suggested command words. The words in use are the person's own (Settings > Voice
// commands, hooks/useVoiceCommandWords.ts); these names stay for older imports.
export const TRIGGER_WORDS = DEFAULT_COMMAND_WORDS.next;
export const STOP_TRIGGERS = DEFAULT_COMMAND_WORDS.stop;
export const REDO_TRIGGERS = DEFAULT_COMMAND_WORDS.redo;
export const SAVE_DRAFT_TRIGGERS = DEFAULT_COMMAND_WORDS.save;
/** Hands-Free listens for these: move on, or go back to the field before (and keep its text). */
const HANDS_FREE_COMMANDS: readonly VoiceCommand[] = ['next', 'back'];

export interface UseHandsFreeDictationReturn {
  state: HandsFreeState;
  currentFieldIndex: number;
  currentField: DictationField;
  fieldValues: Record<DictationField, string>;
  setFieldValue: (field: DictationField, value: string) => void;
  completedFields: Set<DictationField>;
  /** Live partial transcript for the current field */
  liveTranscript: string;
  /** Detected trigger words per field (for visual indicator). Null if none detected. */
  detectedTriggerWords: Record<DictationField, string | null>;
  /** Dismiss a trigger word indicator for a field. */
  dismissTriggerWord: (field: DictationField) => void;
  duration: number;
  /** Current mic audio level (0-1) from native STT. For UI visualization. */
  audioLevel: number;
  isSTTReady: boolean;
  isTTSSpeaking: boolean;
  error: string | null;
  start: () => void;
  cancel: () => void;
  getResult: () => DictationResult;
  reset: () => void;
}

export interface UseHandsFreeDictationOptions {
  /** The dictation is kept as a draft note while it runs: the closing prompt says so. */
  keptAsDraft?: boolean;
  /** A draft's text: Start begins at its first empty field, skips filled ones and appends. */
  initialValues?: DictationResult;
}

export function useHandsFreeDictation(
  options: UseHandsFreeDictationOptions = {},
): UseHandsFreeDictationReturn {
  const completionPrompt = options.keptAsDraft ? COMPLETION_PROMPT_DRAFT : COMPLETION_PROMPT;
  const initialValuesRef = useRef(options.initialValues);
  initialValuesRef.current = options.initialValues;
  // Fields a draft already filled: not asked for again (see handsFreePlan).
  const skipFieldsRef = useRef<ReadonlySet<DictationField>>(new Set());
  const [state, setState] = useState<HandsFreeState>('idle');
  const [currentFieldIndex, setCurrentFieldIndex] = useState(0);
  const [fieldValues, setFieldValues] = useState<Record<DictationField, string>>({
    procedureName: '',
    diagnosis: '',
    notes: '',
    plan: '',
  });
  const [completedFields, setCompletedFields] = useState<Set<DictationField>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [detectedTriggerWords, setDetectedTriggerWords] = useState<Record<DictationField, string | null>>({
    procedureName: null, diagnosis: null, notes: null, plan: null,
  });
  const [duration, setDuration] = useState(0);

  const tts = useDictationTTS();
  // The person's command words; a ref, as the session callbacks below are made once.
  const { regexes: commandRegexes } = useVoiceCommandWords();
  const commandRegexesRef = useRef(commandRegexes);
  commandRegexesRef.current = commandRegexes;

  // Refs for async coordination
  const cancelledRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const currentFieldIndexRef = useRef(currentFieldIndex);
  currentFieldIndexRef.current = currentFieldIndex;
  const flowTokenRef = useRef(0);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const triggerDetectedRef = useRef(false);

  // Handle silence / session end from native STT
  const handleSessionEnded = useCallback(async (reason: SessionEndReason, finalText: string) => {
    console.log(`${DEBUG_PREFIX} session ended`, { reason, state: stateRef.current });
    if (stateRef.current !== 'listening' || cancelledRef.current) return;
    if (triggerDetectedRef.current) return; // Already advancing via trigger word

    // Stop duration timer
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }

    const token = flowTokenRef.current;
    const fieldIndex = currentFieldIndexRef.current;
    const field = FIELD_ORDER[fieldIndex];
    if (!field) return;

    // Clean text and check for trigger words
    let cleanText = finalText.trim();
    const heard = findCommandAtEnd(cleanText, commandRegexesRef.current, HANDS_FREE_COMMANDS);
    if (heard) {
      cleanText = heard.before.trim();
      setDetectedTriggerWords(prev => ({ ...prev, [field]: heard.word }));
    }

    // Save field text
    if (cleanText.length > 0) {
      setFieldValues(prev => ({
        ...prev,
        [field]: prev[field] ? `${prev[field]} ${cleanText}` : cleanText,
      }));
    }
    if (heard?.command === 'back') {
      await goBackToField(fieldIndex, token);
      return;
    }
    setCompletedFields(prev => new Set(prev).add(field));

    // Advance to next field or review
    await advanceToNextField(fieldIndex, token);
  }, []);

  const stt = useSpeechToTextEngine({ onSessionEnded: handleSessionEnded });

  // Watch partial results for trigger words in real-time
  useEffect(() => {
    if (stateRef.current !== 'listening' || !stt.partialResult) return;

    const heard = findCommandAtEnd(stt.partialResult, commandRegexesRef.current, HANDS_FREE_COMMANDS);
    if (!heard || triggerDetectedRef.current) return;

    // Trigger word detected in real-time! Advance immediately.
    triggerDetectedRef.current = true;
    console.log(`${DEBUG_PREFIX} trigger word detected in partial result`);

    const field = FIELD_ORDER[currentFieldIndexRef.current];
    if (!field) return;

    const cleanText = heard.before.trim();

    setDetectedTriggerWords(prev => ({ ...prev, [field]: heard.word }));

    // Stop listening and save
    void stt.stopListening().then(async () => {
      if (cancelledRef.current) return;

      // Stop duration timer
      if (durationTimerRef.current) {
        clearInterval(durationTimerRef.current);
        durationTimerRef.current = null;
      }

      if (cleanText.length > 0) {
        setFieldValues(prev => ({
          ...prev,
          [field]: prev[field] ? `${prev[field]} ${cleanText}` : cleanText,
        }));
      }
      if (heard.command === 'back') {
        await goBackToField(currentFieldIndexRef.current, flowTokenRef.current);
        return;
      }
      setCompletedFields(prev => new Set(prev).add(field));

      await advanceToNextField(currentFieldIndexRef.current, flowTokenRef.current);
    });
  }, [stt.partialResult]); // eslint-disable-line react-hooks/exhaustive-deps

  const advanceToNextField = useCallback(async (fieldIndex: number, token: number) => {
    const nextIndex = nextHandsFreeIndex(fieldIndex, skipFieldsRef.current);
    if (nextIndex >= 0) {
      setCurrentFieldIndex(nextIndex);
      currentFieldIndexRef.current = nextIndex;
      setState('prompting');

      // Speak transition + next prompt
      try {
        await tts.speak(TRANSITION_PROMPT);
        if (cancelledRef.current || token !== flowTokenRef.current) return;
        await tts.speak(FIELD_PROMPTS[FIELD_ORDER[nextIndex]]);
        if (cancelledRef.current || token !== flowTokenRef.current) return;
        tts.stop();
        await new Promise(r => setTimeout(r, TTS_TO_STT_DELAY_MS));
      } catch {
        // TTS failed — continue silently
      }

      // Auto-start listening for next field
      if (cancelledRef.current || token !== flowTokenRef.current) return;
      await startListeningForField();
    } else {
      // All fields done → review
      setState('review');
      try {
        await tts.speak(completionPrompt);
      } catch {
        // ignore
      }
    }
  }, [tts, completionPrompt]); // eslint-disable-line react-hooks/exhaustive-deps

  // "back": the field before (the first field stays), its text kept; new speech is added to it.
  const goBackToField = useCallback(async (fieldIndex: number, token: number) => {
    const prevIndex = Math.max(0, fieldIndex - 1);
    setCurrentFieldIndex(prevIndex);
    currentFieldIndexRef.current = prevIndex;
    setState('prompting');
    try {
      await tts.speak(backPrompt(FIELD_ORDER[prevIndex]));
      if (cancelledRef.current || token !== flowTokenRef.current) return;
      tts.stop();
      await new Promise(r => setTimeout(r, TTS_TO_STT_DELAY_MS));
    } catch {
      // TTS failed — continue silently
    }
    if (cancelledRef.current || token !== flowTokenRef.current) return;
    await startListeningForField();
  }, [tts]); // eslint-disable-line react-hooks/exhaustive-deps

  const startListeningForField = useCallback(async () => {
    triggerDetectedRef.current = false;
    setDuration(0);

    try {
      await stt.startListening();
      setState('listening');

      // Start duration counter
      const startTime = Date.now();
      durationTimerRef.current = setInterval(() => {
        setDuration(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to start speech recognition');
      setState('idle');
    }
  }, [stt]);

  const currentField = FIELD_ORDER[currentFieldIndex] ?? 'procedureName';

  const setFieldValue = useCallback((field: DictationField, value: string) => {
    setFieldValues(prev => ({ ...prev, [field]: value }));
  }, []);

  const start = useCallback(async () => {
    if (stateRef.current !== 'idle') {
      console.warn(`${DEBUG_PREFIX} start ignored, state:`, stateRef.current);
      return;
    }

    flowTokenRef.current += 1;
    const token = flowTokenRef.current;
    setError(null);
    cancelledRef.current = false;
    const initial = initialValuesRef.current;
    const plan = handsFreePlan(initial);
    skipFieldsRef.current = plan.skip;
    setCurrentFieldIndex(plan.startIndex);
    currentFieldIndexRef.current = plan.startIndex;
    setFieldValues({
      procedureName: initial?.procedureName ?? '',
      diagnosis: initial?.diagnosis ?? '',
      notes: initial?.notes ?? '',
      plan: initial?.plan ?? '',
    });
    setCompletedFields(new Set(plan.skip));
    setDetectedTriggerWords({ procedureName: null, diagnosis: null, notes: null, plan: null });
    triggerDetectedRef.current = false;

    setState('prompting');

    // Speak first prompt
    try {
      await tts.speak(FIELD_PROMPTS[FIELD_ORDER[plan.startIndex]]);
      if (cancelledRef.current || token !== flowTokenRef.current) return;
      tts.stop();
      await new Promise(r => setTimeout(r, TTS_TO_STT_DELAY_MS));
    } catch {
      // TTS failed — continue silently
    }

    // Start listening
    if (cancelledRef.current || token !== flowTokenRef.current) return;
    await startListeningForField();
    console.log(`${DEBUG_PREFIX} initial listening started`);
  }, [tts, startListeningForField]);

  const dismissTriggerWord = useCallback((field: DictationField) => {
    setDetectedTriggerWords(prev => ({ ...prev, [field]: null }));
  }, []);

  const cancel = useCallback(() => {
    console.log(`${DEBUG_PREFIX} cancel called`);
    flowTokenRef.current += 1;
    cancelledRef.current = true;
    tts.stop();

    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }

    stt.cancelListening();

    setState('idle');
    setCurrentFieldIndex(0);
    setFieldValues({ procedureName: '', diagnosis: '', notes: '', plan: '' });
    setCompletedFields(new Set());
    setDetectedTriggerWords({ procedureName: null, diagnosis: null, notes: null, plan: null });
    setError(null);
    setDuration(0);
  }, [tts, stt]);

  const getResult = useCallback((): DictationResult => {
    const result: DictationResult = {};
    if (fieldValues.procedureName.trim()) result.procedureName = fieldValues.procedureName.trim();
    if (fieldValues.diagnosis.trim()) result.diagnosis = fieldValues.diagnosis.trim();
    if (fieldValues.notes.trim()) result.notes = fieldValues.notes.trim();
    if (fieldValues.plan.trim()) result.plan = fieldValues.plan.trim();
    return result;
  }, [fieldValues]);

  const reset = useCallback(() => {
    console.log(`${DEBUG_PREFIX} reset called`);
    flowTokenRef.current += 1;
    cancelledRef.current = true;
    tts.stop();

    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }

    stt.cancelListening();

    setState('idle');
    setCurrentFieldIndex(0);
    setFieldValues({ procedureName: '', diagnosis: '', notes: '', plan: '' });
    setCompletedFields(new Set());
    setDetectedTriggerWords({ procedureName: null, diagnosis: null, notes: null, plan: null });
    setError(null);
    setDuration(0);
  }, [tts, stt]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (durationTimerRef.current) {
        clearInterval(durationTimerRef.current);
      }
    };
  }, []);

  return {
    state,
    currentFieldIndex,
    currentField,
    fieldValues,
    setFieldValue,
    completedFields,
    liveTranscript: stt.partialResult,
    detectedTriggerWords,
    dismissTriggerWord,
    duration,
    audioLevel: stt.audioLevel,
    isSTTReady: stt.isReady,
    isTTSSpeaking: tts.isSpeaking,
    error: error ?? stt.error,
    start,
    cancel,
    getResult,
    reset,
  };
}

export { FIELD_ORDER, FIELD_LABELS };
