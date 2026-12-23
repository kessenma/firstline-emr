let mockBaseUrl = 'https://clinic.example.org';
jest.mock('../../config', () => ({
  getBaseUrl: () => mockBaseUrl,
}));

import { Alert, Linking } from 'react-native';
import {
  LINK_NOT_OPENED_MESSAGE,
  linkScheme,
  openableServerLink,
  openServerLink,
  openServerLinkOrSay,
  serverLinkSchemes,
} from '../serverLinks';

const HTTPS_SERVER = 'https://clinic.example.org';
const HTTP_SERVER = 'http://192.168.1.20:3000';

describe('linkScheme', () => {
  it('reads the scheme in lower case, with its colon', () => {
    expect(linkScheme('https://example.org/a')).toBe('https:');
    expect(linkScheme('HTTPS://EXAMPLE.ORG')).toBe('https:');
    expect(linkScheme('  mailto:someone@example.org')).toBe('mailto:');
    expect(linkScheme('firstline://dashboard')).toBe('firstline:');
  });

  it('is null for text without a scheme and for anything that is not text', () => {
    expect(linkScheme('www.example.org/page')).toBeNull();
    expect(linkScheme('/api/files/1')).toBeNull();
    expect(linkScheme('')).toBeNull();
    expect(linkScheme(null)).toBeNull();
    expect(linkScheme(undefined)).toBeNull();
    expect(linkScheme({ url: 'https://example.org' })).toBeNull();
  });
});

describe('serverLinkSchemes', () => {
  it('has http only when the server in use is reached over http', () => {
    expect(serverLinkSchemes(HTTPS_SERVER)).toEqual(['https:', 'tel:', 'mailto:', 'firstline:']);
    expect(serverLinkSchemes(HTTP_SERVER)).toEqual(['https:', 'tel:', 'mailto:', 'firstline:', 'http:']);
    expect(serverLinkSchemes(null)).not.toContain('http:');
    expect(serverLinkSchemes('')).not.toContain('http:');
  });
});

describe('openableServerLink', () => {
  it('lets through the schemes on the list', () => {
    for (const link of [
      'https://example.org/page?x=1#part',
      'https://[2001:db8::1]/file',
      'tel:+15550100',
      'mailto:someone@example.org',
      'firstline://dashboard/patient/abc',
    ]) {
      expect(openableServerLink(link, HTTPS_SERVER)).toBe(link);
    }
  });

  it('trims the link and reads the scheme whatever its case', () => {
    expect(openableServerLink('  https://example.org/a  ', HTTPS_SERVER)).toBe('https://example.org/a');
    expect(openableServerLink('HTTPS://example.org/a', HTTPS_SERVER)).toBe('HTTPS://example.org/a');
  });

  it('lets http through only for a server that is itself http', () => {
    expect(openableServerLink('http://192.168.1.20:9000/file.pdf', HTTP_SERVER)).toBe('http://192.168.1.20:9000/file.pdf');
    expect(openableServerLink('http://example.org/page', HTTPS_SERVER)).toBeNull();
    expect(openableServerLink('http://example.org/page', undefined)).toBeNull();
  });

  it("refuses another app's scheme and the schemes that run or read things", () => {
    for (const link of [
      // Put together here so the linter does not read the test as a script link.
      ['java', 'script:alert(1)'].join(''),
      'file:///etc/hosts',
      'content://media/external/file/1',
      'intent://scan/#Intent;scheme=zxing;end',
      'sms:+15550100',
      'tg://resolve?domain=someone',
      'otherapp://open?x=1',
      'data:text/html,<p>hello</p>',
      'app-settings:',
    ]) {
      expect(openableServerLink(link, HTTPS_SERVER)).toBeNull();
      expect(openableServerLink(link, HTTP_SERVER)).toBeNull();
    }
  });

  it('refuses text with no scheme, an empty link and anything that is not text', () => {
    for (const link of ['www.example.org', 'example.org/page', '//example.org/page', '/relative', '', '   ', null, undefined, 42, {}]) {
      expect(openableServerLink(link, HTTPS_SERVER)).toBeNull();
    }
  });

  it('refuses a web address without a host', () => {
    expect(openableServerLink('https:example.org', HTTPS_SERVER)).toBeNull();
    expect(openableServerLink('https:///page', HTTPS_SERVER)).toBeNull();
    expect(openableServerLink('https://', HTTPS_SERVER)).toBeNull();
  });

  it('refuses a link with a space, a line break or another control character in it', () => {
    expect(openableServerLink('https://example.org/a b', HTTPS_SERVER)).toBeNull();
    expect(openableServerLink('https://example.org/\njavascript:alert(1)', HTTPS_SERVER)).toBeNull();
    expect(openableServerLink('java\tscript:alert(1)', HTTPS_SERVER)).toBeNull();
    expect(openableServerLink('https://example.org/\u0000', HTTPS_SERVER)).toBeNull();
  });
});

describe('openServerLink', () => {
  let openURL: jest.SpyInstance;
  let warn: jest.SpyInstance;

  beforeEach(() => {
    mockBaseUrl = HTTPS_SERVER;
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    // The preset's Linking is a mock already: its earlier calls are not ours.
    openURL.mockClear();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens a link whose scheme is on the list, trimmed', async () => {
    await expect(openServerLink(' https://example.org/guide ')).resolves.toBe(true);
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith('https://example.org/guide');
  });

  it('does not hand a refused link to the system, and answers false', async () => {
    await expect(openServerLink('otherapp://open?x=1')).resolves.toBe(false);
    await expect(openServerLink('www.example.org')).resolves.toBe(false);
    await expect(openServerLink(undefined)).resolves.toBe(false);
    expect(openURL).not.toHaveBeenCalled();
  });

  it('follows the server in use for http', async () => {
    await expect(openServerLink('http://192.168.1.20:9000/file.pdf')).resolves.toBe(false);
    mockBaseUrl = HTTP_SERVER;
    await expect(openServerLink('http://192.168.1.20:9000/file.pdf')).resolves.toBe(true);
    expect(openURL).toHaveBeenCalledTimes(1);
  });

  it('answers false, without throwing, when the system cannot open the link', async () => {
    openURL.mockRejectedValue(new Error('No app can open this'));
    await expect(openServerLink('mailto:someone@example.org')).resolves.toBe(false);
  });

  it('writes the scheme of a refused link to the log, never the link', async () => {
    await openServerLink('otherapp://open?word=typed-by-someone');
    const written = JSON.stringify(warn.mock.calls);
    expect(written).toContain('otherapp:');
    expect(written).not.toContain('typed-by-someone');
  });

  it('the telling form says so when a link is not opened, and nothing when it is', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await expect(openServerLinkOrSay('https://example.org/guide')).resolves.toBe(true);
    expect(alert).not.toHaveBeenCalled();
    await expect(openServerLinkOrSay('otherapp://open')).resolves.toBe(false);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledWith('Link not opened', LINK_NOT_OPENED_MESSAGE);
    expect(openURL).toHaveBeenCalledTimes(1);
  });
});
