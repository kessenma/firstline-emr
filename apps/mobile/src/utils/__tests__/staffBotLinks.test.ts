import {
  getQueryParam,
  hostLabel,
  isGoLink,
  isSameServer,
  originOf,
  parseGoLink,
} from '../staffBotLinks';

const ID = '3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b';
const enc = encodeURIComponent;

describe('isGoLink', () => {
  it('matches notice links, including broken ones', () => {
    expect(isGoLink(`firstline://go/${ID}`)).toBe(true);
    expect(isGoLink('firstline://go')).toBe(true);
    expect(isGoLink('firstline://go?server=x')).toBe(true);
    expect(isGoLink('FIRSTLINE://GO/abc')).toBe(true);
    expect(isGoLink(`firstline:///go/${ID}`)).toBe(true);
  });

  it('leaves other links to React Navigation', () => {
    expect(isGoLink('firstline://dashboard/patient/123')).toBe(false);
    expect(isGoLink('firstline://goals')).toBe(false);
    expect(isGoLink(`https://firstline.care/go/${ID}`)).toBe(false);
    expect(isGoLink('')).toBe(false);
    expect(isGoLink(null)).toBe(false);
    expect(isGoLink(undefined)).toBe(false);
  });
});

describe('parseGoLink', () => {
  it('reads the delivery id and the decoded server', () => {
    expect(
      parseGoLink(`firstline://go/${ID}?server=${enc('https://emr.example.org')}`),
    ).toEqual({ deliveryId: ID, server: 'https://emr.example.org' });
  });

  it('keeps ports and paths in the server', () => {
    expect(
      parseGoLink(`firstline://go/${ID}?server=${enc('http://10.0.0.5:3000/')}`),
    ).toEqual({ deliveryId: ID, server: 'http://10.0.0.5:3000/' });
  });

  it('allows no server, other params, a trailing slash and a fragment', () => {
    expect(parseGoLink(`firstline://go/${ID}`)).toEqual({ deliveryId: ID, server: null });
    expect(parseGoLink(`firstline://go/${ID}/`)).toEqual({ deliveryId: ID, server: null });
    expect(
      parseGoLink(`firstline://go/${ID}?utm=x&server=${enc('https://a.org')}#top`),
    ).toEqual({ deliveryId: ID, server: 'https://a.org' });
    expect(parseGoLink(`firstline://go/${ID}?server=`)).toEqual({
      deliveryId: ID,
      server: null,
    });
  });

  it('accepts a triple slash and odd case in the scheme', () => {
    expect(parseGoLink(`FirstLine:///go/${ID}`)?.deliveryId).toBe(ID);
  });

  it('rejects links without a usable id', () => {
    expect(parseGoLink('firstline://go')).toBeNull();
    expect(parseGoLink('firstline://go/')).toBeNull();
    expect(parseGoLink('firstline://go/a/b')).toBeNull();
    expect(parseGoLink('firstline://go/..%2F..%2Fadmin')).toBeNull();
    expect(parseGoLink('firstline://go/%E0%A4%A')).toBeNull();
    expect(parseGoLink(`firstline://go/${'a'.repeat(65)}`)).toBeNull();
    expect(parseGoLink('firstline://dashboard')).toBeNull();
    expect(parseGoLink(null)).toBeNull();
  });

  it('treats a malformed server value as missing', () => {
    expect(parseGoLink(`firstline://go/${ID}?server=%E0%A4%A`)).toEqual({
      deliveryId: ID,
      server: null,
    });
  });
});

describe('getQueryParam', () => {
  it('finds the first occurrence and decodes it', () => {
    expect(getQueryParam('a=1&b=2&a=3', 'a')).toBe('1');
    expect(getQueryParam('q=a+b%20c', 'q')).toBe('a b c');
    expect(getQueryParam('flag&x=1', 'flag')).toBe('');
    expect(getQueryParam('x=1', 'y')).toBeNull();
    expect(getQueryParam('', 'x')).toBeNull();
    expect(getQueryParam(undefined, 'x')).toBeNull();
  });
});

describe('originOf', () => {
  it('normalises case, default ports, paths and trailing slashes', () => {
    expect(originOf('https://Firstline.Care/')).toBe('https://firstline.care');
    expect(originOf('https://firstline.care:443/api')).toBe('https://firstline.care');
    expect(originOf('http://host:80')).toBe('http://host');
    expect(originOf('http://10.0.0.5:3000//')).toBe('http://10.0.0.5:3000');
    expect(originOf('https://firstline.care.')).toBe('https://firstline.care');
    expect(originOf('  https://a.org?x=1  ')).toBe('https://a.org');
    expect(originOf('https://user:pw@a.org/')).toBe('https://a.org');
    expect(originOf('http://[::1]:3000/')).toBe('http://[::1]:3000');
  });

  it('returns null for things that are not http(s) URLs', () => {
    expect(originOf('firstline.care')).toBeNull();
    expect(originOf('ftp://a.org')).toBeNull();
    expect(originOf('javascript:alert(1)')).toBeNull();
    expect(originOf('https://a.org:abc')).toBeNull();
    expect(originOf('')).toBeNull();
    expect(originOf(null)).toBeNull();
  });
});

describe('isSameServer', () => {
  const active = 'https://firstline.care';

  it('matches the same origin however it is written', () => {
    expect(isSameServer('https://firstline.care/', active)).toBe(true);
    expect(isSameServer('https://FIRSTLINE.care', active)).toBe(true);
    expect(isSameServer('https://firstline.care:443', active)).toBe(true);
    expect(isSameServer('https://firstline.care/api/', active)).toBe(true);
    expect(isSameServer('http://192.168.1.4:3000', 'http://192.168.1.4:3000/')).toBe(true);
  });

  it('rejects another host, scheme or port', () => {
    expect(isSameServer('https://emr.example.org', active)).toBe(false);
    expect(isSameServer('http://firstline.care', active)).toBe(false);
    expect(isSameServer('https://firstline.care:8443', active)).toBe(false);
    expect(isSameServer('https://sync.firstline.care', active)).toBe(false);
    expect(isSameServer('https://firstline.care.evil.org', active)).toBe(false);
  });

  it('rejects a server it cannot parse', () => {
    expect(isSameServer('not a url', active)).toBe(false);
    expect(isSameServer('https://firstline.care', 'garbage')).toBe(false);
  });

  it('takes a link without a server to be for the active one', () => {
    expect(isSameServer(null, active)).toBe(true);
  });
});

describe('hostLabel', () => {
  it('shows host and port only', () => {
    expect(hostLabel('https://emr.example.org/')).toBe('emr.example.org');
    expect(hostLabel('http://10.0.0.5:3000')).toBe('10.0.0.5:3000');
    expect(hostLabel('weird')).toBe('weird');
  });
});
