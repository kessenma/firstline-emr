// MedGemma on this phone (docs/features/medgemma/on-device-d1.md): which phones show it, the
// free-memory check before every load, and the patient fields a phone reads into the prompt.
import {
  ON_DEVICE_MIN_FREE_BYTES,
  ageInYears,
  checkBeforeLoad,
  fieldsFromPhone,
  gigabytes,
  phoneCanRunMedGemma,
} from '../onDevice';

const GiB = 1024 ** 3;
const pixel9a = 7_752_748 * 1024; // MemTotal of the Pixel 9a, measured
const sixGb = 5.6 * GiB;

describe('which phones show MedGemma on this phone (OD2, OD3)', () => {
  test('8 GB phones yes (the Pixel 9a reports 7.39 GiB), 6 GB phones no', () => {
    expect(phoneCanRunMedGemma({ totalBytes: pixel9a })).toBe(true);
    expect(phoneCanRunMedGemma({ totalBytes: 7.5 * GiB })).toBe(true);
    expect(phoneCanRunMedGemma({ totalBytes: 12 * GiB })).toBe(true);
    expect(phoneCanRunMedGemma({ totalBytes: sixGb })).toBe(false);
    expect(phoneCanRunMedGemma(null)).toBe(false);
    expect(phoneCanRunMedGemma({ totalBytes: Number.NaN })).toBe(false);
  });
});

describe('the free-memory check before every load', () => {
  test('Android: enough free memory loads; too little or low-memory refuses', () => {
    expect(checkBeforeLoad({ totalBytes: pixel9a, availableBytes: 4.3e9 }, 'android')).toEqual({ ok: true, unknown: false });
    expect(checkBeforeLoad({ totalBytes: pixel9a, availableBytes: 2.5 * GiB }, 'android')).toEqual({
      ok: false,
      why: 'low_memory',
      neededBytes: ON_DEVICE_MIN_FREE_BYTES.android,
      availableBytes: 2.5 * GiB,
    });
    expect(checkBeforeLoad({ totalBytes: pixel9a, availableBytes: 4.3e9, lowMemory: true }, 'android').ok).toBe(false);
  });

  test('iOS: what iOS still allows the app must be at least the iOS need', () => {
    expect(checkBeforeLoad({ totalBytes: 7.5 * GiB, availableBytes: 5 * GiB }, 'ios').ok).toBe(true);
    expect(checkBeforeLoad({ totalBytes: 7.5 * GiB, availableBytes: 2.5 * GiB }, 'ios').ok).toBe(false);
  });

  test('a phone under 8 GB is refused before free memory is looked at', () => {
    const c = checkBeforeLoad({ totalBytes: sixGb, availableBytes: 4 * GiB }, 'android');
    expect(c.ok).toBe(false);
    expect(c.ok === false && c.why).toBe('too_small');
  });

  test('no number (the iOS simulator) loads, marked unknown', () => {
    expect(checkBeforeLoad({ totalBytes: 24 * GiB, availableBytes: null }, 'ios')).toEqual({ ok: true, unknown: true });
  });
});

describe('the patient fields a phone reads (the server\'s fieldsOf)', () => {
  const now = new Date('2026-12-31T12:00:00Z');
  const row = {
    chief_complaint: 'ألم في الصدر',
    diagnosis: ' ',
    diagnosis_cat: null,
    icd10: 'R07.9',
    dob: '1972-06-15T00:00:00.000Z',
    gender: 'Male',
    dashboard_notes: 'Seen by triage',
  };

  test('maps the synced row, age in whole years, blanks as null', () => {
    const f = fieldsFromPhone(row, [], now);
    expect(f).toEqual({
      complaint: 'ألم في الصدر',
      diagnosis: null,
      diagnosisCategory: null,
      icd10: 'R07.9',
      ageYears: 54,
      sex: 'Male',
      chronicDiseases: null,
      currentMedicines: null,
      allergies: null,
      triageNote: 'Seen by triage',
    });
  });

  test('past history, medicines and allergies come from active list rows, one per line', () => {
    const f = fieldsFromPhone(
      row,
      [
        { kind: 'problem', text: 'Diabetes', status: 'active' },
        { kind: 'problem', text: 'Hypertension', status: null },
        { kind: 'problem', text: 'Old entry', status: 'entered_in_error' },
        { kind: 'medication', text: 'Metformin 850', status: 'active' },
        { kind: 'medication', text: 'Stopped', status: 'inactive' },
        { kind: 'allergy', text: 'Penicillin', status: 'active' },
        { kind: 'surgery', text: 'Appendix', status: 'active' },
      ],
      now,
    );
    expect(f.chronicDiseases).toBe('Diabetes\nHypertension');
    expect(f.currentMedicines).toBe('Metformin 850');
    expect(f.allergies).toBe('Penicillin');
  });

  test('ageInYears: before the birthday, future and bad dates', () => {
    expect(ageInYears('1973-01-01T00:00:00Z', now)).toBe(53);
    expect(ageInYears('2030-01-01', now)).toBeNull();
    expect(ageInYears('not a date', now)).toBeNull();
    expect(ageInYears(null, now)).toBeNull();
  });
});

test('gigabytes', () => {
  expect(gigabytes(5_648_984_352)).toBe('5.6 GB');
  expect(gigabytes(null)).toBe('–');
});
