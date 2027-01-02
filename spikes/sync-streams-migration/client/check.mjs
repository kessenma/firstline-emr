// The real Node SDK against one pss service. Used by run.mjs (shapes phase).
//   MODE=rows    connect, wait for the first full sync, print the probe rows and ps_buckets.
//   MODE=write   connect, sync, go offline, write a row locally (it waits in ps_crud), exit.
//   MODE=resume  connect again (same database file); the upload goes straight into Postgres
//                through psql (standing in for the web API); wait until ps_crud is empty and a
//                checkpoint has landed; print the row, the queue and how many ops came down.
// Env: PS_URL, PS_TOKEN, PS_DB_DIR, PS_DB_FILE, PS_ROW (id for write/resume), PG_URL.
import { PowerSyncDatabase, Schema, Table, column } from '@powersync/node';
import { execFileSync } from 'node:child_process';

const schema = new Schema({
  pss_probe: new Table({ a: column.text, b: column.text, c: column.text }),
  pss_probe2: new Table({ a: column.text, b: column.text, c: column.text }),
});
const db = new PowerSyncDatabase({
  schema,
  database: { dbFilename: process.env.PS_DB_FILE ?? 'client.db', dbLocation: process.env.PS_DB_DIR, implementation: { type: 'node:sqlite' } },
});
const uploaded = [];
const connector = {
  fetchCredentials: async () => ({ endpoint: process.env.PS_URL, token: process.env.PS_TOKEN }),
  uploadData: async (database) => {
    const batch = await database.getCrudBatch(100);
    if (!batch) return;
    for (const op of batch.crud) {
      if (op.op === 'PUT') {
        const d = op.opData ?? {};
        execFileSync('psql', ['-X', '-q', process.env.PG_URL, '-c',
          `insert into ${op.table} (id, a, b, c) values ('${op.id}', ${lit(d.a)}, ${lit(d.b)}, ${lit(d.c)}) on conflict (id) do update set a = excluded.a, b = excluded.b, c = excluded.c`]);
      }
      uploaded.push(`${op.op} ${op.table} ${op.id}`);
    }
    await batch.complete();
  },
};
const lit = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const timeout = setTimeout(() => {
  console.log(JSON.stringify({ error: 'timed out' }));
  process.exit(2);
}, 120_000);

const settled = () =>
  new Promise((resolve) => {
    const check = async () => {
      const s = db.currentStatus;
      const crud = (await db.getAll('SELECT count(*) AS n FROM ps_crud'))[0].n;
      if (crud === 0 && s.hasSynced && !s.dataFlowStatus?.downloading && !s.dataFlowStatus?.uploading) return true;
      return false;
    };
    const tick = async () => ((await check()) ? resolve() : setTimeout(tick, 500));
    setTimeout(tick, 1500);
  });

const mode = process.env.MODE ?? 'rows';
if (mode === 'rows') {
  await db.connect(connector, { retryDelayMs: 1000 });
  await db.waitForFirstSync();
  await settled();
  const rows = await db.getAll('SELECT * FROM pss_probe UNION ALL SELECT * FROM pss_probe2 ORDER BY id');
  const buckets = await db.getAll('SELECT name, last_op FROM ps_buckets ORDER BY name');
  console.log(JSON.stringify({ rows, buckets }));
} else if (mode === 'write') {
  await db.connect(connector, { retryDelayMs: 1000 });
  await db.waitForFirstSync();
  await db.disconnect();
  await db.execute('INSERT INTO pss_probe (id, a, b, c) VALUES (?, ?, ?, ?)', [process.env.PS_ROW, 'written offline', 'b', 'c']);
  const crud = await db.getAll('SELECT count(*) AS n FROM ps_crud');
  const ops = await db.getAll('SELECT count(*) AS n FROM ps_oplog');
  console.log(JSON.stringify({ queued: crud[0].n, oplog_before: ops[0].n, buckets: await db.getAll('SELECT name FROM ps_buckets ORDER BY name') }));
} else {
  const before = await db.getAll('SELECT * FROM pss_probe WHERE id = ?', [process.env.PS_ROW]);
  await db.connect(connector, { retryDelayMs: 1000 });
  await settled();
  const after = await db.getAll('SELECT * FROM pss_probe WHERE id = ?', [process.env.PS_ROW]);
  const crud = await db.getAll('SELECT count(*) AS n FROM ps_crud');
  const buckets = await db.getAll('SELECT name, last_op FROM ps_buckets ORDER BY name');
  const server = execFileSync('psql', ['-X', '-At', process.env.PG_URL, '-c', `select a from pss_probe where id = '${process.env.PS_ROW}'`], { encoding: 'utf8' }).trim();
  console.log(JSON.stringify({ local_before_connect: before, local_after: after, queue_after: crud[0].n, uploaded, server_has: server, buckets }));
}
clearTimeout(timeout);
await db.disconnect();
await db.close();
process.exit(0);
