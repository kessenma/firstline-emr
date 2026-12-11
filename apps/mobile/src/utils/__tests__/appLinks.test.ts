import { getQueryParam, isConnectLink, isHandledAppLink, parseAppLink } from '../appLinks';

const enc = encodeURIComponent;

describe('isConnectLink', () => {
  it('matches connect links, even broken ones', () => {
    expect(isConnectLink('firstline://connect?server=x')).toBe(true);
    expect(isConnectLink('firstline://connect')).toBe(true);
    expect(isConnectLink('firstline:///connect?server=x')).toBe(true);
    expect(isConnectLink('FIRSTLINE://Connect/?server=x')).toBe(true);
    expect(isHandledAppLink('firstline://connect')).toBe(true);
  });

  it('leaves other links to React Navigation', () => {
    expect(isConnectLink('firstline://dashboard/patient/123')).toBe(false);
    expect(isConnectLink('firstline://connected')).toBe(false);
    expect(isConnectLink('firstline://go/abc?server=x')).toBe(false);
    expect(isConnectLink('https://firstline.care/connected')).toBe(false);
    expect(isConnectLink('https://evil.example/connect?server=x')).toBe(false);
    expect(isConnectLink('https://firstline.care.evil.example/connect?server=x')).toBe(false);
    expect(isConnectLink('http://firstline.care/connect?server=x')).toBe(false);
    expect(isConnectLink('https://firstline.care/download')).toBe(false);
    expect(isConnectLink(null)).toBe(false);
    expect(isHandledAppLink('firstline://home')).toBe(false);
  });
});

describe('parseAppLink', () => {
  it('reads the server of a connect link, normalized', () => {
    expect(parseAppLink(`firstline://connect?server=${enc('https://emr.example.org')}`)).toEqual({
      type: 'connect',
      server: 'https://emr.example.org',
    });
    expect(parseAppLink(`firstline://connect/?server=${enc('https://EMR.example.org/app')}`)).toEqual({
      type: 'connect',
      server: 'https://emr.example.org',
    });
    expect(parseAppLink(`firstline://connect?server=${enc('http://localhost:3300')}`)).toEqual({
      type: 'connect',
      server: 'http://localhost:3300',
    });
    expect(
      parseAppLink(`firstline://connect?utm=x&server=${enc('https://a.example.org')}#top`),
    ).toEqual({ type: 'connect', server: 'https://a.example.org' });
    // Not encoded at all still works when unambiguous.
    expect(parseAppLink('firstline://connect?server=emr.example.org')).toEqual({
      type: 'connect',
      server: 'https://emr.example.org',
    });
  });

  it('returns null for links it does not handle', () => {
    expect(parseAppLink('firstline://dashboard')).toBeNull();
    expect(parseAppLink('firstline://go/abc')).toBeNull();
    expect(parseAppLink('https://emr.example.org/app')).toBeNull();
    expect(parseAppLink(undefined)).toBeNull();
  });

  it('explains a connect link it cannot use', () => {
    expect(parseAppLink('firstline://connect')).toMatchObject({ type: 'invalid', link: 'connect' });
    expect(parseAppLink('firstline://connect?server=')).toMatchObject({ type: 'invalid' });
    expect(parseAppLink('firstline://connect?server=%E0%A4%A')).toMatchObject({ type: 'invalid' });
    expect(parseAppLink(`firstline://connect?server=${enc('http://evil.example')}`)).toMatchObject({
      type: 'invalid',
      reason: expect.stringMatching(/https/),
    });
    expect(
      parseAppLink(`firstline://connect?server=${enc('https://firstline.care@evil.example')}`),
    ).toMatchObject({ type: 'invalid' });
    expect(parseAppLink('firstline://connect/extra?server=x.org')).toMatchObject({
      type: 'invalid',
    });
  });
});

describe('getQueryParam', () => {
  it('returns the first value, decoded', () => {
    expect(getQueryParam('a=1&server=x%2Fy&server=z', 'server')).toBe('x/y');
    expect(getQueryParam('server', 'server')).toBe('');
    expect(getQueryParam('a=1', 'server')).toBeNull();
    expect(getQueryParam('', 'server')).toBeNull();
    expect(getQueryParam('q=a+b', 'q')).toBe('a b');
  });
});

describe('invite links (https://firstline.care/connect)', () => {
  it('are connect links', () => {
    expect(isConnectLink('https://firstline.care/connect?server=x')).toBe(true);
    expect(isConnectLink('https://www.firstline.care/connect/?server=x')).toBe(true);
    expect(isConnectLink('HTTPS://Firstline.care/Connect')).toBe(true);
    expect(isHandledAppLink('https://firstline.care/connect?server=x')).toBe(true);
  });

  it('read the server the same way', () => {
    expect(parseAppLink(`https://firstline.care/connect?server=${enc('https://emr.example.org')}`)).toEqual({
      type: 'connect',
      server: 'https://emr.example.org',
    });
    expect(parseAppLink(`https://firstline.care/connect/?server=${enc('http://127.0.0.1:3000')}`)).toEqual({
      type: 'connect',
      server: 'http://127.0.0.1:3000',
    });
    expect(parseAppLink('https://firstline.care/connect')).toMatchObject({ type: 'invalid' });
    expect(parseAppLink('https://firstline.care/about')).toBeNull();
  });
});
