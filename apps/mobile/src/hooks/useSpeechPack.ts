// apps/mobile/src/hooks/useSpeechPack.ts
// The dictation speech pack (TinyASR) as screens see it: on the phone or not, downloading,
// and the actions. Download logic is SpeechModelService; this hook adds the Wi-Fi rule shared
// with the other AI models, the app-wide download indicator and the queued download from
// first setup (board Q9: the pack is offered there with the translation models).

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { Alert } from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import { TINYASR_PACKS, type SpeechPack } from '@firstline/shared/media';
import { SpeechModelService, type SpeechPackState } from '../services/SpeechModelService';
import { useTranslationModelWifiOnly } from './useTranslationModelWifiOnly';
import { useDownloadProgress } from '../contexts/DownloadProgressContext';
import {
  getPendingVoiceModelDownloads,
  setPendingVoiceModelDownloads,
} from '../utils/dataOnboarding';
import { dictationPack, formatMegabytes, packDownloadBytes } from '../utils/speech/speechPackFiles';

export interface UseSpeechPackReturn {
  pack: SpeechPack | null;
  state: SpeechPackState;
  isReady: boolean;
  isBusy: boolean;
  /** Size of the download still needed (pack, plus the VAD the first time). */
  downloadBytes: number;
  canDownloadOnCurrentNetwork: boolean;
  download: () => void;
  cancel: () => void;
  remove: () => void;
}

const NO_PACK_STATE: SpeechPackState = { status: 'missing', progress: 0, error: null, vadReady: false };

export function useSpeechPack(): UseSpeechPackReturn {
  const pack = dictationPack();
  const netInfo = useNetInfo();
  const { wifiOnly } = useTranslationModelWifiOnly();
  const downloadProgress = useDownloadProgress();
  const canDownloadOnCurrentNetwork = !wifiOnly || netInfo.type === 'wifi';

  const state = useSyncExternalStore(
    (listener) => SpeechModelService.subscribe(listener),
    () => (pack ? SpeechModelService.getState(pack.id) : NO_PACK_STATE),
  );

  useEffect(() => {
    if (pack) void SpeechModelService.refresh(pack);
  }, [pack]);

  const start = useCallback(() => {
    if (!pack) return;
    void SpeechModelService.download(pack);
  }, [pack]);

  // A download queued in first setup starts once the network allows it.
  useEffect(() => {
    if (!pack || !canDownloadOnCurrentNetwork) return;
    const pending = getPendingVoiceModelDownloads();
    if (!pending.includes('stt')) return;
    setPendingVoiceModelDownloads(pending.filter((m) => m !== 'stt'));
    start();
  }, [pack, canDownloadOnCurrentNetwork, start]);

  // The app-wide download indicator.
  const busy = state.status === 'downloading' || state.status === 'preparing';
  useEffect(() => {
    if (!pack) return;
    if (busy) {
      downloadProgress.register({
        id: 'voice-speech-pack',
        label: `${pack.label} speech pack`,
        progress: state.progress,
        type: 'voice',
      });
    } else if (state.status === 'ready') {
      downloadProgress.complete('voice-speech-pack');
    } else {
      downloadProgress.remove('voice-speech-pack');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, state.status, state.progress, pack]);

  const download = useCallback(() => {
    if (!pack) return;
    if (!canDownloadOnCurrentNetwork) {
      Alert.alert(
        'WiFi Required',
        'AI model downloads are set to WiFi only. Switch to WiFi or allow cellular downloads in settings.',
      );
      return;
    }
    start();
  }, [pack, canDownloadOnCurrentNetwork, start]);

  const cancel = useCallback(() => {
    if (pack) SpeechModelService.cancel(pack);
  }, [pack]);

  const remove = useCallback(() => {
    if (!pack) return;
    Alert.alert('Delete speech pack', `Delete the ${pack.label} speech pack? Dictation needs it on this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const others = TINYASR_PACKS.filter((p) => p.id !== pack.id);
          const othersReady = (await Promise.all(others.map((p) => SpeechModelService.isReady(p)))).some(Boolean);
          await SpeechModelService.remove(pack, othersReady);
        },
      },
    ]);
  }, [pack]);

  return {
    pack,
    state,
    isReady: state.status === 'ready',
    isBusy: busy,
    downloadBytes: pack ? packDownloadBytes(pack, state.vadReady) : 0,
    canDownloadOnCurrentNetwork,
    download,
    cancel,
    remove,
  };
}

/** "32 MB" for the dictation pack, for lists that show sizes before anything is checked. */
export function dictationPackSizeLabel(vadReady: boolean): string {
  const pack = dictationPack();
  return pack ? formatMegabytes(packDownloadBytes(pack, vadReady)) : '';
}
