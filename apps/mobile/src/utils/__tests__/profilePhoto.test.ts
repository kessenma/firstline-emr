import * as fs from 'fs';
import * as path from 'path';
import { PROFILE_PHOTO_DELETE_PATH, profilePhotoDeleteRequest } from '../profilePhoto';

describe('profilePhotoDeleteRequest', () => {
  it('calls DELETE /api/user/delete-photo with the token and no body', () => {
    const { url, init } = profilePhotoDeleteRequest((p) => `https://example.test/api${p}`, 't1');
    expect(url).toBe('https://example.test/api/user/delete-photo');
    expect(init.method).toBe('DELETE');
    expect(init.body).toBeUndefined();
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer t1');
  });

  it('matches a DELETE route the web app has', () => {
    const route = path.resolve(
      __dirname,
      '../../../../web/app/api',
      `.${PROFILE_PHOTO_DELETE_PATH}`,
      'route.ts',
    );
    const source = fs.readFileSync(route, 'utf8');
    expect(source).toMatch(/export async function DELETE\(/);
  });
});
