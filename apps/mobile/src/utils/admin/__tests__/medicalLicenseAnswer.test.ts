// The admin's licence viewer: the route's answer read as the web reads it, and the items the
// full-screen viewer opens (PDFs as PDFs).
import { licenseViewerItems, licensesFromAnswer } from '../medicalLicenseAnswer';

describe('medicalLicenseAnswer', () => {
  it('reads the licences of GET /api/admin/get-medical-license', () => {
    expect(
      licensesFromAnswer({
        licenses: [
          { specialty: 'Cardiology', signedUrl: 'https://s.example/a.pdf?sig=1', uploadedAt: '2026-02-01T00:00:00.000Z', mimeType: 'application/pdf' },
          { specialty: '', signedUrl: 'https://s.example/b.jpg', uploadedAt: null },
          { specialty: 'No address' },
        ],
        userId: 'u1',
        userName: 'Sara Haddad',
      }),
    ).toEqual([
      {
        specialty: 'Cardiology',
        signedUrl: 'https://s.example/a.pdf?sig=1',
        uploadedAt: '2026-02-01T00:00:00.000Z',
        mimeType: 'application/pdf',
      },
      { specialty: 'General', signedUrl: 'https://s.example/b.jpg', uploadedAt: null, mimeType: null },
    ]);
  });

  it('reads anything else as no licences', () => {
    expect(licensesFromAnswer(null)).toEqual([]);
    expect(licensesFromAnswer([{ signedUrl: 'x' }])).toEqual([]);
  });

  it('opens a PDF as a PDF and leaves a picture to the viewer', () => {
    const items = licenseViewerItems(
      [
        { specialty: 'Cardiology', signedUrl: 'https://s.example/a.pdf?sig=1', uploadedAt: null, mimeType: null },
        { specialty: 'General', signedUrl: 'https://s.example/b.jpg', uploadedAt: null, mimeType: 'image/jpeg' },
      ],
      'Sara Haddad',
    );
    expect(items[0]).toEqual({
      id: 'license-0',
      uri: 'https://s.example/a.pdf?sig=1',
      caption: 'Cardiology',
      fileName: 'Sara Haddad - Cardiology.pdf',
      type: 'pdf',
    });
    expect(items[1]).toEqual({
      id: 'license-1',
      uri: 'https://s.example/b.jpg',
      caption: 'General',
      fileName: 'Sara Haddad - General.jpg',
      mimeType: 'image/jpeg',
    });
  });
});
