import {
  MIN_APP_SHARE,
  appBytes,
  formatStorage,
  storageAccessibilityLabel,
  storageLines,
  storageShares,
  type PhoneStorage,
} from '../appStorage';

const MB = 1024 * 1024;
const GB = 1024 * MB;

const phone = (over: Partial<PhoneStorage> = {}): PhoneStorage => ({
  databaseBytes: 180 * MB,
  filesBytes: 60 * MB,
  freeBytes: 31 * GB,
  totalBytes: 128 * GB,
  ...over,
});

describe('sign-out storage picture', () => {
  it('formats sizes calmly', () => {
    expect(formatStorage(0)).toBe('0 MB');
    expect(formatStorage(300 * 1024)).toBe('<1 MB');
    expect(formatStorage(240 * MB)).toBe('240 MB');
    expect(formatStorage(1.34 * GB)).toBe('1.3 GB');
    expect(formatStorage(31.4 * GB)).toBe('31 GB');
    expect(formatStorage(Number.NaN)).toBe('0 MB');
  });

  it('says what the app uses and what the phone has left', () => {
    expect(appBytes(phone())).toBe(240 * MB);
    expect(storageLines(phone())).toEqual({
      app: 'This app uses 240 MB',
      phone: '31 GB free of 128 GB',
      detail: 'Patient data 180 MB, files and recordings 60 MB',
    });
    expect(storageAccessibilityLabel(phone())).toContain('This app uses 240 MB');
  });

  it('the bar adds up to the whole phone', () => {
    const s = storageShares(phone());
    expect(s.app + s.other + s.free).toBeCloseTo(1, 6);
    expect(s.free).toBeCloseTo(31 / 128, 6);
  });

  it('a small app share stays visible; an empty app draws nothing', () => {
    expect(storageShares(phone({ databaseBytes: 2 * MB, filesBytes: 0 })).app).toBe(MIN_APP_SHARE);
    expect(storageShares(phone({ databaseBytes: 0, filesBytes: 0 })).app).toBe(0);
  });

  it('odd numbers from the phone never draw past the bar', () => {
    const full = storageShares(phone({ freeBytes: 0, databaseBytes: 200 * GB }));
    expect(full.app).toBe(1);
    expect(full.other).toBe(0);
    const weird = storageShares(phone({ freeBytes: 500 * GB, totalBytes: 0 }));
    expect(weird.app + weird.other + weird.free).toBeCloseTo(1, 6);
  });
});
