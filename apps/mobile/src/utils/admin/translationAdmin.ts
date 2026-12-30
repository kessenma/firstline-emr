// apps/mobile/src/utils/admin/translationAdmin.ts
//
// Pure parts of Admin › Translation Service on the phone (docs/features/admin-parity M5a):
// the configuration, model download progress and details the service sends in its health
// answer (since admin-api-fixes P2; live once that service is redeployed), and the sample
// phrases of the web's test card (sections/translation-service/).

export type ModelDownloadStatus = 'pending' | 'downloading' | 'completed' | 'error';

export interface ModelDownloadProgress {
  status: ModelDownloadStatus;
  progress_percent: number;
  downloaded_mb: number;
  total_mb: number;
  error: string | null;
}

export interface DownloadProgress {
  ar_en: ModelDownloadProgress;
  en_ar: ModelDownloadProgress;
}

export interface TranslationConfig {
  port: number;
  cache_max_size: number;
  cache_eviction_time_seconds: number;
}

export type Direction = 'ar-en' | 'en-ar';

/** The web's quick test phrases, per direction (text sent, label shown). A label starts with
 *  the English and has no brackets, so mixed text reads right in either direction. */
export const SAMPLE_PHRASES: Record<Direction, { text: string; label: string }[]> = {
  'ar-en': [
    { text: 'مرحبا', label: 'Hello · مرحبا' },
    { text: 'شكرا لك', label: 'Thank you · شكرا لك' },
    { text: 'كيف حالك؟', label: 'How are you · كيف حالك؟' },
  ],
  'en-ar': [
    { text: 'Hello', label: 'Hello' },
    { text: 'Thank you', label: 'Thank you' },
    { text: 'How are you?', label: 'How are you?' },
  ],
};

export function formatFileSize(mb: number): string {
  if (!Number.isFinite(mb) || mb < 0) return '0.00 MB';
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
}

/** "2 hours, 5 min" as the web says a cache lifetime. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
  if (days > 0) return hours > 0 ? `${plural(days, 'day')}, ${plural(hours, 'hour')}` : plural(days, 'day');
  if (hours > 0) return minutes > 0 ? `${plural(hours, 'hour')}, ${minutes} min` : plural(hours, 'hour');
  if (minutes > 0) return plural(minutes, 'minute');
  return `${s} second${s !== 1 ? 's' : ''}`;
}

export function configRows(config: TranslationConfig): { label: string; value: string }[] {
  return [
    { label: 'Service port', value: String(config.port) },
    { label: 'Max cache size', value: config.cache_max_size.toLocaleString('en-US') },
    { label: 'Cache lifetime', value: formatDuration(config.cache_eviction_time_seconds) },
  ];
}

const STATUS_WORDS: Record<ModelDownloadStatus, string> = {
  pending: 'Waiting',
  downloading: 'Downloading',
  completed: 'Downloaded',
  error: 'Failed',
};

export interface DownloadRow {
  key: keyof DownloadProgress;
  label: string;
  status: ModelDownloadStatus;
  statusWord: string;
  /** 0-100, for the bar while downloading. */
  percent: number;
  /** "120.00 MB / 300.00 MB", or null before anything arrived. */
  sizeText: string | null;
  error: string | null;
}

/** One row per model, in the web's order; a missing or odd entry reads as waiting. */
export function downloadRows(progress: Partial<DownloadProgress> | undefined | null): DownloadRow[] {
  const models: { key: keyof DownloadProgress; label: string }[] = [
    { key: 'ar_en', label: 'Arabic → English' },
    { key: 'en_ar', label: 'English → Arabic' },
  ];
  return models.map(({ key, label }) => {
    const p = progress?.[key];
    const status: ModelDownloadStatus =
      p && (['pending', 'downloading', 'completed', 'error'] as const).includes(p.status) ? p.status : 'pending';
    const percent = Math.min(100, Math.max(0, Math.round(Number(p?.progress_percent) || 0)));
    const downloaded = Number(p?.downloaded_mb) || 0;
    const total = Number(p?.total_mb) || 0;
    return {
      key,
      label,
      status,
      statusWord: status === 'downloading' ? `${STATUS_WORDS.downloading} ${percent}%` : STATUS_WORDS[status],
      percent: status === 'completed' ? 100 : percent,
      sizeText: downloaded > 0 ? `${formatFileSize(downloaded)} / ${formatFileSize(total)}` : null,
      error: p?.error ? String(p.error) : null,
    };
  });
}

/** True while either model is still coming down (the web then shows its note). */
export function isDownloading(progress: Partial<DownloadProgress> | undefined | null): boolean {
  return downloadRows(progress).some(row => row.status === 'downloading');
}
