// No file leaves the phone on a demo server (demo plan D10).

jest.mock('../OrgProfileService', () => ({ orgProfileStore: { isDemo: jest.fn(() => false) } }));

import { Alert } from 'react-native';
import { isDemoBlocked } from '@firstline/shared/demo';
import { orgProfileStore } from '../OrgProfileService';
import { DemoBlockedError } from '../../utils/demoBlocked';
import {
  assertUploadAllowed,
  bodyCarriesFile,
  demoUploadNotice,
  installDemoUploadGuard,
  uploadsBlockedInDemo,
} from '../demoUploads';

const setDemo = (demo: boolean) => (orgProfileStore.isDemo as jest.Mock).mockReturnValue(demo);

/** FormData the way React Native builds it: a file is `{ uri, type, name }`. */
class NativeFormData extends FormData {
  private nativeParts: Array<[string, unknown]> = [];

  append(name: string, value: any) {
    this.nativeParts.push([name, value]);
  }

  getParts() {
    return this.nativeParts.map(([fieldName, value]) =>
      typeof value === 'string' ? { string: value, fieldName } : { ...(value as object), fieldName },
    );
  }
}

function photoForm() {
  const form = new NativeFormData();
  form.append('file', { uri: 'file:///tmp/photo.jpg', type: 'image/jpeg', name: 'photo.jpg' });
  form.append('caption', 'left knee');
  return form;
}

function textForm() {
  const form = new NativeFormData();
  form.append('title', 'A suggestion');
  form.append('description', 'No attachment here');
  return form;
}

describe('upload guards at the entry points', () => {
  beforeEach(() => jest.clearAllMocks());

  it('does nothing on a server that is not a demo', () => {
    setDemo(false);
    expect(uploadsBlockedInDemo()).toBe(false);
    expect(() => assertUploadAllowed()).not.toThrow();
    expect(demoUploadNotice()).toBe(false);
  });

  it('refuses with the plain message on a demo', () => {
    setDemo(true);
    expect(uploadsBlockedInDemo()).toBe(true);
    expect(() => assertUploadAllowed()).toThrow(DemoBlockedError);
    expect(() => assertUploadAllowed()).toThrow('Not available in the demo');
  });

  it('tells the person before a camera or picker opens', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    setDemo(true);
    expect(demoUploadNotice()).toBe(true);
    expect(alert).toHaveBeenCalledWith('Not available in the demo');
    alert.mockRestore();
  });

  it('treats a profile that cannot be read as not a demo', () => {
    (orgProfileStore.isDemo as jest.Mock).mockImplementation(() => {
      throw new Error('storage unavailable');
    });
    expect(uploadsBlockedInDemo()).toBe(false);
  });
});

describe('bodyCarriesFile', () => {
  it('spots a file in form data, React Native style and standard', () => {
    expect(bodyCarriesFile(photoForm())).toBe(true);
    expect(bodyCarriesFile(textForm())).toBe(false);

    const standard = new FormData();
    standard.append('note', 'text only');
    expect(bodyCarriesFile(standard)).toBe(false);
    standard.append('file', new Blob(['x']), 'x.txt');
    expect(bodyCarriesFile(standard)).toBe(true);
  });

  it('ignores every other kind of body', () => {
    expect(bodyCarriesFile(JSON.stringify({ file: 'name.jpg' }))).toBe(false);
    expect(bodyCarriesFile(undefined)).toBe(false);
    expect(bodyCarriesFile(null)).toBe(false);
  });
});

describe('installDemoUploadGuard', () => {
  const ok = { ok: true, status: 200 } as Response;
  let original: jest.Mock;
  let target: { fetch: (input: any, init?: any) => Promise<Response> };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    original = jest.fn(async () => ok);
    target = { fetch: original };
    installDemoUploadGuard(target);
  });

  afterEach(() => jest.restoreAllMocks());

  it('never sends a file on a demo server and answers like the server would', async () => {
    setDemo(true);

    const response = await target.fetch('https://demo.example.org/api/patient/p-1/upload-photo', {
      method: 'POST',
      body: photoForm(),
    });

    expect(original).not.toHaveBeenCalled();
    expect(response.ok).toBe(false);
    expect(response.status).toBe(403);
    expect(isDemoBlocked(response.status, await response.json())).toBe(true);
  });

  it('lets everything else through on a demo server', async () => {
    setDemo(true);

    await target.fetch('https://demo.example.org/api/patient');
    await target.fetch('https://demo.example.org/api/notes', { method: 'POST', body: '{"text":"hi"}' });
    await target.fetch('https://demo.example.org/api/feedback', { method: 'POST', body: textForm() });

    expect(original).toHaveBeenCalledTimes(3);
  });

  it('changes nothing on a server that is not a demo', async () => {
    setDemo(false);
    const init = { method: 'POST', body: photoForm() };

    const response = await target.fetch('https://emr.example.org/api/patient/p-1/upload-photo', init);

    expect(response).toBe(ok);
    expect(original).toHaveBeenCalledWith('https://emr.example.org/api/patient/p-1/upload-photo', init);
  });

  it('wraps only once', () => {
    const wrapped = target.fetch;
    installDemoUploadGuard(target);
    expect(target.fetch).toBe(wrapped);
  });
});
