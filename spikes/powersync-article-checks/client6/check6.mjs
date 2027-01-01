// Check 6: a row in two buckets with different column lists. The server sends both versions
// (run.mjs shows that from the raw stream); this asks the real Node SDK which one lands in the
// client table. Called by run.mjs (views phase) with PS_URL, PS_TOKEN, PS_DB_DIR and the ids to read.
import { PowerSyncDatabase, Schema, Table, column } from '@powersync/node';

const schema = new Schema({ patients: new Table({ name: column.text, ward: column.text, note: column.text }) });
const db = new PowerSyncDatabase({
  schema,
  database: { dbFilename: 'check6.db', dbLocation: process.env.PS_DB_DIR, implementation: { type: 'node:sqlite' } }
});
const connector = {
  fetchCredentials: async () => ({ endpoint: process.env.PS_URL, token: process.env.PS_TOKEN }),
  uploadData: async () => {}
};
const timeout = setTimeout(() => {
  console.log(JSON.stringify({ error: 'timed out waiting for sync' }));
  process.exit(2);
}, 60_000);
await db.connect(connector, { retryDelayMs: 1000 });
await db.waitForFirstSync();
// a resumed session: wait for the next completed checkpoint so recent changes are in
await new Promise((r) => {
  const dispose = db.registerListener({ statusChanged: (s) => s.dataFlowStatus?.downloading === false && s.lastSyncedAt && (dispose(), r()) });
  setTimeout(r, 5000);
});
const ids = (process.env.PS_IDS || 'p2').split(',');
const rows = await db.getAll(`SELECT * FROM patients WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY id`, ids);
const buckets = await db.getAll(`SELECT name, last_op FROM ps_buckets ORDER BY name`);
console.log(JSON.stringify({ rows, buckets }));
clearTimeout(timeout);
await db.disconnect();
await db.close();
process.exit(0);
