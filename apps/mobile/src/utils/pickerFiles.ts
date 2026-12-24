// apps/mobile/src/utils/pickerFiles.ts
//
// The photo picker (react-native-image-picker) hands the app a copy of the photo in the app's
// own folders: on Android `rn_image_picker_lib_temp_<uuid>.<ext>` in the cache folder, on iOS
// `<UUID>.<ext>` in the temporary folder. Such a copy is a patient photo like any other. The
// app deletes it once the upload or the queued copy is made, and sweeps
// all of them when the local data is removed (services/localLeftovers.ts). Pure, so tested;
// only names and paths that match these rules are ever deleted.

export type PickerPlatform = 'android' | 'ios';

const ANDROID_PREFIX = 'rn_image_picker_lib_temp_';
const IOS_NAME = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}\.(jpe?g|png|gif|heic|heif|webp|tiff?)$/i;

/** Whether a file name is one the picker gives its copies on this platform. */
export function isPickerFileName(platform: PickerPlatform, name: string): boolean {
  if (platform === 'android') return name.startsWith(ANDROID_PREFIX) && !name.includes('/');
  return IOS_NAME.test(name);
}

/** A file URI or path as a plain path: no `file://`, no percent escapes, no `/private`. */
export function plainPath(uriOrPath: string): string {
  let path = uriOrPath.startsWith('file://') ? uriOrPath.slice('file://'.length) : uriOrPath;
  try {
    path = decodeURI(path);
  } catch {
    // Not escaped the way decodeURI expects: compare as given.
  }
  // iOS names the same folder with and without /private (NSTemporaryDirectory vs. the picker).
  if (path.startsWith('/private/')) path = path.slice('/private'.length);
  return path.replace(/\/+$/, '');
}

/**
 * Whether `uri` is a copy the picker made: its name matches and it sits directly in the
 * folder the picker writes to (`pickerDir`: the cache folder on Android, the temporary folder
 * on iOS). Anything else (a gallery address, a queued copy, a bundled sample) is not.
 */
export function isPickerFile(platform: PickerPlatform, uri: string, pickerDir: string): boolean {
  if (!uri || !pickerDir) return false;
  if (/^[a-z]+:/i.test(uri) && !uri.startsWith('file://')) return false;
  const path = plainPath(uri);
  const dir = plainPath(pickerDir);
  const slash = path.lastIndexOf('/');
  if (slash < 0 || path.slice(0, slash) !== dir) return false;
  return isPickerFileName(platform, path.slice(slash + 1));
}
