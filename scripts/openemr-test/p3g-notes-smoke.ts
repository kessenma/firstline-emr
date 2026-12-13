// P3-G smoke check: notes, a call transcript, a surgery and a reported medicine sent to the local
// test OpenEMR through the real send job (phase 3 → P3-G "Done when"). Made-up data only; scratch
// Firstline database and the shared test OpenEMR only. Prints counts and file names (which carry
// no patient name), never note text.
//
//   cd apps/web && FHIR_CONNECTION_KEY=… DATABASE_URL=postgres://…/<scratch> \
//     bun ../../scripts/openemr-test/p3g-notes-smoke.ts [--keep] [--p3c-patients]
//
// Each run makes a new made-up patient (last name "Zzp3g …") with three finished notes (one in
// Arabic), one draft, one call transcript, one surgery and one reported medicine, then:
//   1. sends it: four documents in its OpenEMR chart (transcript labelled), the surgery and the
//      medicine on OpenEMR's own lists, the Arabic file reads back byte for byte;
//   2. sends again: no new document, nothing created;
//   3. edits one note and sends: exactly one new document, named `… v2.txt`;
//   4. sends again: still nothing new.
// --p3c-patients: only make two made-up patients for p3c-send-smoke.ts (last names "Zzp3c …",
// a problem and an allergy each) and print their ids.
// The connection row comes from .state/ (p3-connection.ts). Exits 1 when a check fails.

import { SQL } from 'bun';
import { db as appDb } from '../../apps/web/db';
import { stepJob, type JobsDb } from '../../apps/web/lib/fhir/jobs/runner';
import { defaultSteps } from '../../apps/web/lib/fhir/jobs/stepModules';
import type { JobReport, SendItemReport } from '../../apps/web/lib/fhir/jobs/types';
import { createListItems } from '../../apps/web/lib/clinical/listItems';
import { createSendJob, setSendClientFactory, connectionSystem } from '../../apps/web/lib/fhir/send/index';
import { createOpenEmrApi } from '../../apps/web/lib/fhir/remote/openemrApi';
import { openEmrHttpFor } from '../../apps/web/lib/fhir/remote/connection';
import { TRANSCRIPT_NOTICE } from '../../apps/web/lib/fhir/notes/renderText';
import type { OpenEmrFhirClient } from '../../apps/web/lib/fhir/remote/client';
import type { FhirConnection } from '../../apps/web/db/schema/dataExchange';
import { createSendClients, ensureConnection, saveTokenToState } from './p3-connection';

const db = appDb as unknown as JobsDb;
let sqlClient: SQL | null = null;
function sql(): SQL {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required (the scratch database)');
  return (sqlClient ??= new SQL(process.env.DATABASE_URL));
}

let failures = 0;
function check(ok: boolean, what: string, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
}

const run = Date.now().toString(36).replace(/\d/g, (d) => 'abcdefghij'[Number(d)]);
const ADMIN = 'amira@demo.firstline.local';
const ARABIC = 'المريضة تشكو من صداع منذ يومين مع غثيان خفيف. لا حمى. نص تجريبي لأغراض الاختبار فقط.';

async function adminId(): Promise<string> {
  const [admin]: Array<{ id: string }> = await sql()`SELECT id FROM users WHERE email = ${ADMIN}`;
  if (!admin) throw new Error('Demo admin not found; run seed-demo.ts first');
  return admin.id;
}

async function makePatient(first: string, last: string, gender: 'Female' | 'Male', dob: string, admin: string): Promise<string> {
  const [p]: Array<{ id: string }> = await sql()`INSERT INTO patients (first_name, last_name, gender, dob, city, country, language, created_by_id)
    VALUES (${first}, ${last}, ${gender}, ${`${dob}T00:00:00.000Z`}, 'Sampletown', 'Exampleland', 'Arabic', ${admin}) RETURNING id`;
  return p.id;
}

async function makeNote(patientId: string, admin: string, noteType: string, date: string, content: unknown, draft = false): Promise<string> {
  const [n]: Array<{ id: string }> = await sql()`INSERT INTO notes (patient_id, email, note_type, date, author_name, author_id, content, draft)
    VALUES (${patientId}, 'made-up@example.org', ${noteType}, ${date}, 'Dr Omar Example', ${admin}, ${JSON.stringify(content)}::json, ${draft})
    RETURNING id`;
  return n.id;
}

async function sendOnce(label: string, patientIds: string[], admin: string): Promise<JobReport> {
  const view = await createSendJob({ userId: admin, name: null }, { selection: { patientIds } }, db);
  let job = null;
  for (let i = 0; i < 200; i++) {
    const r = await stepJob(view.id, { db, steps: defaultSteps, serverUrl: 'https://firstline.example.org' });
    job = r?.job ?? null;
    if (!job || (job.status !== 'running' && job.status !== 'queued')) break;
    const paused = (job.cursor as { pausedUntil?: string } | null)?.pausedUntil;
    if (paused) await new Promise((res) => setTimeout(res, Math.max(0, Date.parse(paused) - Date.now())));
  }
  check(job?.status === 'done', `${label}: job finished`, `status ${job?.status}${job?.error ? `, ${job.error}` : ''}`);
  console.log(`  ${label} counts ${JSON.stringify(job?.counts ?? {})}`);
  return (job?.report ?? {}) as unknown as JobReport;
}

const tally = (items: SendItemReport[]) =>
  items.reduce<Record<string, number>>((acc, i) => ((acc[`${i.kind}:${i.outcome}`] = (acc[`${i.kind}:${i.outcome}`] ?? 0) + 1), acc), {});

async function loadConnection(): Promise<FhirConnection> {
  const rows = await db.query.fhirConnections.findMany({ limit: 1 });
  if (!rows[0]) throw new Error('no connection');
  return rows[0];
}

async function p3cPatients() {
  const admin = await adminId();
  const ids: string[] = [];
  for (const [first, last, gender, dob] of [
    ['Rania', `Zzp3c Haddad ${run}`, 'Female', '1984-03-12'],
    ['Karim', `Zzp3c Nasser ${run}`, 'Male', '1979-11-02'],
  ] as const) {
    const id = await makePatient(first, last, gender, dob, admin);
    await createListItems(appDb, id, [
      { kind: 'problem', text: 'Made-up hypertension', startDate: '2018-06-01' },
      { kind: 'allergy', text: 'Made-up penicillin', reaction: 'Rash' },
    ], { source: 'import' });
    ids.push(id);
  }
  console.log(ids.join(','));
}

async function main() {
  const args = process.argv.slice(2);
  await ensureConnection(sql(), ADMIN);
  if (args.includes('--p3c-patients')) return p3cPatients();

  // The real factory (send/index.ts) with the test server's certificate settings.
  setSendClientFactory(createSendClients);
  const admin = await adminId();
  const patientId = await makePatient('Salma', `Zzp3g Haddad ${run}`, 'Female', '1988-07-21', admin);
  await createListItems(appDb, patientId, [
    { kind: 'surgery', text: 'Made-up laparoscopic appendectomy', startDate: '2015-09-14' },
    { kind: 'medication', text: 'Made-up paracetamol 500 mg', doseText: '1 tablet when needed', startDate: '2026-11-01' },
  ], { source: 'import' });
  const soap = await makeNote(patientId, admin, 'subjective', '2026-12-01T09:00:00.000Z', {
    subjective: 'Made-up: cough for three days.', objective: 'Made-up: chest clear.', assessment: 'Made-up: viral cough.', plan: 'Made-up: fluids, rest.',
  });
  const arabic = await makeNote(patientId, admin, 'blank', '2026-12-02T10:30:00.000Z', { noteField: ARABIC });
  const triage = await makeNote(patientId, admin, 'triage', '2026-12-03T08:15:00.000Z', { triageDetails: 'Made-up: walked in, stable.' });
  const call = await makeNote(patientId, admin, 'patient_call', '2026-12-04T15:00:00.000Z', {
    callStartedAt: '2026-12-04T15:00:00.000Z', durationSeconds: 182, doctorLocale: 'en-US', patientLocale: 'ar-JO', mode: 'post_call',
    engine: 'made-up engine', languageSupported: true,
    segments: [
      { speaker: 'doctor', text: 'Made-up: how is the headache today?', startMs: 0 },
      { speaker: 'patient', text: 'Made-up: a little better, thank you.', startMs: 5200 },
    ],
  });
  await makeNote(patientId, admin, 'subjective', '2026-12-05T09:00:00.000Z', { subjective: 'Made-up draft' }, true);
  const noteIds = [soap, arabic, triage, call];
  const ownNames = (names: string[]) => names.filter((n) => noteIds.some((id) => n.includes(` ${id.replace(/-/g, '').slice(0, 8)} `)));

  // Clients for checking OpenEMR, built from the row each time: every send rotates the refresh
  // token (V6), so a client made before a send holds a replaced one.
  const oe = async () => {
    const connection = await loadConnection();
    const clients = await createSendClients(connection);
    const http = openEmrHttpFor(connection, clients.fhir as OpenEmrFhirClient);
    return { connection, fhir: clients.fhir, http, api: createOpenEmrApi(http) };
  };
  const system = connectionSystem(await loadConnection());

  // 1. First send
  const first = await sendOnce('first send', [patientId], admin);
  const items = first.send?.[0]?.items ?? [];
  console.log(`  outcomes ${JSON.stringify(tally(items))}`);
  for (const i of items.filter((x) => x.outcome === 'refused' || x.outcome === 'failed' || x.outcome === 'not_sent')) console.log(`  ${i.kind} ${i.outcome}: ${i.reason}`);
  const [link]: Array<{ external_id: string; external_alt_id: string | null }> = await sql()`SELECT external_id, external_alt_id FROM external_identifiers
    WHERE local_id = ${patientId} AND system = ${system} AND resource_type = 'Patient'`;
  check(!!link?.external_alt_id, 'patient link keeps OpenEMR\'s numeric id from the create answer', link?.external_alt_id ? `pid ${link.external_alt_id}` : 'missing');
  let { api, http, fhir } = await oe();
  const pid = link?.external_alt_id ?? (await api.patientNumericId(link.external_id));
  console.log(`  OpenEMR patient: pid ${pid}, uuid ${link?.external_id}`);

  const docs1 = await api.listDocuments(pid, 'medical_record');
  const names1 = ownNames(docs1.map((d) => d.filename));
  console.log(`  documents: ${names1.join(' | ')}`);
  check(names1.length === 4, 'four documents in the chart (three notes and the transcript; no draft)', `${names1.length}`);
  check(names1.filter((n) => n.startsWith('Firstline transcript ')).length === 1, 'the transcript is labelled in its file name');
  check(names1.every((n) => !n.includes('Salma') && !n.includes('Haddad')), 'file names carry no patient name');

  // Read two files back through OpenEMR's own API (the bytes its chart viewer shows).
  const download = async (name: string): Promise<Uint8Array> => {
    const d = docs1.find((x) => x.filename === name)!;
    const res = await http.request('GET', `patient/${pid}/document/${d.id}`, { headers: { Accept: '*/*' } });
    return new Uint8Array(await new Response(res.body).arrayBuffer());
  };
  const transcriptName = names1.find((n) => n.startsWith('Firstline transcript '));
  if (transcriptName) {
    const text = new TextDecoder().decode(await download(transcriptName));
    check(text.split('\n')[0] === TRANSCRIPT_NOTICE, 'the transcript\'s first line says it is an unreviewed machine transcript');
  }
  const arabicName = names1.find((n) => n.includes(` ${arabic.replace(/-/g, '').slice(0, 8)} `));
  if (arabicName) {
    const bytes = await download(arabicName);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    check(text.includes(ARABIC), 'the Arabic note comes back from OpenEMR as the same UTF-8 text', `${bytes.length} bytes`);
  }
  const surgeries = await api.listSurgeries(pid);
  check(surgeries.length === 1 && surgeries[0].begdate === '2015-09-14 00:00:00', 'the surgery is on OpenEMR\'s surgery list with its date', `${surgeries.length}`);
  const medsRes = await http.request('GET', `patient/${pid}/medication`, { headers: { Accept: 'application/json' } });
  const meds = (await medsRes.json<unknown[]>()) ?? [];
  check(Array.isArray(meds) && meds.length === 1, 'the reported medicine is on OpenEMR\'s medication list (not a prescription)', `${Array.isArray(meds) ? meds.length : 'n/a'}`);
  const rx = await fhir.searchByPatient('MedicationRequest', link.external_id);
  console.log(`  FHIR MedicationRequest for the patient: ${(rx.entry ?? []).length} (the medication list entry, V3)`);
  const [linkCounts]: Array<{ notes: number; surgeries: number; meds: number }> = await sql()`SELECT
      count(*) FILTER (WHERE resource_type = 'DocumentReference')::int AS notes,
      count(*) FILTER (WHERE resource_type = 'Procedure')::int AS surgeries,
      count(*) FILTER (WHERE resource_type = 'MedicationRequest')::int AS meds
    FROM external_identifiers WHERE system = ${system} AND external_id NOT LIKE 'pending:%'
      AND local_id IN (SELECT id FROM notes WHERE patient_id = ${patientId} UNION SELECT id FROM patient_list_items WHERE patient_id = ${patientId})`;
  check(linkCounts.notes === 4 && linkCounts.surgeries === 1 && linkCounts.meds === 1, 'links stored for 4 notes, 1 surgery, 1 medicine', JSON.stringify(linkCounts));

  // 2. Send again
  const second = await sendOnce('second send', [patientId], admin);
  const items2 = second.send?.[0]?.items ?? [];
  ({ api } = await oe());
  console.log(`  outcomes ${JSON.stringify(tally(items2))}`);
  const names2 = ownNames((await api.listDocuments(pid, 'medical_record')).map((d) => d.filename));
  check(names2.length === 4, 'sending again adds no document', `${names2.length}`);
  check(!items2.some((i) => i.outcome === 'created' || i.outcome === 'updated'), 'the second send created and updated nothing');
  check((await api.listSurgeries(pid)).length === 1, 'still one surgery');

  // 3. Edit one note, send
  await sql()`UPDATE notes SET content = ${JSON.stringify({ triageDetails: 'Made-up: walked in, stable. Edited: blood pressure rechecked.' })}::json,
    updated_at = now() WHERE id = ${triage}`;
  const third = await sendOnce('send after editing one note', [patientId], admin);
  const items3 = third.send?.[0]?.items ?? [];
  ({ api } = await oe());
  console.log(`  outcomes ${JSON.stringify(tally(items3))}`);
  const names3 = ownNames((await api.listDocuments(pid, 'medical_record')).map((d) => d.filename));
  const added = names3.filter((n) => !names2.includes(n));
  check(added.length === 1 && / v2\.txt$/.test(added[0]) && added[0].includes(` ${triage.replace(/-/g, '').slice(0, 8)} `), 'editing one note adds exactly one v2', added.join(' | '));
  check(items3.filter((i) => i.kind === 'note' && i.outcome === 'updated').length === 1, 'the report shows one note updated');

  // 4. Send again
  await sendOnce('fourth send', [patientId], admin);
  ({ api } = await oe());
  const names4 = ownNames((await api.listDocuments(pid, 'medical_record')).map((d) => d.filename));
  check(names4.length === 5, 'and sending again adds none', `${names4.length}`);

  console.log(`  patient for screenshots: last name "Zzp3g Haddad ${run}", OpenEMR pid ${pid}`);
}

main()
  .catch((err) => {
    failures++;
    console.error(`p3g-notes-smoke failed: ${(err as Error)?.message ?? 'error'}`);
  })
  .finally(async () => {
    try {
      if (sqlClient) await saveTokenToState(sqlClient);
      await sqlClient?.close();
      const { getPool } = await import('../../apps/web/db/connection');
      await getPool().end();
    } catch {
      // closing only
    }
    if (!process.argv.includes('--p3c-patients')) console.log(failures ? `\n${failures} check(s) failed` : '\nALL PASSED');
    process.exit(failures ? 1 : 0);
  });
