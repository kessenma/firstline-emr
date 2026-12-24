// apps/mobile/src/utils/__tests__/pickerFiles.test.ts
import { isPickerFile, isPickerFileName, plainPath } from '../pickerFiles';

const ANDROID_CACHE = '/data/user/0/com.fajremr/cache';
const IOS_TMP = '/private/var/mobile/Containers/Data/Application/AAAA/tmp/';
const UUID = ['00000000', '0000', '4000', '8000', '000000000001'].join('-');

describe('isPickerFileName', () => {
  test('Android: the picker prefix only', () => {
    expect(isPickerFileName('android', 'rn_image_picker_lib_temp_1234.jpg')).toBe(true);
    expect(isPickerFileName('android', 'http-cache')).toBe(false);
    expect(isPickerFileName('android', 'photo.jpg')).toBe(false);
  });

  test('iOS: a UUID with an image extension only', () => {
    expect(isPickerFileName('ios', `${UUID}.jpg`)).toBe(true);
    expect(isPickerFileName('ios', `${UUID}.HEIC`)).toBe(true);
    expect(isPickerFileName('ios', `${UUID}.mov`)).toBe(false);
    expect(isPickerFileName('ios', 'IMG_0001.jpg')).toBe(false);
    expect(isPickerFileName('ios', `${UUID}`)).toBe(false);
  });
});

describe('plainPath', () => {
  test('drops file://, escapes, /private and a trailing slash', () => {
    expect(plainPath('file:///var/x/My%20Photo.jpg')).toBe('/var/x/My Photo.jpg');
    expect(plainPath('/private/var/x/tmp/')).toBe('/var/x/tmp');
    expect(plainPath('/a/%E0%A4%A')).toBe('/a/%E0%A4%A');
  });
});

describe('isPickerFile', () => {
  test('Android: a picker copy directly in the cache folder', () => {
    expect(isPickerFile('android', `file://${ANDROID_CACHE}/rn_image_picker_lib_temp_ab.jpg`, ANDROID_CACHE)).toBe(true);
  });

  test('iOS: a picker copy in the temporary folder, with or without /private', () => {
    const tmp = '/var/mobile/Containers/Data/Application/AAAA/tmp';
    expect(isPickerFile('ios', `file://${tmp}/${UUID}.jpg`, IOS_TMP)).toBe(true);
  });

  test('everything else is left alone', () => {
    // A queued copy, a sub-folder, another folder, a gallery address, a bundled sample.
    expect(isPickerFile('android', `file:///data/user/0/com.fajremr/files/queued-photos/q.jpg`, ANDROID_CACHE)).toBe(false);
    expect(isPickerFile('android', `${ANDROID_CACHE}/sub/rn_image_picker_lib_temp_ab.jpg`, ANDROID_CACHE)).toBe(false);
    expect(isPickerFile('android', `/sdcard/DCIM/rn_image_picker_lib_temp_ab.jpg`, ANDROID_CACHE)).toBe(false);
    expect(isPickerFile('android', 'content://media/picker/0/1', ANDROID_CACHE)).toBe(false);
    expect(isPickerFile('ios', 'ph://ABC/L0/001', IOS_TMP)).toBe(false);
    expect(isPickerFile('ios', 'asset:/demo/sample.jpg', IOS_TMP)).toBe(false);
    expect(isPickerFile('android', '', ANDROID_CACHE)).toBe(false);
    expect(isPickerFile('android', `${ANDROID_CACHE}/rn_image_picker_lib_temp_ab.jpg`, '')).toBe(false);
  });
});
