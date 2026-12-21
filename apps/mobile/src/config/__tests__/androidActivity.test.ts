// apps/mobile/src/config/__tests__/androidActivity.test.ts
// Guards two native settings of the Android app that no other test can see, and that the app
// closes or loses an open form without. Both were looked at on an emulator (API 37).
//
// 1. Android re-creates the activity after "Don't keep activities", after it ended the app's
//    process in the background, and after a configuration change the activity does not handle
//    itself. It then tries to restore react-native-screens' fragments, whose constructor throws
//    ("Screen fragments should never be restored"): the app closes. MainActivity must hand the
//    library's fragment factory to the fragment manager before super.onCreate.
// 2. A change of font size or display size must not re-create the activity at all, or the form
//    that is open (a dose being typed) is gone: the manifest lists both as handled by the app.
import fs from 'fs';
import path from 'path';

const ANDROID_MAIN = path.join(__dirname, '..', '..', '..', 'android', 'app', 'src', 'main');

describe('the Android activity survives being re-created', () => {
  const activity = fs.readFileSync(path.join(ANDROID_MAIN, 'java', 'com', 'fajremr', 'MainActivity.kt'), 'utf8');
  const manifest = fs.readFileSync(path.join(ANDROID_MAIN, 'AndroidManifest.xml'), 'utf8');

  test("react-native-screens' fragment factory is set before super.onCreate", () => {
    const factory = activity.indexOf('supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()');
    const create = activity.indexOf('super.onCreate(savedInstanceState)');
    expect(factory).toBeGreaterThan(-1);
    expect(create).toBeGreaterThan(factory);
  });

  test('font size and display size changes are handled without re-creating the activity', () => {
    const handled = /android:configChanges="([^"]+)"/.exec(manifest)?.[1].split('|') ?? [];
    expect(handled).toEqual(expect.arrayContaining(['fontScale', 'density']));
    // What React Native's own template lists; losing one brings a re-creation back.
    expect(handled).toEqual(
      expect.arrayContaining(['keyboard', 'keyboardHidden', 'orientation', 'screenLayout', 'screenSize', 'smallestScreenSize', 'uiMode']),
    );
  });
});
