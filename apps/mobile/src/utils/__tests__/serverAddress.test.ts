import {
  FIRSTLINE_CLOUD_HOST,
  hostLabel,
  isFirstlineCloud,
  isLocalOrPrivateHost,
  isSameServer,
  normalizeServerAddress,
} from '../serverAddress';

const ok = (input: string) => {
  const r = normalizeServerAddress(input);
  if (!r.ok) throw new Error(`expected ok for ${input}: ${r.reason}`);
  return r.baseUrl;
};
const reason = (input: string | null | undefined) => {
  const r = normalizeServerAddress(input);
  if (r.ok) throw new Error(`expected a problem for ${input}, got ${r.baseUrl}`);
  return r.reason;
};

describe('normalizeServerAddress', () => {
  it('adds https:// to a bare name', () => {
    expect(ok('emr.example.org')).toBe('https://emr.example.org');
    expect(ok('  emr.example.org  ')).toBe('https://emr.example.org');
  });

  it('drops the path, query, fragment and trailing slash', () => {
    expect(ok('https://emr.example.org/')).toBe('https://emr.example.org');
    expect(ok('emr.example.org/auth/login')).toBe('https://emr.example.org');
    expect(ok('https://emr.example.org/auth/login?next=%2F#top')).toBe('https://emr.example.org');
    expect(ok('emr.example.org?x=1')).toBe('https://emr.example.org');
    expect(ok('emr.example.org#x')).toBe('https://emr.example.org');
  });

  it('lower-cases the scheme and host', () => {
    expect(ok('HTTPS://EMR.Example.ORG/Path')).toBe('https://emr.example.org');
    expect(ok('Emr.Example.org.')).toBe('https://emr.example.org');
  });

  it('keeps a port and drops the default one', () => {
    expect(ok('emr.example.org:8443')).toBe('https://emr.example.org:8443');
    expect(ok('https://emr.example.org:443/')).toBe('https://emr.example.org');
    expect(ok('http://localhost:80')).toBe('http://localhost');
    expect(ok('localhost:03000')).toBe('http://localhost:3000');
    expect(ok('emr.example.org:')).toBe('https://emr.example.org');
  });

  it('allows plain http only on the phone or a private network', () => {
    expect(ok('http://localhost:3000')).toBe('http://localhost:3000');
    expect(ok('http://127.0.0.1:3300')).toBe('http://127.0.0.1:3300');
    expect(ok('http://10.0.2.2:3000')).toBe('http://10.0.2.2:3000');
    expect(ok('http://10.1.2.3')).toBe('http://10.1.2.3');
    expect(ok('http://172.16.0.5:3000')).toBe('http://172.16.0.5:3000');
    expect(ok('http://172.31.255.1')).toBe('http://172.31.255.1');
    expect(ok('http://192.168.1.20:3000')).toBe('http://192.168.1.20:3000');
    expect(ok('http://clinic-server.local:3000')).toBe('http://clinic-server.local:3000');
    expect(ok('http://[::1]:3000')).toBe('http://[::1]:3000');
    expect(reason('http://emr.example.org')).toMatch(/https/);
    expect(reason('http://172.32.0.1')).toMatch(/https/);
    expect(reason('http://5.161.10.20:3000')).toMatch(/https/);
    expect(reason('http://192.169.1.1')).toMatch(/https/);
  });

  it('assumes plain http for a local address typed without a scheme', () => {
    expect(ok('localhost:3300')).toBe('http://localhost:3300');
    expect(ok('192.168.1.20:3000')).toBe('http://192.168.1.20:3000');
    expect(ok('https://localhost:3300')).toBe('https://localhost:3300');
  });

  it('takes a public IP address over https', () => {
    expect(ok('5.161.10.20')).toBe('https://5.161.10.20');
    expect(ok('https://5.161.10.20:3000')).toBe('https://5.161.10.20:3000');
  });

  it('explains what is wrong in plain words', () => {
    expect(reason('')).toBe("Enter your organization's address.");
    expect(reason('   ')).toBe("Enter your organization's address.");
    expect(reason(null)).toBe("Enter your organization's address.");
    expect(reason('emr example.org')).toMatch(/spaces/);
    expect(reason('ftp://emr.example.org')).toMatch(/https:\/\//);
    expect(reason('mailto:it@example.org')).toBeTruthy();
    expect(reason('mailto:it')).toMatch(/https:\/\//);
    expect(reason('javascript:alert(1)')).toMatch(/https:\/\//);
    expect(reason('emr')).toMatch(/full address/);
    expect(reason('https://')).toMatch(/web address/);
    expect(reason('emr..example.org')).toMatch(/web address/);
    expect(reason('-emr.example.org')).toMatch(/web address/);
    expect(reason('emr_x.example.org')).toMatch(/web address/);
    expect(reason('1.2.3')).toMatch(/web address/);
    expect(reason('300.1.1.1')).toMatch(/web address/);
    expect(reason('emr.example.org:99999')).toMatch(/port/);
    expect(reason('emr.example.org:0')).toMatch(/port/);
    expect(reason('emr.example.org:abc')).toBeTruthy();
  });

  it('refuses an address with something before @ (a look-alike trick)', () => {
    expect(reason('https://firstline.care@evil.example')).toMatch(/@/);
    expect(reason('user:pass@emr.example.org')).toMatch(/@/);
  });

  it('refuses non-ASCII host names (look-alike letters)', () => {
    expect(reason('fіrstline.care')).toMatch(/web address/); // Cyrillic і
    expect(ok('xn--frstline-o2e.care')).toBe('https://xn--frstline-o2e.care');
  });
});

describe('isLocalOrPrivateHost', () => {
  it('knows local and private addresses', () => {
    for (const h of ['localhost', 'LOCALHOST', 'app.localhost', 'x.local', '127.0.0.1', '10.0.2.2', '172.20.1.1', '192.168.0.1', '[::1]']) {
      expect(isLocalOrPrivateHost(h)).toBe(true);
    }
    for (const h of ['firstline.care', '8.8.8.8', '172.15.0.1', '172.32.0.1', '192.167.1.1', 'local.example.org']) {
      expect(isLocalOrPrivateHost(h)).toBe(false);
    }
  });
});

describe('hostLabel', () => {
  it('shows host and port', () => {
    expect(hostLabel('https://emr.example.org')).toBe('emr.example.org');
    expect(hostLabel('http://localhost:3300/')).toBe('localhost:3300');
    expect(hostLabel('https://EMR.example.org:443/x')).toBe('emr.example.org');
    expect(hostLabel('')).toBe('');
    expect(hostLabel(null)).toBe('');
  });
});

describe('isSameServer', () => {
  it('compares scheme, host and port', () => {
    expect(isSameServer('https://emr.example.org/', 'emr.example.org')).toBe(true);
    expect(isSameServer('https://EMR.example.org:443', 'https://emr.example.org')).toBe(true);
    expect(isSameServer('http://localhost:3000', 'http://localhost:3300')).toBe(false);
    expect(isSameServer('https://a.example.org', 'https://b.example.org')).toBe(false);
    expect(isSameServer('https://localhost:3000', 'http://localhost:3000')).toBe(false);
    expect(isSameServer(null, 'https://a.example.org')).toBe(false);
  });
});

describe('isFirstlineCloud', () => {
  it('is true for firstline.care over https only', () => {
    expect(isFirstlineCloud(`https://${FIRSTLINE_CLOUD_HOST}`)).toBe(true);
    expect(isFirstlineCloud('https://firstline.care/')).toBe(true);
    expect(isFirstlineCloud('https://www.firstline.care')).toBe(false);
    expect(isFirstlineCloud('https://firstline.care:8443')).toBe(false);
    expect(isFirstlineCloud('https://emr.example.org')).toBe(false);
    expect(isFirstlineCloud('https://firstline.care.example.org')).toBe(false);
  });
});

describe('normalizeServerAddress in a release build (https only)', () => {
  const release = (input: string) => normalizeServerAddress(input, false);

  it('refuses plain http:// for every address, private ones included', () => {
    for (const input of [
      'http://localhost:3000',
      'http://192.168.1.20:3000',
      'http://10.0.2.2:3000',
      'http://clinic-server.local:3000',
      'http://emr.example.org',
    ]) {
      const r = release(input);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(/https:\/\//);
    }
  });

  it('assumes https:// for an address typed without a scheme, local ones included', () => {
    expect(release('192.168.1.20:3000')).toEqual({ ok: true, baseUrl: 'https://192.168.1.20:3000' });
    expect(release('clinic-server.local')).toEqual({ ok: true, baseUrl: 'https://clinic-server.local' });
    expect(release('emr.example.org')).toEqual({ ok: true, baseUrl: 'https://emr.example.org' });
  });

  it('accepts https:// for any valid address', () => {
    expect(release('https://192.168.1.20:8443')).toEqual({ ok: true, baseUrl: 'https://192.168.1.20:8443' });
    expect(release('https://EMR.example.org/auth/login')).toEqual({ ok: true, baseUrl: 'https://emr.example.org' });
  });
});
