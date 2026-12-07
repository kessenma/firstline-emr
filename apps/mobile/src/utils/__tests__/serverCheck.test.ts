import {
  NOT_FIRSTLINE_MESSAGE,
  checkedServerName,
  classifyProfileAnswer,
  classifyProvidersAnswer,
  unreachableMessage,
} from '../serverCheck';

const BASE = 'https://emr.example.org';
const profileJson = {
  name: 'Clinic A',
  displayName: 'Clinic A',
  logoHash: null,
  logoUrls: null,
  services: { powersync: 'https://sync.emr.example.org', livekit: null },
};

describe('classifyProfileAnswer', () => {
  it('accepts a profile with a displayName', () => {
    const r = classifyProfileAnswer(BASE, {
      ok: true,
      status: 200,
      json: profileJson,
      finalUrl: `${BASE}/api/org/profile`,
    });
    expect(r).toMatchObject({ kind: 'firstline', baseUrl: BASE });
    if (r !== 'check_providers' && r.kind === 'firstline') {
      expect(r.profile.displayName).toBe('Clinic A');
      expect(r.profile.services).toEqual({ powersync: 'https://sync.emr.example.org', livekit: null });
      expect(checkedServerName(r)).toBe('Clinic A');
    }
  });

  it('asks the providers route after a 404 (older server)', () => {
    expect(classifyProfileAnswer(BASE, { ok: true, status: 404, json: null })).toBe('check_providers');
  });

  it('says unreachable when nothing answers', () => {
    expect(classifyProfileAnswer(BASE, { ok: false })).toEqual({
      kind: 'unreachable',
      baseUrl: BASE,
      message: "Couldn't reach emr.example.org. Check the address and your connection.",
    });
    expect(unreachableMessage('http://localhost:3300')).toMatch(/localhost:3300/);
  });

  it('says try again later on a server error', () => {
    const r = classifyProfileAnswer(BASE, { ok: true, status: 502, json: null });
    expect(r).toMatchObject({ kind: 'unreachable' });
  });

  it('refuses HTML, other JSON and other statuses', () => {
    const html = classifyProfileAnswer(BASE, { ok: true, status: 200, json: null });
    expect(html).toEqual({ kind: 'not_firstline', baseUrl: BASE, message: NOT_FIRSTLINE_MESSAGE });
    expect(
      classifyProfileAnswer(BASE, { ok: true, status: 200, json: { name: 'x' } }),
    ).toMatchObject({ kind: 'not_firstline' });
    expect(classifyProfileAnswer(BASE, { ok: true, status: 200, json: [] })).toMatchObject({
      kind: 'not_firstline',
    });
    expect(classifyProfileAnswer(BASE, { ok: true, status: 401, json: {} })).toMatchObject({
      kind: 'not_firstline',
    });
  });

  it('names the other server when the address forwards somewhere else', () => {
    const r = classifyProfileAnswer(BASE, {
      ok: true,
      status: 200,
      json: profileJson,
      finalUrl: 'https://login.portal.example/api/org/profile',
    });
    expect(r).toMatchObject({
      kind: 'not_firstline',
      message: 'This address forwards to login.portal.example. Try entering that address instead.',
    });
  });

  it('ignores a redirect within the same server', () => {
    const r = classifyProfileAnswer(BASE, {
      ok: true,
      status: 200,
      json: profileJson,
      finalUrl: 'https://EMR.example.org:443/api/org/profile/',
    });
    expect(r).toMatchObject({ kind: 'firstline' });
  });
});

describe('classifyProvidersAnswer', () => {
  it('accepts an older Firstline server (credentials provider)', () => {
    const r = classifyProvidersAnswer(BASE, {
      ok: true,
      status: 200,
      json: { credentials: { id: 'credentials', name: 'Credentials' } },
    });
    expect(r).toEqual({ kind: 'firstline_older', baseUrl: BASE });
    expect(checkedServerName(r)).toBe('Firstline server (older version)');
  });

  it('refuses anything else', () => {
    expect(classifyProvidersAnswer(BASE, { ok: true, status: 200, json: { google: {} } })).toMatchObject({
      kind: 'not_firstline',
    });
    expect(classifyProvidersAnswer(BASE, { ok: true, status: 200, json: null })).toMatchObject({
      kind: 'not_firstline',
    });
    expect(classifyProvidersAnswer(BASE, { ok: true, status: 404, json: null })).toMatchObject({
      kind: 'not_firstline',
    });
    expect(classifyProvidersAnswer(BASE, { ok: false })).toMatchObject({ kind: 'unreachable' });
    expect(classifyProvidersAnswer(BASE, { ok: true, status: 503, json: null })).toMatchObject({
      kind: 'unreachable',
    });
  });
});
