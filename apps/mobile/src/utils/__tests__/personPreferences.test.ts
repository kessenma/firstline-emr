import {
  personKey,
  readPersonBoolean,
  readPersonString,
  removePersonValue,
  writePersonValue,
  type PreferenceStore,
} from '../personPreferences';

function memoryStore(initial: Record<string, string | boolean> = {}) {
  const data = new Map<string, string | boolean>(Object.entries(initial));
  const store: PreferenceStore = {
    getString: k => (typeof data.get(k) === 'string' ? (data.get(k) as string) : undefined),
    getBoolean: k => (typeof data.get(k) === 'boolean' ? (data.get(k) as boolean) : undefined),
    set: (k, v) => {
      data.set(k, v);
    },
    remove: k => data.delete(k),
  };
  return { store, data };
}

const AMIRA = 'user-amira';
const BASSEM = 'user-bassem';

describe('per-person preferences on a shared phone', () => {
  it('keeps each person their own value', () => {
    const { store } = memoryStore();
    writePersonValue(store, 'patient_chart_view_preference', AMIRA, 'dashboard');
    writePersonValue(store, 'patient_chart_view_preference', BASSEM, 'tabs');
    expect(readPersonString(store, 'patient_chart_view_preference', AMIRA)).toBe('dashboard');
    expect(readPersonString(store, 'patient_chart_view_preference', BASSEM)).toBe('tabs');
  });

  it('the next person does not get the last person\'s choice', () => {
    const { store } = memoryStore();
    writePersonValue(store, 'data_sync_wifi_only', AMIRA, 'true');
    expect(readPersonString(store, 'data_sync_wifi_only', BASSEM)).toBeUndefined();
  });

  it('the old per-phone value goes to the person signed in, once, and leaves the phone', () => {
    const { store, data } = memoryStore({ data_sync_wifi_only: 'true', patient_chart_view_dirty: true });
    expect(readPersonString(store, 'data_sync_wifi_only', AMIRA)).toBe('true');
    expect(data.has('data_sync_wifi_only')).toBe(false);
    expect(data.get(personKey('data_sync_wifi_only', AMIRA))).toBe('true');
    // Someone else later: nothing to take over.
    expect(readPersonString(store, 'data_sync_wifi_only', BASSEM)).toBeUndefined();

    expect(readPersonBoolean(store, 'patient_chart_view_dirty', AMIRA)).toBe(true);
    expect(data.has('patient_chart_view_dirty')).toBe(false);
  });

  it('a person\'s own value wins over a leftover per-phone one, which stays for no one else', () => {
    const { store, data } = memoryStore({
      patient_chart_view_preference: 'dashboard',
      [personKey('patient_chart_view_preference', AMIRA)]: 'tabs',
    });
    expect(readPersonString(store, 'patient_chart_view_preference', AMIRA)).toBe('tabs');
    expect(data.get('patient_chart_view_preference')).toBe('dashboard');
  });

  it('nobody signed in: nothing is read, written or taken over', () => {
    const { store, data } = memoryStore({ data_sync_wifi_only: 'true' });
    expect(readPersonString(store, 'data_sync_wifi_only', null)).toBeUndefined();
    writePersonValue(store, 'data_sync_wifi_only', undefined, 'false');
    removePersonValue(store, 'data_sync_wifi_only', null);
    expect([...data.keys()]).toEqual(['data_sync_wifi_only']);
  });

  it('removes only that person\'s value', () => {
    const { store } = memoryStore();
    writePersonValue(store, 'patient_chart_view_dirty', AMIRA, true);
    writePersonValue(store, 'patient_chart_view_dirty', BASSEM, true);
    removePersonValue(store, 'patient_chart_view_dirty', AMIRA);
    expect(readPersonBoolean(store, 'patient_chart_view_dirty', AMIRA)).toBeUndefined();
    expect(readPersonBoolean(store, 'patient_chart_view_dirty', BASSEM)).toBe(true);
  });
});
