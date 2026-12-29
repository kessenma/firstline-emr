// apps/mobile/src/services/speechPackQueue.ts
// Starts the dictation speech pack download chosen in first setup (DataSettingsOnboardingSheet
// queues 'stt'; board Q9) once data sync starts, like the queued translation models
// (AuthContext.runQueuedModelDownloads). Waits for Wi-Fi when AI downloads are Wi-Fi only;
// useSpeechPack also picks the queue up when Model downloads is opened.

import NetInfo, { NetInfoStateType } from '@react-native-community/netinfo';
import { getPendingVoiceModelDownloads, setPendingVoiceModelDownloads } from '../utils/dataOnboarding';
import { dictationPack } from '../utils/speech/speechPackFiles';
import { SpeechModelService } from './SpeechModelService';
import { errorForLog } from '../utils/logSafe';

export async function runQueuedSpeechPackDownload(wifiOnlyOverride?: boolean): Promise<void> {
  try {
    const pending = getPendingVoiceModelDownloads();
    if (!pending.includes('stt')) return;
    const pack = dictationPack();
    if (!pack) return;
    let wifiOnly = wifiOnlyOverride;
    if (wifiOnly === undefined) {
      const { storage } = require('../utils/mmkv');
      const { TRANSLATION_MODEL_WIFI_ONLY_KEY } = require('../hooks/useTranslationModelWifiOnly');
      wifiOnly = storage.getString(TRANSLATION_MODEL_WIFI_ONLY_KEY) !== 'false';
    }
    const network = await NetInfo.fetch();
    if (wifiOnly && network.type !== NetInfoStateType.wifi) return; // stays queued
    setPendingVoiceModelDownloads(pending.filter((m) => m !== 'stt'));
    await SpeechModelService.download(pack);
  } catch (err) {
    console.warn('[speechPackQueue] queued speech pack download failed:', errorForLog(err));
  }
}
