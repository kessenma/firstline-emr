// One export file from the phone (admin parity M6f): the route's 302 is read without following
// it (the token never goes to the storage host), the signed link is downloaded into the cache,
// handed to the share sheet (iPhone) or Downloads (Android), and the phone's copy is deleted.
jest.mock('../../../services/TokenStorage', () => ({ TokenStorage: { getAuthToken: () => 'tok' } }));
jest.mock('../../../config', () => ({
  getApiUrl: (p = '') => `https://clinic.example.test/api${p}`,
  getBaseUrl: () => 'https://clinic.example.test',
}));
jest.mock('../../../services/sessionEvents', () => ({ sessionEvents: { emitUnauthorized: jest.fn() } }));
jest.mock('../../../services/demoUploads', () => ({ assertUploadAllowed: () => undefined }));

import { downloadExportFile, signedLinkFrom, type DownloadDeps } from '../dataExchangeDownload';

const SIGNED = 'https://storage.example.test/bucket/export/Patient.ndjson?X-Amz-Signature=abc';

function deps(over: Partial<DownloadDeps> = {}) {
  const calls: string[] = [];
  const d: DownloadDeps = {
    platform: 'ios',
    cacheDir: '/cache',
    askForLink: jest.fn(async () => ({ status: 302, headers: { Location: SIGNED }, text: '' })),
    downloadTo: jest.fn(async (url: string, path: string) => {
      calls.push(`download ${url} -> ${path}`);
      return 200;
    }),
    removeFile: jest.fn(async (path: string) => {
      calls.push(`remove ${path}`);
    }),
    shareFile: jest.fn(async (path: string) => {
      calls.push(`share ${path}`);
    }),
    saveToDownloads: jest.fn(async (path: string, name: string) => {
      calls.push(`downloads ${path} ${name}`);
    }),
    ...over,
  };
  return { d, calls };
}

describe('signedLinkFrom', () => {
  it('takes a web address from a redirect only', () => {
    expect(signedLinkFrom({ status: 302, headers: { location: SIGNED } })).toBe(SIGNED);
    expect(signedLinkFrom({ status: 200, headers: { Location: SIGNED } })).toBeNull();
    expect(signedLinkFrom({ status: 302, headers: { Location: 'file:///etc/hosts' } })).toBeNull();
    expect(signedLinkFrom({ status: 302, headers: {} })).toBeNull();
  });
});

describe('downloadExportFile', () => {
  it('asks the route with the token, downloads the signed link without it, shares, then deletes', async () => {
    const { d, calls } = deps();
    await expect(downloadExportFile('job 1', 'Patient', d)).resolves.toEqual({ ok: true, how: 'shared' });
    expect(d.askForLink).toHaveBeenCalledWith(
      'https://clinic.example.test/api/admin/data-exchange/jobs/job%201/files/Patient',
      { Authorization: 'Bearer tok' },
    );
    expect(calls).toEqual([
      'remove /cache/Patient.ndjson',
      `download ${SIGNED} -> /cache/Patient.ndjson`,
      'share /cache/Patient.ndjson',
      'remove /cache/Patient.ndjson',
    ]);
  });

  it('Android puts it in Downloads', async () => {
    const { d, calls } = deps({ platform: 'android' });
    await expect(downloadExportFile('j', 'Condition', d)).resolves.toEqual({ ok: true, how: 'downloads' });
    expect(calls).toContain('downloads /cache/Condition.ndjson Condition.ndjson');
  });

  it("the route's refusal is shown and nothing is downloaded", async () => {
    const { d } = deps({
      askForLink: jest.fn(async () => ({ status: 404, headers: {}, text: JSON.stringify({ error: 'No such file' }) })),
    });
    await expect(downloadExportFile('j', 'Patient', d)).resolves.toEqual({ ok: false, message: 'No such file' });
    expect(d.downloadTo).not.toHaveBeenCalled();
  });

  it('a link that fails to download says to tap again, and the copy is still removed', async () => {
    const { d, calls } = deps({ downloadTo: jest.fn(async () => 403) });
    const out = await downloadExportFile('j', 'Patient', d);
    expect(out).toEqual({ ok: false, message: 'The file could not be downloaded. Try again: each tap makes a new link.' });
    expect(d.shareFile).not.toHaveBeenCalled();
    expect(calls[calls.length - 1]).toBe('remove /cache/Patient.ndjson');
  });

  it('no answer at all reads as no connection', async () => {
    const { d } = deps({ askForLink: jest.fn(async () => Promise.reject(new Error('offline'))) });
    const out = await downloadExportFile('j', 'Patient', d);
    expect(out.ok).toBe(false);
  });
});
