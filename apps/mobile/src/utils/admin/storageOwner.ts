// apps/mobile/src/utils/admin/storageOwner.ts
//
// Media Storage on the phone: who a stored file belongs to. The listing carries the file's
// category and scope in its metadata; GET /api/admin/GET/image-storage/owner turns them into
// a display-ready answer (title and label/value lines), as on the web. Only licence files send
// their key too (old licence keys carry no user id); every other category asks once per owner.

import { STORAGE_CATEGORIES, type StorageImage, type StorageOwnerDetails } from '@firstline/shared/admin';

export interface OwnerLookup {
  categoryId: string;
  scopeId?: string;
  key?: string;
}

/** What to ask for a file, or null when its listing names no category. */
export function ownerLookup(image: Pick<StorageImage, 'key' | 'metadata'>): OwnerLookup | null {
  const categoryId = image.metadata?.categoryId;
  if (!categoryId) return null;
  const scopeId = image.metadata?.scopeId || undefined;
  return {
    categoryId,
    ...(scopeId ? { scopeId } : {}),
    ...(categoryId === 'medical-licenses' ? { key: image.key } : {}),
  };
}

/** One cache key per owner (per file for licences), so ten files of one patient ask once. */
export function ownerCacheKey(lookup: OwnerLookup): string {
  return `${lookup.categoryId}:${lookup.scopeId ?? ''}:${lookup.key ?? ''}`;
}

/** The owner's kind in words, from the answer or, before it, from the category. */
export function ownerKindWord(categoryId: string | undefined, details?: StorageOwnerDetails | null): string {
  const kind = details?.kind ?? STORAGE_CATEGORIES.find(c => c.id === categoryId)?.ownerKind ?? 'system';
  switch (kind) {
    case 'patient':
      return 'Patient';
    case 'staff':
      return 'Staff';
    case 'unknown':
      return 'Not found';
    default:
      return 'System file';
  }
}
