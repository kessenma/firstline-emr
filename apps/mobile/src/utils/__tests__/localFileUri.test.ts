import { isLocalFileUri } from '../localFileUri';

describe('isLocalFileUri', () => {
  it('is true for a file on this phone', () => {
    expect(isLocalFileUri('file:///var/mobile/Caches/demo-media/demo-media-1-1.jpg')).toBe(true);
    expect(isLocalFileUri('/var/containers/Bundle/FajrEMR.app/assets/demo-sample-photo.jpg')).toBe(true);
  });

  it('is false for anything that is downloaded or decoded from text', () => {
    expect(isLocalFileUri('https://demo.firstline.care/api/media/x.jpg')).toBe(false);
    expect(isLocalFileUri('http://localhost:8081/assets/demo-sample-photo.jpg')).toBe(false);
    expect(isLocalFileUri('data:image/jpeg;base64,AAAA')).toBe(false);
  });

  it('is false for nothing', () => {
    expect(isLocalFileUri('')).toBe(false);
    expect(isLocalFileUri(null)).toBe(false);
    expect(isLocalFileUri(undefined)).toBe(false);
  });
});
