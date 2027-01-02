// React hook for managing voice dictation model downloads (TTS voice prompts only).
// STT uses native platform APIs or the TinyASR speech pack (useSpeechPack); there is no
// on-phone language model any more (see docs/features/voice-tinyasr-plan.md, "Removed:
// on-phone Llama").

import { useState, useCallback, useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { useTextToSpeech } from 'react-native-executorch';
import { BareResourceFetcher } from 'react-native-executorch-bare-resource-fetcher';
import { useTranslationModelWifiOnly } from './useTranslationModelWifiOnly';
import { useDownloadProgress } from '../contexts/DownloadProgressContext';
import { storage } from '../utils/mmkv';
import {
  getPendingVoiceModelDownloads,
  setPendingVoiceModelDownloads,
} from '../utils/dataOnboarding';
import {
  TTS_MODEL,
  TTS_VOICE,
  MMKV_KEYS,
} from '../components/patient-chart/notes/voice-dictation/constants';

export function isVoiceTTSModelDownloaded(): boolean {
  return storage.getString(MMKV_KEYS.TTS_STATUS) === 'ready';
}

export interface VoiceDictationModelStatus {
  isReady: boolean;
  isDownloading: boolean;
  downloadProgress: number; // 0-1
  error: string | null;
}

interface UseVoiceDictationModelsReturn {
  sttModel: VoiceDictationModelStatus;
  ttsModel: VoiceDictationModelStatus;
  isSTTReady: boolean;
  isTTSReady: boolean;
  wifiOnly: boolean;
  setWifiOnly: (wifiOnly: boolean) => Promise<void>;
  canDownloadOnCurrentNetwork: boolean;
  downloadSTT: () => void;
  downloadTTS: () => void;
  deleteSTT: () => void;
  deleteTTS: () => void;
  totalStorageUsed: number;
}

export function useVoiceDictationModels(): UseVoiceDictationModelsReturn {
  const netInfo = useNetInfo();
  const { wifiOnly, setWifiOnly } = useTranslationModelWifiOnly();
  const downloadProgress = useDownloadProgress();
  const isOnWifi = netInfo.type === 'wifi';
  const canDownloadOnCurrentNetwork = !wifiOnly || isOnWifi;

  // Track whether user has triggered the download.
  const [ttsLoadRequested, setTtsLoadRequested] = useState(
    () => isVoiceTTSModelDownloaded(),
  );

  const [ttsIsNewDownload, setTtsIsNewDownload] = useState(false);

  // Consume pending voice model downloads from onboarding
  useEffect(() => {
    if (!canDownloadOnCurrentNetwork) return;
    const pending = getPendingVoiceModelDownloads();
    if (pending.length === 0) return;

    // Skip 'stt' — no longer needs a download
    if (pending.includes('tts') && !ttsLoadRequested) { setTtsLoadRequested(true); setTtsIsNewDownload(true); }

    // Take only the voice prompts off the queue: the speech pack and the note model have their
    // own consumers (useSpeechPack, useNoteModel), which may not have run yet.
    setPendingVoiceModelDownloads(pending.filter((m) => m !== 'tts'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canDownloadOnCurrentNetwork]);

  // ExecuTorch hook — preventLoad controls download/load
  const ttsHook = useTextToSpeech({
    model: TTS_MODEL,
    voice: TTS_VOICE,
    preventLoad: !ttsLoadRequested,
  });

  // Persist the MMKV flag when the model becomes ready
  const prevTtsReady = useRef(ttsHook.isReady);

  useEffect(() => {
    if (ttsHook.isReady && !prevTtsReady.current) {
      storage.set(MMKV_KEYS.TTS_STATUS, 'ready');
    }
    prevTtsReady.current = ttsHook.isReady;
  }, [ttsHook.isReady]);

  // Clear the MMKV flag on errors
  useEffect(() => {
    if (ttsHook.error && ttsLoadRequested) {
      storage.remove(MMKV_KEYS.TTS_STATUS);
      setTtsLoadRequested(false);
    }
  }, [ttsHook.error, ttsLoadRequested]);

  // Push TTS download progress to centralized download tracker
  useEffect(() => {
    if (!ttsIsNewDownload) return;
    const isDownloading = ttsLoadRequested && !ttsHook.isReady && !ttsHook.error;
    if (isDownloading) {
      downloadProgress.register({ id: 'voice-tts', label: 'Voice Prompts', progress: ttsHook.downloadProgress, type: 'voice' });
    } else if (ttsHook.isReady) {
      downloadProgress.complete('voice-tts');
      setTtsIsNewDownload(false);
    } else if (ttsHook.error) {
      downloadProgress.remove('voice-tts');
      setTtsIsNewDownload(false);
    }
  }, [ttsHook.downloadProgress, ttsHook.isReady, ttsHook.error, ttsLoadRequested, ttsIsNewDownload]);

  // STT: native APIs — always ready, no model to manage
  const sttModel: VoiceDictationModelStatus = {
    isReady: true,
    isDownloading: false,
    downloadProgress: 1,
    error: null,
  };

  const ttsModel: VoiceDictationModelStatus = {
    isReady: ttsHook.isReady || isVoiceTTSModelDownloaded(),
    isDownloading: ttsIsNewDownload && ttsLoadRequested && !ttsHook.isReady && !ttsHook.error,
    downloadProgress: ttsHook.downloadProgress,
    error: ttsHook.error?.message ?? null,
  };

  // STT download/delete are no-ops now
  const downloadSTT = useCallback(() => {}, []);
  const deleteSTT = useCallback(() => {}, []);

  const downloadTTS = useCallback(() => {
    if (!canDownloadOnCurrentNetwork) {
      Alert.alert(
        'WiFi Required',
        'AI model downloads are set to WiFi only. Switch to WiFi or allow cellular downloads in settings.',
      );
      return;
    }
    setTtsIsNewDownload(true);
    setTtsLoadRequested(true);
  }, [canDownloadOnCurrentNetwork]);

  const deleteTTS = useCallback(() => {
    Alert.alert(
      'Delete Model',
      'Are you sure you want to delete the Voice Prompts model?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await BareResourceFetcher.deleteResources(
                TTS_MODEL.durationPredictorSource,
                TTS_MODEL.synthesizerSource,
                TTS_VOICE.voiceSource,
                TTS_VOICE.extra!.taggerSource,
                TTS_VOICE.extra!.lexiconSource,
              );
            } catch (err) {
              console.warn('[VoiceDictation] Error deleting TTS resources:', err);
            }
            storage.remove(MMKV_KEYS.TTS_STATUS);
            setTtsLoadRequested(false);
          },
        },
      ],
    );
  }, []);

  // Rough storage estimate (STT is 0 — no model)
  const ttsSize = ttsHook.isReady ? 50 * 1024 * 1024 : 0;

  return {
    sttModel,
    ttsModel,
    isSTTReady: true, // Native STT is always ready
    isTTSReady: ttsHook.isReady,
    wifiOnly,
    setWifiOnly,
    canDownloadOnCurrentNetwork,
    downloadSTT,
    downloadTTS,
    deleteSTT,
    deleteTTS,
    totalStorageUsed: ttsSize,
  };
}
