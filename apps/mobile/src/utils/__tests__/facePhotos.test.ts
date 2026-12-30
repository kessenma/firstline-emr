// Faces with real photos (utils/facePhotos.ts): only URLs the server handed out are loaded, the
// last one per account is kept for offline, and the synced storage key is never used.
import {
  PHOTO_MIN_GAP_MS,
  PHOTO_REFRESH_MS,
  mergePhotos,
  parsePhotoMap,
  photoOf,
  photoUrlFrom,
  photosDue,
  photosInCaseList,
  photosInDirectory,
} from '../facePhotos';

const BASE = 'https://clinic.example.test';

describe('photoUrlFrom', () => {
  it('takes signed https links and the app\'s own /assets/ files after the server address', () => {
    expect(photoUrlFrom('https://files.example.test/u/1.jpg?X-Amz-Signature=abc', BASE)).toBe('https://files.example.test/u/1.jpg?X-Amz-Signature=abc');
    expect(photoUrlFrom('/assets/demo/staff/omar.jpg', `${BASE}/`)).toBe(`${BASE}/assets/demo/staff/omar.jpg`);
  });

  it('never loads a storage key, another path, or plain http from an https server', () => {
    expect(photoUrlFrom('profile-images/u1/abc.jpg', BASE)).toBeNull();
    expect(photoUrlFrom('/api/media/x', BASE)).toBeNull();
    expect(photoUrlFrom('/assets/../secret', BASE)).toBeNull();
    expect(photoUrlFrom('http://files.example.test/a.jpg', BASE)).toBeNull();
    expect(photoUrlFrom('http://localhost:3143/a.jpg', 'http://localhost:3143')).toBe('http://localhost:3143/a.jpg');
    expect(photoUrlFrom(null, BASE)).toBeNull();
    expect(photoUrlFrom(42, BASE)).toBeNull();
  });
});

describe('the kept map', () => {
  it('a new URL replaces the old, null removes it, unmentioned accounts stay', () => {
    const m0 = { a: { url: 'https://x/a1', at: 1 }, b: { url: 'https://x/b1', at: 1 } };
    const m1 = mergePhotos(m0, [{ userId: 'a', url: 'https://x/a2' }, { userId: 'b', url: null }, { userId: 'c', url: 'https://x/c1' }], 5);
    expect(m1).toEqual({ a: { url: 'https://x/a2', at: 5 }, c: { url: 'https://x/c1', at: 5 } });
    expect(mergePhotos(m1, [{ userId: 'a', url: 'https://x/a2' }, { userId: 'z', url: null }], 9)).toBe(m1);
    expect(photoOf(m1, 'a')).toBe('https://x/a2');
    expect(photoOf(m1, 'b')).toBeNull();
    expect(photoOf(m1, null)).toBeNull();
  });

  it('reads back what was stored; bad bytes give an empty map', () => {
    const m = { a: { url: 'https://x/a', at: 3 } };
    expect(parsePhotoMap(JSON.stringify(m))).toEqual(m);
    expect(parsePhotoMap('{"a":{"url":5}}')).toEqual({});
    expect(parsePhotoMap('not json')).toEqual({});
  });

  it('asks again when never asked or the links get old, not twice in a few minutes', () => {
    expect(photosDue(null, 0)).toBe(true);
    expect(photosDue(0, PHOTO_MIN_GAP_MS - 1, true)).toBe(false);
    expect(photosDue(0, PHOTO_MIN_GAP_MS, true)).toBe(true);
    expect(photosDue(0, PHOTO_MIN_GAP_MS)).toBe(false);
    expect(photosDue(0, PHOTO_REFRESH_MS)).toBe(true);
  });
});

describe('answers that carry photos', () => {
  it('case list: people on cases with an image field; rows without the field say nothing', () => {
    const body = {
      cases: [
        { assignments: [{ userId: 'omar', image: '/assets/demo/omar.jpg' }, { userId: 'sara', image: null }, { userId: 'old' }, { userId: null, image: 'https://x/l' }] },
      ],
    };
    expect(photosInCaseList(body, BASE)).toEqual([
      { userId: 'omar', url: `${BASE}/assets/demo/omar.jpg` },
      { userId: 'sara', url: null },
    ]);
  });

  it('room teams and the directory', () => {
    expect(photosInCaseList({ teams: [{ surgeon: { userId: 'james', image: 'https://x/j' }, anesthesia: null, assistant: { userId: null, localStaffId: 's', image: null } }] }, BASE)).toEqual([
      { userId: 'james', url: 'https://x/j' },
    ]);
    expect(photosInDirectory({ users: [{ id: 'lina', image: 'https://x/l' }, { id: 'nadia', image: null }, { id: 'tom' }] }, BASE)).toEqual([
      { userId: 'lina', url: 'https://x/l' },
      { userId: 'nadia', url: null },
    ]);
    expect(photosInDirectory(null, BASE)).toEqual([]);
  });
});
