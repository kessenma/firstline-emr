// apps/mobile/src/utils/speech/speechSectionText.ts
// The words of Profile -> Voice Dictation's speech recognition part and the dictation sheet's
// missing-pack note (plan "Admin and user experience"; board Q9). Pure.

export const SPEECH_SECTION = {
  title: 'Speech Recognition',
  betaSwitch: 'Use TinyASR for dictation (beta)',
  betaSwitchHint:
    'Recognizes speech offline on this iPhone with a downloaded speech pack, instead of Apple.',
  packName: (label: string) => `${label} speech pack`,
  packReady: 'On this phone',
  checking: 'Checking…',
  wifiNote: 'best downloaded on Wi-Fi',
  downloading: 'Downloading…',
  preparing: 'Checking and unpacking…',
  download: 'Download',
  retry: 'Retry',
  cancel: 'Cancel',
  delete: 'Delete',
  openDownloads: 'Open Model downloads',
  /**
   * Shown where people dictate and in Profile -> Voice Dictation, for Apple and TinyASR alike
   * (board Q11). Change it when dictation in other languages lands.
   */
  englishOnly: 'Dictation is English only for now.',
} as const;

/** One line saying which engine hears dictation on this phone. */
export function dictationEngineLine(engine: 'apple' | 'tinyasr' | null): string {
  switch (engine) {
    case 'tinyasr':
      return 'Dictation is recognized on this phone by TinyASR, offline.';
    case 'apple':
      return "Dictation is recognized by Apple: on this iPhone when it can be, otherwise by Apple's speech service.";
    default:
      return 'Dictation is not available on this phone.';
  }
}
