// apps/mobile/src/utils/localFileUri.ts
//
// Whether an image address is a file already on this phone (a photo a demo visitor tried,
// or the sample that ships with the app) rather than something to download.
//
// Image components show a spinner until `onLoadEnd`. For a small file on the phone that
// event can arrive before React has attached the handler, so the spinner never went away
// (seen with the demo's sample photo in the chart's grid and in the full-screen viewer).
// A file on the phone needs no spinner: callers skip it when this returns true.

export function isLocalFileUri(uri: string | null | undefined): boolean {
  if (!uri) return false;
  return uri.startsWith('file://') || uri.startsWith('/');
}
