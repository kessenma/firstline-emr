import { BACKUP_CODES_FILE_NAME } from '@firstline/shared/2fa';
import { SAVED_TO_DOWNLOADS, saveBackupCodesFile, tempFilePath, type SaveFileDeps } from '../backupCodesFile';

const CODES = ['ABCDE-FGHJK', 'KMNPQ-RSTUV'];

function fakeDeps(platform: string, fail: Partial<Record<'write' | 'share' | 'downloads', boolean>> = {}) {
  const calls: string[] = [];
  const files = new Map<string, string>();
  const deps: SaveFileDeps = {
    platform,
    tempDir: '/tmp/app/',
    writeFile: async (path, text) => {
      calls.push(`write ${path}`);
      if (fail.write) throw new Error('disk');
      files.set(path, text);
    },
    removeFile: async (path) => {
      calls.push(`remove ${path}`);
      files.delete(path);
    },
    shareFile: async (path) => {
      calls.push(`shareFile ${path}`);
      if (fail.share) throw new Error('no sheet');
    },
    saveToDownloads: async (path, name) => {
      calls.push(`downloads ${path} ${name}`);
      if (fail.downloads) throw new Error('old android');
    },
    shareText: async (text) => {
      calls.push(`shareText ${text.split('\n').length} lines`);
    },
  };
  return { deps, calls, files };
}

describe('saveBackupCodesFile (D11)', () => {
  it('iPhone: the share sheet gets a .txt file (Save to Files), removed afterwards', async () => {
    const { deps, calls, files } = fakeDeps('ios');
    let written = '';
    const write = deps.writeFile;
    deps.writeFile = async (p, t) => {
      written = t;
      await write(p, t);
    };
    expect(await saveBackupCodesFile(CODES, 'ana@example.org', deps)).toBe('shared');
    const path = `/tmp/app/${BACKUP_CODES_FILE_NAME}`;
    expect(calls).toEqual([`write ${path}`, `shareFile ${path}`, `remove ${path}`]);
    expect(files.size).toBe(0);
    expect(written).toContain('ABCDE-FGHJK\nKMNPQ-RSTUV');
    expect(written).toContain('ana@example.org');
  });

  it('Android: a copy in Downloads', async () => {
    const { deps, calls } = fakeDeps('android');
    expect(await saveBackupCodesFile(CODES, undefined, deps)).toBe('downloads');
    expect(calls[1]).toBe(`downloads /tmp/app/${BACKUP_CODES_FILE_NAME} ${BACKUP_CODES_FILE_NAME}`);
    expect(SAVED_TO_DOWNLOADS).toBe(`Saved to Downloads as ${BACKUP_CODES_FILE_NAME}.`);
  });

  it('falls back to sharing the text', async () => {
    const old = fakeDeps('android', { downloads: true });
    expect(await saveBackupCodesFile(CODES, undefined, old.deps)).toBe('text');
    expect(old.calls).toContain('shareText 6 lines');
    expect(old.calls[old.calls.length - 1]).toMatch(/^remove /);

    const noDisk = fakeDeps('ios', { write: true });
    expect(await saveBackupCodesFile(CODES, undefined, noDisk.deps)).toBe('text');
    expect(noDisk.calls.some((c) => c.startsWith('remove'))).toBe(false);
  });

  it('builds the path without a double slash', () => {
    expect(tempFilePath('/tmp/x/')).toBe(`/tmp/x/${BACKUP_CODES_FILE_NAME}`);
    expect(tempFilePath('/tmp/x')).toBe(`/tmp/x/${BACKUP_CODES_FILE_NAME}`);
  });
});
