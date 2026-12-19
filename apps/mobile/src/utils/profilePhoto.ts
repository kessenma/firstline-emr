// apps/mobile/src/utils/profilePhoto.ts
// The request that removes the signed-in user's profile photo: DELETE /api/user/delete-photo
// (apps/web/app/api/user/delete-photo/route.ts). The server takes the user from the token,
// so the request has no body and no user id.

export const PROFILE_PHOTO_DELETE_PATH = '/user/delete-photo';

export function profilePhotoDeleteRequest(
  apiUrl: (path: string) => string,
  token: string,
): { url: string; init: RequestInit } {
  return {
    url: apiUrl(PROFILE_PHOTO_DELETE_PATH),
    init: {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    },
  };
}
