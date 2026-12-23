// apps/mobile/src/utils/personPreferences.ts
//
// Preferences kept on the phone for each person, not for the phone: on a shared phone the
// next person who signs in gets their own chart view and Wi-Fi-only choice, not the last
// person's. Values live in MMKV under `<name>:<user id>`.
//
// Before this, each was stored once per phone under `<name>`. That value belonged to whoever
// was signed in then; the first read with a user id after the update (the person still
// signed in) takes it over and removes the per-phone copy.
//
// Pure apart from the store handed in, so it is tested with an in-memory one.

export interface PreferenceStore {
  getString(key: string): string | undefined;
  getBoolean(key: string): boolean | undefined;
  set(key: string, value: string | boolean): void;
  remove(key: string): unknown;
}

/** The MMKV key of one person's value. */
export function personKey(name: string, userId: string): string {
  return `${name}:${userId}`;
}

function read<T>(
  store: PreferenceStore,
  name: string,
  userId: string | null | undefined,
  get: (key: string) => T | undefined,
): T | undefined {
  if (!userId) return undefined;
  const key = personKey(name, userId);
  const own = get(key);
  if (own !== undefined) return own;
  const perPhone = get(name);
  if (perPhone === undefined) return undefined;
  store.set(key, perPhone as unknown as string | boolean);
  store.remove(name);
  return perPhone;
}

/** This person's text value (taking over the old per-phone value once), or undefined. */
export function readPersonString(
  store: PreferenceStore,
  name: string,
  userId: string | null | undefined,
): string | undefined {
  return read(store, name, userId, k => store.getString(k));
}

/** This person's on/off value (taking over the old per-phone value once), or undefined. */
export function readPersonBoolean(
  store: PreferenceStore,
  name: string,
  userId: string | null | undefined,
): boolean | undefined {
  return read(store, name, userId, k => store.getBoolean(k));
}

/** Store a value for this person; nothing without a signed-in person. */
export function writePersonValue(
  store: PreferenceStore,
  name: string,
  userId: string | null | undefined,
  value: string | boolean,
): void {
  if (!userId) return;
  store.set(personKey(name, userId), value);
}

/** Forget this person's value. */
export function removePersonValue(
  store: PreferenceStore,
  name: string,
  userId: string | null | undefined,
): void {
  if (!userId) return;
  store.remove(personKey(name, userId));
}
