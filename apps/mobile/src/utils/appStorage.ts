// apps/mobile/src/utils/appStorage.ts
//
// What the sign-out sheet says about storage: how much this app's data takes on the phone
// (the local database, which holds the media cache, plus cached files and call recordings)
// next to the phone's total and free space, as one short line and a small bar.
// Pure; the measuring is services/appStorage.ts.

export interface PhoneStorage {
  /** The local patient database (and its media cache rows). */
  databaseBytes: number;
  /** Cached files, call recordings and photos waiting to upload. */
  filesBytes: number;
  /** The phone's free space. */
  freeBytes: number;
  /** The phone's whole capacity. */
  totalBytes: number;
}

const KB = 1024;
const MB = KB * 1024;
const GB = MB * 1024;

/** "240 MB", "1.3 GB", "12 GB", "<1 MB". */
export function formatStorage(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < MB) return '<1 MB';
  if (bytes < GB) return `${Math.round(bytes / MB)} MB`;
  const gb = bytes / GB;
  return gb < 10 ? `${gb.toFixed(1)} GB` : `${Math.round(gb)} GB`;
}

export function appBytes(s: PhoneStorage): number {
  return Math.max(0, s.databaseBytes) + Math.max(0, s.filesBytes);
}

/** Smallest share drawn for the app, so a few MB on a large phone still shows. */
export const MIN_APP_SHARE = 0.015;

/**
 * The bar's three parts as shares of the phone (they add up to 1): this app, everything
 * else, free. The app's part is never thinner than MIN_APP_SHARE when it holds anything.
 */
export function storageShares(s: PhoneStorage): { app: number; other: number; free: number } {
  const total = Math.max(s.totalBytes, 1);
  const free = Math.min(Math.max(s.freeBytes, 0), total) / total;
  const used = 1 - free;
  let app = Math.min(appBytes(s) / total, used);
  if (appBytes(s) > 0 && app < MIN_APP_SHARE) app = Math.min(MIN_APP_SHARE, used);
  return { app, other: Math.max(0, used - app), free };
}

/** The sheet's lines: "Firstline uses 240 MB" and "31 GB free of 128 GB". */
export function storageLines(s: PhoneStorage): { app: string; phone: string; detail: string } {
  return {
    app: `This app uses ${formatStorage(appBytes(s))}`,
    phone: `${formatStorage(s.freeBytes)} free of ${formatStorage(s.totalBytes)}`,
    detail: `Patient data ${formatStorage(s.databaseBytes)}, files and recordings ${formatStorage(s.filesBytes)}`,
  };
}

/** Accessibility label for the whole block. */
export function storageAccessibilityLabel(s: PhoneStorage): string {
  const l = storageLines(s);
  return `${l.app}. ${l.detail}. Phone: ${l.phone}.`;
}
