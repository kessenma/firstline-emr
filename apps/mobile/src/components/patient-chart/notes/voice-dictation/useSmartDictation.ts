// apps/mobile/src/components/patient-chart/notes/voice-dictation/useSmartDictation.ts
// The Smart tab's steps (board voice-tinyasr Q13): record one dictation -> check the transcript
// -> the on-phone note model sorts it into procedure name, diagnosis, notes and plan -> the
// clinician checks the draft fields -> only their tap hands them to the note. The transcript is
// always kept: every failure lands on "use it as notes". Proofreading stays off.
//
// The model: Gemma 4 E2B through services/onDeviceLlm (engine: memory check, crash marker, one
// model at a time). Warmed up when the tab opens, unless the app closed while it loaded last time
// (Q20: then it loads only on the tap). Unloaded when the tab closes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSpeechToTextEngine } from './useSpeechToTextEngine';
import type { DictationResult } from './useVoiceDictation';
import { LoadRefused, NoteModelService, onDeviceLlmEngine } from '../../../../services/onDeviceLlm';
import { OnDeviceLlm } from '../../../../native/NativeOnDeviceLlm';
import {
  MAX_ANSWER_TOKENS,
  extractionPrompt,
  extractionSchemaJson,
  parseExtraction,
  transcriptFits,
} from '../../../../utils/onDeviceLlm/noteExtraction';
import { SMART_TEXT } from '../../../../utils/onDeviceLlm/noteModelText';
import { errorForLog } from '../../../../utils/logSafe';

export type SmartStep = 'idle' | 'recording' | 'reviewing' | 'loading' | 'sorting' | 'draft' | 'failed';

export interface UseSmartDictation {
  step: SmartStep;
  transcript: string;
  setTranscript: (text: string) => void;
  draft: DictationResult;
  setDraftField: (field: keyof DictationResult, value: string) => void;
  /** Why the last sort failed (shown above the transcript). */
  failure: string | null;
  error: string | null;
  isSTTReady: boolean;
  partial: string;
  duration: number;
  sortedMs: number | null;
  /** Debug builds: a test transcript file is on the phone. */
  debugTranscriptAvailable: boolean;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<void>;
  loadDebugTranscript: () => Promise<void>;
  sort: () => Promise<void>;
  reset: () => void;
}

export function useSmartDictation(options: { autoLoad: boolean }): UseSmartDictation {
  const stt = useSpeechToTextEngine();
  const [step, setStep] = useState<SmartStep>('idle');
  const [transcript, setTranscript] = useState('');
  const [draft, setDraft] = useState<DictationResult>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [sortedMs, setSortedMs] = useState<number | null>(null);
  const [debugTranscriptAvailable, setDebugAvailable] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    void OnDeviceLlm.debugTranscript().then((t) => mounted.current && setDebugAvailable(!!t));
    return () => {
      mounted.current = false;
      if (timer.current) clearInterval(timer.current);
      void onDeviceLlmEngine.unload();
    };
  }, []);

  // Warm the model up while the clinician dictates (not after a stop: Q20).
  useEffect(() => {
    if (!options.autoLoad) return;
    void onDeviceLlmEngine.load(NoteModelService.model, NoteModelService.path()).catch((err) => {
      console.warn('[SmartDictation] warm-up load did not run:', errorForLog(err));
    });
  }, [options.autoLoad]);

  const startRecording = useCallback(async () => {
    setError(null);
    setDuration(0);
    await stt.startListening();
    setStep('recording');
    timer.current = setInterval(() => setDuration((d) => d + 1), 1000);
  }, [stt]);

  const stopRecording = useCallback(async () => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    const text = await stt.stopListening();
    if (!text || !text.trim()) {
      setError(SMART_TEXT.noSpeech);
      setStep('idle');
      return;
    }
    setTranscript(text.trim());
    setStep('reviewing');
  }, [stt]);

  const loadDebugTranscript = useCallback(async () => {
    const text = await OnDeviceLlm.debugTranscript();
    if (!text) return;
    setTranscript(text);
    setStep('reviewing');
  }, []);

  const sort = useCallback(async () => {
    const text = transcript.trim();
    setFailure(null);
    if (!transcriptFits(text)) {
      setFailure(SMART_TEXT.tooLong);
      setStep('failed');
      return;
    }
    const model = NoteModelService.model;
    try {
      if (onDeviceLlmEngine.loadedModelId() !== model.id) {
        setStep('loading');
        await onDeviceLlmEngine.load(model, NoteModelService.path());
      }
      if (!mounted.current) return;
      setStep('sorting');
      const started = Date.now();
      const result = await onDeviceLlmEngine.run(model, '', extractionPrompt(text), extractionSchemaJson(), MAX_ANSWER_TOKENS);
      if (!mounted.current) return;
      const fields = parseExtraction(result.text);
      if (!fields) {
        setFailure(SMART_TEXT.failed);
        setStep('failed');
        return;
      }
      setSortedMs(Date.now() - started);
      setDraft(fields);
      setStep('draft');
    } catch (err) {
      console.warn('[SmartDictation] sorting failed:', errorForLog(err));
      if (!mounted.current) return;
      setFailure(err instanceof LoadRefused ? SMART_TEXT.lowMemory : SMART_TEXT.failed);
      setStep('failed');
    }
  }, [transcript]);

  const setDraftField = useCallback((field: keyof DictationResult, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
  }, []);

  const reset = useCallback(() => {
    setStep('idle');
    setTranscript('');
    setDraft({});
    setFailure(null);
    setError(null);
    setSortedMs(null);
  }, []);

  return {
    step,
    transcript,
    setTranscript,
    draft,
    setDraftField,
    failure,
    error: error ?? stt.error,
    isSTTReady: stt.isReady,
    partial: stt.partialResult,
    duration,
    sortedMs,
    debugTranscriptAvailable,
    startRecording,
    stopRecording,
    loadDebugTranscript,
    sort,
    reset,
  };
}
