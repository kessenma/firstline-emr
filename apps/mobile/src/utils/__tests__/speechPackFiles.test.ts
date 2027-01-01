import { TINYASR_PACKS, TINYASR_VAD } from '@firstline/shared/media';
import {
  combinedProgress,
  dictationPack,
  formatMegabytes,
  missingPackNote,
  packDownloadBytes,
  speechDownloadErrorText,
  speechFilesToFetch,
  unpackedName,
} from '../speech/speechPackFiles';
import { dictationEngineLine, SPEECH_SECTION } from '../speech/speechSectionText';
import {
  DICTATION_PRIVACY_TIP,
  DICTATION_PRIVACY_TIP_TINYASR,
  dictationPrivacyTip,
} from '../../components/patient-chart/notes/voice-dictation/dictationPrivacy';

const english = TINYASR_PACKS.find((p) => p.id === 'en-es-it-pt')!;

describe('speech pack files', () => {
  it('dictation uses the English pack until Phase 2', () => {
    expect(dictationPack()?.id).toBe('en-es-it-pt');
    expect(dictationPack('ps')).toBeNull();
  });

  it('names the unpacked files without .gz', () => {
    expect(unpackedName(english)).toBe('en-es-it-pt.tzf');
    expect(unpackedName(TINYASR_VAD)).toBe('silero_vad.onnx');
  });

  it('fetches the VAD first, and only what is missing', () => {
    expect(speechFilesToFetch(english, { pack: false, vad: false })).toEqual([TINYASR_VAD, english]);
    expect(speechFilesToFetch(english, { pack: false, vad: true })).toEqual([english]);
    expect(speechFilesToFetch(english, { pack: true, vad: false })).toEqual([TINYASR_VAD]);
    expect(speechFilesToFetch(english, { pack: true, vad: true })).toEqual([]);
  });

  it('counts progress over all files and stays within 0-1', () => {
    expect(combinedProgress(0, 0, 100)).toBe(0);
    expect(combinedProgress(40, 10, 100)).toBe(0.5);
    expect(combinedProgress(100, 50, 100)).toBe(1);
    expect(combinedProgress(0, 10, 0)).toBe(0);
  });

  it('tells the size with the VAD the first time', () => {
    expect(packDownloadBytes(english, false)).toBe(english.bytes + TINYASR_VAD.bytes);
    expect(packDownloadBytes(english, true)).toBe(english.bytes);
    expect(formatMegabytes(english.bytes)).toBe('32 MB');
    expect(formatMegabytes(packDownloadBytes(english, false))).toBe('34 MB');
  });

  it('says a damaged download was deleted, never that it was loaded', () => {
    expect(speechDownloadErrorText('CHECKSUM_MISMATCH')).toMatch(/deleted/);
    expect(speechDownloadErrorText('NO_SPACE')).toMatch(/space/);
    expect(speechDownloadErrorText(undefined, 'x')).toBe('x');
    expect(speechDownloadErrorText('SOMETHING')).toMatch(/couldn't be downloaded/);
  });

  it('the missing-pack note names the pack, its size, Model downloads and Wi-Fi (board Q9)', () => {
    const note = missingPackNote(english, false);
    expect(note).toContain('English and Spanish');
    expect(note).toContain('34 MB');
    expect(note).toContain('Model downloads');
    expect(note).toContain('Wi-Fi');
    expect(SPEECH_SECTION.openDownloads).toBe('Open Model downloads');
  });
});

describe('what the phone says about the engine', () => {
  it('one line per engine', () => {
    expect(dictationEngineLine('tinyasr')).toMatch(/TinyASR/);
    expect(dictationEngineLine('apple')).toMatch(/Apple's speech service/);
    expect(dictationEngineLine(null)).toMatch(/not available/);
  });

  it('the beta switch keeps its agreed wording (plan D6)', () => {
    expect(SPEECH_SECTION.betaSwitch).toBe('Use TinyASR for dictation (beta)');
  });

  it('says dictation is English only, one line for both engines (board Q11)', () => {
    expect(SPEECH_SECTION.englishOnly).toBe('Dictation is English only for now.');
  });

  it('the TinyASR tip never mentions Apple; the Apple tip is unchanged', () => {
    expect(dictationPrivacyTip('tinyasr')).toBe(DICTATION_PRIVACY_TIP_TINYASR);
    expect(DICTATION_PRIVACY_TIP_TINYASR).not.toMatch(/Apple/);
    expect(dictationPrivacyTip('apple')).toBe(DICTATION_PRIVACY_TIP);
    expect(dictationPrivacyTip(null)).toBe(DICTATION_PRIVACY_TIP);
  });
});
