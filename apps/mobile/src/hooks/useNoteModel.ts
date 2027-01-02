// apps/mobile/src/hooks/useNoteModel.ts
// The note model ("Note sorting", Gemma 4 E2B on LiteRT-LM) for screens: what this phone is
// offered (utils/onDeviceLlm/noteModelAdvice.ts), the download's state, and the by-hand choices
// (Try anyway, Turn on anyway). Used by Model downloads, first setup and the dictation sheet.

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { NoteModelService, onDeviceLlmEngine } from '../services/onDeviceLlm';
import { OnDeviceLlm } from '../native/NativeOnDeviceLlm';
import { adviseModel, type ModelAdvice } from '../utils/onDeviceLlm/noteModelAdvice';
import { useTranslationModelWifiOnly } from './useTranslationModelWifiOnly';
import { getPendingVoiceModelDownloads, setPendingVoiceModelDownloads } from '../utils/dataOnboarding';

export interface UseNoteModel {
  /** Null until the phone's memory is read, or when LiteRT-LM can't run on this phone. */
  advice: ModelAdvice | null;
  state: ReturnType<typeof NoteModelService.getState>;
  canDownloadOnCurrentNetwork: boolean;
  download: () => void;
  cancel: () => void;
  remove: () => Promise<void>;
  confirmMemory: () => void;
  confirmAfterStops: () => void;
}

/** The advice right now, outside React (first setup's queue, the Smart tab check). */
export function currentNoteModelAdvice(): ModelAdvice | null {
  const state = NoteModelService.getState();
  if (!state.facts || !OnDeviceLlm.isSupported()) return null;
  return adviseModel(NoteModelService.model, state.facts, {
    downloaded: state.status === 'ready',
    optIn: NoteModelService.optIn(),
    interruption: NoteModelService.interruption(),
  });
}

export function useNoteModel(): UseNoteModel {
  useSyncExternalStore(
    (l) => NoteModelService.subscribe(l),
    () => NoteModelService.getVersion(),
  );
  const netInfo = useNetInfo();
  const { wifiOnly } = useTranslationModelWifiOnly();
  const canDownloadOnCurrentNetwork = !wifiOnly || netInfo.type === 'wifi';

  useEffect(() => {
    void NoteModelService.refresh();
  }, []);

  // A download chosen in first setup, not started yet (e.g. it was waiting for Wi-Fi).
  useEffect(() => {
    if (!canDownloadOnCurrentNetwork) return;
    const pending = getPendingVoiceModelDownloads();
    if (!pending.includes('note-model')) return;
    setPendingVoiceModelDownloads(pending.filter((m) => m !== 'note-model'));
    void NoteModelService.download();
  }, [canDownloadOnCurrentNetwork]);

  const download = useCallback(() => {
    if (!canDownloadOnCurrentNetwork) {
      Alert.alert(
        'WiFi Required',
        'AI model downloads are set to WiFi only. Switch to WiFi or allow cellular downloads in settings.',
      );
      return;
    }
    void NoteModelService.download();
  }, [canDownloadOnCurrentNetwork]);

  const cancel = useCallback(() => NoteModelService.cancel(), []);
  const remove = useCallback(() => NoteModelService.remove(() => onDeviceLlmEngine.unload()), []);
  const confirmMemory = useCallback(() => NoteModelService.setOptIn({ memory: true }), []);
  const confirmAfterStops = useCallback(() => NoteModelService.setOptIn({ afterStops: true }), []);

  return {
    advice: currentNoteModelAdvice(),
    state: NoteModelService.getState(),
    canDownloadOnCurrentNetwork,
    download,
    cancel,
    remove,
    confirmMemory,
    confirmAfterStops,
  };
}
