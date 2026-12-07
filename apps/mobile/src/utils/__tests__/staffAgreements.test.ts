import {
  buildAgreementBody,
  buildSignupAgreements,
  parsePendingAgreements,
  parsePublishedLegalDocument,
  toAgreementPlatform,
  withoutRecentlyAgreed,
} from '../staffAgreements';

const content = {
  title: 'Terms of Service',
  lastUpdated: '16 December 2026',
  sections: [{ title: 'Use', content: [{ type: 'paragraph', text: 'Be kind.' }] }],
  contactEmail: 'hello@test.clinic',
};

describe('parsePublishedLegalDocument', () => {
  it('reads a published version', () => {
    const doc = parsePublishedLegalDocument(
      { kind: 'staff_terms', versionId: 'v1', version: 3, content, checkboxes: [] },
      'staff_terms',
    );
    expect(doc).toEqual({ versionId: 'v1', version: 3, content });
  });

  it('reads the built-in text as versionId null', () => {
    const doc = parsePublishedLegalDocument(
      { kind: 'staff_privacy', versionId: null, version: null, content },
      'staff_privacy',
    );
    expect(doc?.versionId).toBeNull();
    expect(doc?.version).toBeNull();
  });

  it('rejects the wrong kind or unrenderable content', () => {
    expect(parsePublishedLegalDocument({ kind: 'staff_privacy', content }, 'staff_terms')).toBeNull();
    expect(
      parsePublishedLegalDocument({ kind: 'staff_terms', content: { title: 'x' } }, 'staff_terms'),
    ).toBeNull();
    expect(parsePublishedLegalDocument({ message: 'Unknown document' }, 'staff_terms')).toBeNull();
    expect(parsePublishedLegalDocument(null, 'staff_terms')).toBeNull();
  });

  it('fills missing optional strings', () => {
    const doc = parsePublishedLegalDocument(
      { kind: 'staff_terms', versionId: 'v1', content: { title: 'T', sections: [] } },
      'staff_terms',
    );
    expect(doc?.content.lastUpdated).toBe('');
    expect(doc?.content.contactEmail).toBe('');
  });
});

describe('buildSignupAgreements', () => {
  it('sends the version ids shown, null for bundled text', () => {
    expect(
      buildSignupAgreements(
        [
          { kind: 'staff_terms', versionId: 'v-terms' },
          { kind: 'staff_privacy', versionId: null },
        ],
        'ios',
      ),
    ).toEqual({ staff_terms: 'v-terms', staff_privacy: null, platform: 'ios' });
  });

  it('sends nulls when nothing loaded', () => {
    expect(buildSignupAgreements([], 'android')).toEqual({
      staff_terms: null,
      staff_privacy: null,
      platform: 'android',
    });
  });
});

describe('parsePendingAgreements', () => {
  it('keeps valid staff items, terms first, one per kind', () => {
    expect(
      parsePendingAgreements({
        pending: [
          { kind: 'staff_privacy', versionId: 'p2', version: 2 },
          { kind: 'staff_terms', versionId: 't4', version: 4 },
          { kind: 'staff_terms', versionId: 't5', version: 5 },
          { kind: 'patient_agreement', versionId: 'x', version: 1 },
          { kind: 'staff_terms', versionId: '' },
          null,
        ],
      }),
    ).toEqual([
      { kind: 'staff_terms', versionId: 't4', version: 4 },
      { kind: 'staff_privacy', versionId: 'p2', version: 2 },
    ]);
  });

  it('reads anything unexpected as nothing pending', () => {
    expect(parsePendingAgreements(null)).toEqual([]);
    expect(parsePendingAgreements({ message: 'Unauthorized' })).toEqual([]);
    expect(parsePendingAgreements({ pending: 'x' })).toEqual([]);
  });
});

describe('withoutRecentlyAgreed', () => {
  it('drops versions agreed to on this device', () => {
    const pending = [
      { kind: 'staff_terms' as const, versionId: 't1', version: 1 },
      { kind: 'staff_privacy' as const, versionId: 'p1', version: 1 },
    ];
    expect(withoutRecentlyAgreed(pending, new Set(['t1']))).toEqual([pending[1]]);
    expect(withoutRecentlyAgreed(pending, new Set())).toEqual(pending);
  });
});

describe('buildAgreementBody', () => {
  const pending = [
    { kind: 'staff_terms' as const, versionId: 't4', version: 4 },
    { kind: 'staff_privacy' as const, versionId: 'p2', version: 2 },
  ];

  it('sends the pending version ids with the platform', () => {
    expect(buildAgreementBody(pending, {}, 'ios')).toEqual({
      staff_terms: 't4',
      staff_privacy: 'p2',
      platform: 'ios',
    });
  });

  it('prefers the version actually shown (published again meanwhile)', () => {
    expect(buildAgreementBody(pending, { staff_terms: 't5', staff_privacy: null }, 'android')).toEqual(
      { staff_terms: 't5', staff_privacy: 'p2', platform: 'android' },
    );
  });

  it('only includes pending kinds', () => {
    expect(buildAgreementBody([pending[1]], { staff_terms: 't5' }, 'ios')).toEqual({
      staff_privacy: 'p2',
      platform: 'ios',
    });
  });
});

describe('toAgreementPlatform', () => {
  it('maps Platform.OS', () => {
    expect(toAgreementPlatform('ios')).toBe('ios');
    expect(toAgreementPlatform('android')).toBe('android');
  });
});
