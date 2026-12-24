// apps/mobile/src/config/__tests__/dictationWording.test.ts
// Note dictation on iPhone recognizes speech on the phone when it can and may use Apple's
// speech service otherwise (ios/FajrEMR/NativeSpeechRecognitionModule.swift). The speech
// permission text and the dictation sheet's tip say exactly that, and nothing in the
// dictation screens promises that speech stays on the phone.
import fs from 'fs';
import path from 'path';
import { DICTATION_PRIVACY_TIP } from '../../components/patient-chart/notes/voice-dictation/dictationPrivacy';

const MOBILE = path.join(__dirname, '..', '..', '..');
const DICTATION_DIR = path.join(MOBILE, 'src', 'components', 'patient-chart', 'notes', 'voice-dictation');
const PROMISES = /never sent|entirely on this device|stays on (this|the) (phone|device)|runs on-device|works offline/i;

function speechPermission(plistFile: string): string {
  const plist = fs.readFileSync(path.join(MOBILE, 'ios', 'FajrEMR', plistFile), 'utf8');
  const m = /<key>NSSpeechRecognitionUsageDescription<\/key>\s*<string>([^<]*)<\/string>/.exec(plist);
  if (!m) throw new Error(`no speech permission text in ${plistFile}`);
  return m[1];
}

describe('what the app says about dictated speech', () => {
  test.each(['Info.plist', 'Info.Debug.plist'])(
    'the speech permission text in %s names the fallback to Apple',
    (file) => {
      const text = speechPermission(file);
      expect(text).toMatch(/Apple's speech service when on-device recognition is unavailable/);
      expect(text).not.toMatch(PROMISES);
    },
  );

  test("the dictation sheet's tip names the fallback to Apple", () => {
    expect(DICTATION_PRIVACY_TIP).toMatch(/Apple's speech service/);
    expect(DICTATION_PRIVACY_TIP).not.toMatch(PROMISES);
  });

  test('no dictation screen promises that speech stays on the phone', () => {
    const screens = fs.readdirSync(DICTATION_DIR).filter((f) => f.endsWith('.tsx'));
    expect(screens.length).toBeGreaterThan(0);
    for (const file of screens) {
      const source = fs.readFileSync(path.join(DICTATION_DIR, file), 'utf8');
      expect({ file, promise: PROMISES.exec(source)?.[0] ?? null }).toEqual({ file, promise: null });
    }
  });
});
