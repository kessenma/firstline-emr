// Organization Profile on the phone (admin parity M6c): the answer read field by field, the
// details form and what Save sends, the route's field errors, and the web's wording.
import {
  DETAIL_FIELDS,
  detailsBody,
  detailsCaption,
  detailsChanged,
  detailsFromProfile,
  fieldErrorsOf,
  formatCount,
  monthChoiceText,
  monthPartsFor,
  readOrgProfileAnswer,
  republishBannerText,
  republishedText,
} from '../orgProfileAdmin';

const ANSWER = {
  profile: {
    name: 'Hope Clinic',
    displayName: 'Hope Clinic',
    shortName: 'Hope Clinic',
    legalName: null,
    address: '1 Road\nTown',
    contactEmail: 'team@hope.example',
    contactPhone: null,
    website: 'https://hope.example',
    showPoweredBy: false,
    phoneCodeList: 'extended',
    missionFileAccess: 'members',
    twoFactorResetPolicy: 'off',
    updatedAt: '2026-12-03T14:05:00.000Z',
    updatedByName: 'Ada L',
    // Fields the section doesn't show are dropped.
    primaryColor: '#123456',
  },
  documentsWithOldDetails: 2,
};

describe('readOrgProfileAnswer', () => {
  it('reads every field the section shows', () => {
    const { profile, documentsWithOldDetails } = readOrgProfileAnswer(ANSWER);
    expect(documentsWithOldDetails).toBe(2);
    expect(profile).toEqual({
      name: 'Hope Clinic',
      displayName: 'Hope Clinic',
      shortName: 'Hope Clinic',
      legalName: null,
      address: '1 Road\nTown',
      contactEmail: 'team@hope.example',
      contactPhone: null,
      website: 'https://hope.example',
      showPoweredBy: false,
      phoneCodeList: 'extended',
      missionFileAccess: 'members',
      twoFactorResetPolicy: 'off',
      updatedAt: '2026-12-03T14:05:00.000Z',
      updatedByName: 'Ada L',
    });
  });

  it('reads a missing or odd field as its default', () => {
    const { profile, documentsWithOldDetails } = readOrgProfileAnswer({
      profile: { phoneCodeList: 'huge', missionFileAccess: 'everyone', twoFactorResetPolicy: 1 },
      documentsWithOldDetails: -3,
    });
    expect(documentsWithOldDetails).toBe(0);
    expect(profile.displayName).toBe('Firstline');
    expect(profile.showPoweredBy).toBe(true);
    expect(profile.phoneCodeList).toBe('common');
    expect(profile.missionFileAccess).toBe('open_missions');
    expect(profile.twoFactorResetPolicy).toBe('any_admin');
    expect(readOrgProfileAnswer(null).profile.name).toBeNull();
  });
});

describe('the details form', () => {
  const p = readOrgProfileAnswer(ANSWER).profile;

  it('has the web fields in its order', () => {
    expect(DETAIL_FIELDS.map(f => f.key)).toEqual([
      'name',
      'shortName',
      'legalName',
      'address',
      'contactEmail',
      'contactPhone',
      'website',
    ]);
  });

  it('fills unset fields empty and leaves out a short name equal to the name', () => {
    expect(detailsFromProfile(p)).toEqual({
      name: 'Hope Clinic',
      shortName: '',
      legalName: '',
      address: '1 Road\nTown',
      contactEmail: 'team@hope.example',
      contactPhone: '',
      website: 'https://hope.example',
    });
    expect(detailsFromProfile({ ...p, shortName: 'Hope' }).shortName).toBe('Hope');
  });

  it('sends every field, an empty one as null, as the web does', () => {
    const form = { ...detailsFromProfile(p), name: 'Hope Clinic North', legalName: '   ' };
    expect(detailsBody(form)).toEqual({
      name: 'Hope Clinic North',
      shortName: null,
      legalName: null,
      address: '1 Road\nTown',
      contactEmail: 'team@hope.example',
      contactPhone: null,
      website: 'https://hope.example',
    });
  });

  it('knows when the form differs from what is stored', () => {
    expect(detailsChanged(detailsFromProfile(p), p)).toBe(false);
    expect(detailsChanged({ ...detailsFromProfile(p), website: 'hope.example' }, p)).toBe(true);
    expect(detailsChanged(detailsFromProfile(p), null)).toBe(false);
  });

  it('reads the field errors of a refused save', () => {
    expect(
      fieldErrorsOf({
        message: 'Check the highlighted fields.',
        errors: { contactEmail: 'Enter an email address like team@clinic.org.', website: '', x: 3 },
      }),
    ).toEqual({ contactEmail: 'Enter an email address like team@clinic.org.' });
    expect(fieldErrorsOf({ message: 'nope' })).toEqual({});
    expect(fieldErrorsOf(null)).toEqual({});
  });
});

describe('wording', () => {
  it('says when the details were saved and by whom', () => {
    const p = readOrgProfileAnswer(ANSWER).profile;
    expect(detailsCaption(p)).toMatch(/^Leave the name empty to show “Firstline”\. Last saved 3 Dec 2026, \d\d:\d\d by Ada L\.$/);
    expect(detailsCaption({ ...p, updatedAt: null })).toBe('Leave the name empty to show “Firstline”.');
  });

  it('words the publish-again banner as the web', () => {
    expect(republishBannerText(0)).toBeNull();
    expect(republishBannerText(1)).toBe(
      '1 published legal document uses details you have since changed. They keep the old details until you publish them again.',
    );
    expect(republishBannerText(3)).toMatch(/^3 published legal documents use details/);
    expect(republishedText(1)).toBe('Published again: 1 document now use the new details.');
    expect(republishedText(2)).toBe('Published again: 2 documents now use the new details.');
  });

  it('writes counts with commas, without the device locale', () => {
    expect(formatCount(5969)).toBe('5,969');
    expect(formatCount(71000)).toBe('71,000');
    expect(formatCount(12)).toBe('12');
  });
});

describe('month names', () => {
  it('shows Arabic and Farsi pickers only for the intake form', () => {
    expect(monthPartsFor('patient_intake')).toEqual(['show', 'arabic', 'farsi']);
    expect(monthPartsFor('new_patient')).toEqual(['show']);
  });

  it('words each choice as the web select does', () => {
    expect(monthChoiceText('show', 'names', ['names', 'numbers'])).toMatch(/^Number and name \(/);
    expect(monthChoiceText('show', 'numbers', ['names', 'numbers'])).toMatch(/\(1, 2…\)$/);
    const arabic = monthChoiceText('arabic', 'ar', ['ar', 'ar-levant', 'ar-dz', 'ar-ma']);
    // The sample months sit in a bidi isolate, joined with the Arabic comma.
    expect(arabic).toContain('\u2068');
    expect(arabic).toContain('، ');
    expect(arabic.endsWith('…\u2069)')).toBe(true);
  });
});
