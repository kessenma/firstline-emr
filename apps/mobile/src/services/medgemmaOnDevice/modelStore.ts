// apps/mobile/src/services/medgemmaOnDevice/modelStore.ts
//
// The model file on this phone (docs/features/medgemma/on-device-d1.md): where it lives (the app's
// own folder, out of backups), Import from Files (copied and hashed in one pass natively, then
// compared with the approved fingerprint and deleted if it isn't the approved file, OD9), the
// HAI-DEF NOTICE file next to it, and Remove. A small `model.json` beside the file remembers the
// checked fingerprint, so the 5.6 GB file isn't hashed again on every start.

import { exists, readFile, stat, unlink, writeFile } from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, pick, releaseSecureAccess, types } from '@react-native-documents/picker';
import { MEDGEMMA_ON_DEVICE_MODEL, haiDefNoticeFile, isApprovedModelSha256 } from '@firstline/shared/medgemma';
import { deviceBridge } from './deviceBridge';

export interface ModelRecord {
  sha256: string;
  bytes: number;
  checkedAt: string;
  /** How long the check took, for the record. */
  hashMs: number;
}

export type ModelStatus =
  | { state: 'missing'; dir: string }
  | { state: 'unchecked'; dir: string; path: string }
  | { state: 'ready'; dir: string; path: string; record: ModelRecord };

async function paths() {
  const dir = await deviceBridge.modelDir();
  return {
    dir,
    model: `${dir}/${MEDGEMMA_ON_DEVICE_MODEL.file}`,
    record: `${dir}/model.json`,
    notice: `${dir}/NOTICE.txt`,
  };
}

async function readRecord(path: string): Promise<ModelRecord | null> {
  try {
    if (!(await exists(path))) return null;
    const r = JSON.parse(await readFile(path, 'utf8')) as ModelRecord;
    return typeof r?.sha256 === 'string' ? r : null;
  } catch {
    return null;
  }
}

/** Where the model stands, without reading the big file (size and the remembered check). */
export async function modelStatus(): Promise<ModelStatus> {
  const p = await paths();
  if (!(await exists(p.model))) return { state: 'missing', dir: p.dir };
  const record = await readRecord(p.record);
  const size = Number((await stat(p.model)).size);
  if (record && isApprovedModelSha256(record.sha256) && record.bytes === size) {
    return { state: 'ready', dir: p.dir, path: p.model, record };
  }
  return { state: 'unchecked', dir: p.dir, path: p.model };
}

async function keep(p: Awaited<ReturnType<typeof paths>>, sha256: string, bytes: number, hashMs: number): Promise<ModelRecord> {
  const record: ModelRecord = { sha256, bytes, checkedAt: new Date().toISOString(), hashMs: Math.round(hashMs) };
  await writeFile(p.record, JSON.stringify(record), 'utf8');
  await writeFile(p.notice, haiDefNoticeFile(), 'utf8');
  await deviceBridge.excludeFromBackup(p.model).catch(() => undefined);
  return record;
}

async function removeAll(p: Awaited<ReturnType<typeof paths>>): Promise<void> {
  for (const f of [p.model, p.record, p.notice, `${p.model}.part`]) {
    if (await exists(f)) await unlink(f).catch(() => undefined);
  }
}

export type CheckResult = { ok: true; record: ModelRecord } | { ok: false; why: 'wrong_file' };

/** Hashes a file already in the folder (copied by a person or by the test tools). */
export async function checkModel(): Promise<CheckResult> {
  const p = await paths();
  const h = await deviceBridge.hashFile(p.model);
  if (!isApprovedModelSha256(h.sha256)) {
    await removeAll(p);
    return { ok: false, why: 'wrong_file' };
  }
  // Awaited on its own line: an `await` inside the object literal came back as `{}` in a minified
  // Hermes release bundle (spikes/medgemma-on-device-d1/README.md).
  const record = await keep(p, h.sha256.toLowerCase(), h.bytes, h.ms);
  return { ok: true, record };
}

export type ImportResult = CheckResult | { ok: false; why: 'cancelled' };

/** Import from Files: pick, copy in while hashing, keep only the approved file. */
export async function importFromFiles(): Promise<ImportResult> {
  let uri: string;
  try {
    const [file] = await pick({ type: [types.allFiles], mode: 'open' });
    if (!file?.uri) return { ok: false, why: 'cancelled' };
    uri = file.uri;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) return { ok: false, why: 'cancelled' };
    throw err;
  }
  const p = await paths();
  try {
    const h = await deviceBridge.importFile(uri, p.model);
    if (!isApprovedModelSha256(h.sha256)) {
      await removeAll(p);
      return { ok: false, why: 'wrong_file' };
    }
    const record = await keep(p, h.sha256.toLowerCase(), h.bytes, h.ms);
    return { ok: true, record };
  } finally {
    await releaseSecureAccess([uri]).catch(() => undefined);
  }
}

/** Remove from this phone: the file, its record and the notice. */
export async function removeModel(): Promise<void> {
  await removeAll(await paths());
}
