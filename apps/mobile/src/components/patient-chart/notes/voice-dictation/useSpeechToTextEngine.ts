// Streaming speech-to-text engine for dictation. Which engine runs is decided by `pickEngine`
// (utils/speech/pickEngine.ts) and reached through the one contract in native/speechEngines.ts:
// iOS SFSpeechRecognizer (on-device when supported, else Apple's speech service); TinyASR where
// the plan (docs/features/voice-tinyasr-plan.md) puts it.
//
// Replaces the old batch ExecuTorch Whisper wrapper.
// Key difference: partial results arrive in real-time as the user speaks.

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Platform } from 'react-native';
import {
  appleKnowsLanguage,
  pickEngine,
  speechEngines,
  type SpeechEngine,
  type SpeechEngineId,
} from '../../../../native/speechEngines';
import { ORTHOPEDIC_VOCABULARY } from './medicalVocabulary';
import { getUseTinyAsr, useTinyAsrPreference } from '../../../../services/speechSettings';
import { DICTATION_LANGUAGE } from '../../../../utils/speech/speechPackFiles';
import { SpeechModelService } from '../../../../services/SpeechModelService';

export type SessionEndReason = 'silence' | 'timeout' | 'cancelled' | 'error' | 'stopped';

/**
 * Hotwords for TinyASR: none until Phase 2 brings short lists per note type (plan D5). The
 * orthopedic list Apple gets pushed wrong words into general notes on the simulator check
 * ("cough" -> "cuff", "rotator cuff repair"; spike F8), so TinyASR hears without it.
 */
const TINYASR_HOTWORDS: string[] = [];

export interface UseSpeechToTextEngineReturn {
  /** Whether native STT is available on this device */
  isReady: boolean;
  /** Which engine will hear the dictation, or null when none can */
  engineId: SpeechEngineId | null;
  /** Whether an active recognition session is running */
  isListening: boolean;
  /** Live partial transcript (updates in real-time) */
  partialResult: string;
  /** Audio level 0-1 from native engine (for UI visualization) */
  audioLevel: number;
  /** Error from recognition */
  error: string | null;
  /** Start a streaming recognition session */
  startListening: () => Promise<void>;
  /** Stop listening and return the final accumulated transcript */
  stopListening: () => Promise<string>;
  /** Cancel without returning results */
  cancelListening: () => void;
}

interface UseSTTOptions {
  /** Called when the session ends (silence, timeout, etc.) */
  onSessionEnded?: (reason: SessionEndReason, finalText: string) => void;
}

/** The engine for this phone and language, from what the phone has. */
export function chooseSpeechEngine(userPrefersTinyAsr: boolean = getUseTinyAsr()): SpeechEngine | null {
  const apple = speechEngines.apple;
  const tinyasr = speechEngines.tinyasr;
  const id = pickEngine({
    platform: Platform.OS,
    language: DICTATION_LANGUAGE,
    tinyAsrAvailable: !!tinyasr && tinyasr.isModuleAvailable(),
    appleAvailable: Platform.OS === 'ios' && !!apple && apple.isModuleAvailable(),
    appleHasLanguage: appleKnowsLanguage(DICTATION_LANGUAGE),
    appleOnDevice: false,
    userPrefersTinyAsr,
    orgForbidsAppleServers: false,
  });
  return id ? speechEngines[id] ?? null : null;
}

/** Which engine will hear a dictation now (follows the beta switch). */
export function useDictationEngineId(): SpeechEngineId | null {
  const [userPrefersTinyAsr] = useTinyAsrPreference();
  return useMemo(() => chooseSpeechEngine(userPrefersTinyAsr)?.id ?? null, [userPrefersTinyAsr]);
}

export function useSpeechToTextEngine(options?: UseSTTOptions): UseSpeechToTextEngineReturn {
  const [userPrefersTinyAsr] = useTinyAsrPreference();
  const engine = useMemo(() => chooseSpeechEngine(userPrefersTinyAsr), [userPrefersTinyAsr]);
  const [isReady, setIsReady] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [partialResult, setPartialResult] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Refs for callbacks in event handlers
  const onSessionEndedRef = useRef(options?.onSessionEnded);
  onSessionEndedRef.current = options?.onSessionEnded;
  const latestTextRef = useRef('');

  // Check availability on mount
  useEffect(() => {
    if (!engine) {
      setIsReady(false);
      return;
    }

    let mounted = true;
    const check = () => {
      engine.isAvailable().then((available) => {
        if (mounted) setIsReady(available);
      });
    };
    check();
    // A TinyASR pack downloaded (or deleted) while this screen is open changes readiness.
    const unsubscribe = engine.id === 'tinyasr' ? SpeechModelService.subscribe(check) : undefined;
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [engine]);

  // Subscribe to native events
  useEffect(() => {
    if (!engine) return;

    const partialSub = engine.addListener('onPartialResult', (data) => {
      setPartialResult(data.text);
      latestTextRef.current = data.text;
    });

    const levelSub = engine.addListener('onAudioLevel', (data) => {
      setAudioLevel(data.level);
    });

    const errorSub = engine.addListener('onError', (data) => {
      setError(`${data.code}: ${data.message}`);
    });

    const endedSub = engine.addListener('onSessionEnded', (data) => {
      console.log(`[STTEngine] onSessionEnded: reason=${data.reason}, latest characters=${latestTextRef.current.length}`);
      setIsListening(false);
      setAudioLevel(0);
      onSessionEndedRef.current?.(data.reason as SessionEndReason, latestTextRef.current);
    });

    return () => {
      partialSub.remove();
      levelSub.remove();
      errorSub.remove();
      endedSub.remove();
    };
  }, [engine]);

  const startListening = useCallback(async () => {
    setError(null);
    setPartialResult('');
    setAudioLevel(0);
    latestTextRef.current = '';
    if (!engine) {
      setError('Speech recognition is not available on this phone.');
      return;
    }

    // Request permission if needed
    const permission = await engine.requestPermission();
    if (permission !== 'authorized') {
      setError(
        permission === 'mic_denied'
          ? 'Microphone access denied. Enable it in Settings.'
          : 'Speech recognition not authorized. Enable it in Settings.',
      );
      return;
    }

    try {
      await engine.startListening({
        language: DICTATION_LANGUAGE,
        contextualStrings: engine.id === 'tinyasr' ? TINYASR_HOTWORDS : ORTHOPEDIC_VOCABULARY,
      });
      setIsListening(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to start speech recognition');
    }
  }, [engine]);

  const stopListening = useCallback(async (): Promise<string> => {
    if (!engine) return latestTextRef.current;
    try {
      const finalText = await engine.stopListening();
      setIsListening(false);
      setAudioLevel(0);
      return finalText;
    } catch {
      setIsListening(false);
      setAudioLevel(0);
      return latestTextRef.current;
    }
  }, [engine]);

  const cancelListening = useCallback(() => {
    void engine?.cancelListening();
    setIsListening(false);
    setPartialResult('');
    setAudioLevel(0);
    latestTextRef.current = '';
  }, [engine]);

  return {
    isReady,
    engineId: engine?.id ?? null,
    isListening,
    partialResult,
    audioLevel,
    error,
    startListening,
    stopListening,
    cancelListening,
  };
}
