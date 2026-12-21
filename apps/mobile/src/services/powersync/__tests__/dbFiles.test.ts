// Where the local database is deleted from: iOS Library/Documents, and on Android the
// `databases` folder op-sqlite uses (Context.getDatabasePath).

export {};

function load(os: 'android' | 'ios', dirs: { documents: string; library?: string }) {
  jest.resetModules();
  const existing = new Set<string>();
  const unlink = jest.fn(async (p: string) => {
    existing.delete(p);
  });
  jest.doMock('react-native', () => ({ Platform: { OS: os } }));
  jest.doMock('@dr.pogodin/react-native-fs', () => ({
    DocumentDirectoryPath: dirs.documents,
    LibraryDirectoryPath: dirs.library,
    exists: jest.fn(async (p: string) => existing.has(p)),
    unlink,
  }));
  const mod = require('../dbFiles') as typeof import('../dbFiles');
  return { ...mod, existing, unlink };
}

afterEach(() => {
  jest.dontMock('react-native');
  jest.dontMock('@dr.pogodin/react-native-fs');
});

describe('dbFiles', () => {
  it('finds the databases folder beside Android files', () => {
    const { androidDatabasesDir } = load('android', { documents: '/data/user/0/com.fajremr/files' });
    expect(androidDatabasesDir('/data/user/0/com.fajremr/files')).toBe('/data/user/0/com.fajremr/databases');
    expect(androidDatabasesDir('/data/user/0/com.fajremr/files/')).toBe('/data/user/0/com.fajremr/databases');
    expect(androidDatabasesDir('/var/mobile/Documents')).toBeNull();
    expect(androidDatabasesDir(undefined)).toBeNull();
  });

  it('deletes the database and its sidecars from the Android databases folder', async () => {
    const { deleteDbFiles, DB_NAME, existing } = load('android', {
      documents: '/data/user/0/com.fajremr/files',
    });
    const base = `/data/user/0/com.fajremr/databases/${DB_NAME}`;
    existing.add(base);
    existing.add(`${base}-wal`);
    await expect(deleteDbFiles(DB_NAME)).resolves.toEqual([base, `${base}-wal`]);
    expect(existing.size).toBe(0);
  });

  it('iOS keeps to Library and Documents', () => {
    const { dbFilePaths } = load('ios', { documents: '/app/Documents', library: '/app/Library' });
    const dirs = new Set(dbFilePaths('x.db').map((p) => p.slice(0, p.lastIndexOf('/'))));
    expect([...dirs]).toEqual(['/app/Library', '/app/Documents']);
  });
});
