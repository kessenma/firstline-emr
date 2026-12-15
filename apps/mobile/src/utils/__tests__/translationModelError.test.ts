import {
  TRANSLATION_NOT_ON_DEMO_MESSAGE,
  TranslationModelMissingError,
  translationDownloadErrorMessage,
} from '../translationModelError';

describe('translationDownloadErrorMessage', () => {
  const missing = new TranslationModelMissingError('Download failed with status 404');

  it('says so plainly on a demo whose storage has no models', () => {
    expect(translationDownloadErrorMessage(missing, true)).toBe(TRANSLATION_NOT_ON_DEMO_MESSAGE);
    expect(TRANSLATION_NOT_ON_DEMO_MESSAGE).toBe('Translation models are not set up on the demo.');
  });

  it('keeps the message it had on every other server', () => {
    expect(translationDownloadErrorMessage(missing, false)).toBe('Download failed with status 404');
  });

  it('keeps other failures as they are, on a demo too', () => {
    const offline = new Error('Network request failed');
    expect(translationDownloadErrorMessage(offline, true)).toBe('Network request failed');
    expect(translationDownloadErrorMessage(offline, false)).toBe('Network request failed');
    expect(translationDownloadErrorMessage(new Error('Download failed with status 500'), true)).toBe(
      'Download failed with status 500',
    );
  });

  it('has words for something that is not an error', () => {
    expect(translationDownloadErrorMessage('boom', true)).toBe('Unknown error');
  });
});
