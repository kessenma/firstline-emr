import { licenseUploadFailureAlert } from '../signupLicenses';

describe('licenseUploadFailureAlert', () => {
  it('says nothing when every license arrived', () => {
    expect(licenseUploadFailureAlert([])).toBeNull();
  });

  it('names each license that did not upload', () => {
    const [title, text] = licenseUploadFailureAlert(['Orthopedics', 'Spine'])!;
    expect(title).toBe("Some licenses didn't upload");
    expect(text).toContain('These medical licenses');
    expect(text).toContain('Orthopedics, Spine');
    expect(text).toContain('Profile → Medical License');
  });

  it('uses the singular for one', () => {
    expect(licenseUploadFailureAlert(['Spine'])![1]).toContain('This medical license');
  });
});
