// Runs the checks V1–V18 from docs/features/openemr-compatibility/fhir-mapping.md against the
// local test OpenEMR, prints a results table, writes it to .state/verify-results.{json,md}, and
// captures a bulk export of the seeded (made-up) patients as an NDJSON fixture.
//
// Each run writes its own test patients (public id FLV-<run>), so leftovers from an earlier run
// never make it fail. Error bodies are summarised by shape; only made-up data is ever sent.
// Usage: bun scripts/openemr-test/verify.ts [--no-fixture]
import { writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  API, FHIR, IMAGE_VERSION, STATE_DIR, backendToken, bulkExport, db, errorShape, http, readState, refreshUserToken, rows, sqlString,
  today, userToken, writeFixture, writeState, type Clients, type Res, type UserToken,
} from './lib';
import { authorizationCodeSignIn } from './register-clients';
import { NOTE_PATH } from './seed';

type Row = { id: string; question: string; result: string; ok: boolean };
const results: Row[] = [];
const run = Date.now().toString(36);

function record(id: string, question: string, result: string, ok = true) {
  results.push({ id, question, result, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${id}: ${result}`);
}

const FHIR_JSON = { 'Content-Type': 'application/fhir+json', Accept: 'application/fhir+json' };

async function fhirPost(token: string, type: string, body: any) {
  return http('POST', `${FHIR}/${type}`, { token, body: { resourceType: type, ...body }, headers: FHIR_JSON });
}
async function fhirPut(token: string, type: string, id: string, body: any, extra: Record<string, string> = {}) {
  return http('PUT', `${FHIR}/${type}/${id}`, { token, body: { resourceType: type, id, ...body }, headers: { ...FHIR_JSON, ...extra } });
}
async function fhirGet(token: string, path: string) {
  return http('GET', `${FHIR}/${path}`, { token, headers: { Accept: 'application/fhir+json' } });
}
/** Id of a created resource: body id, or the Location header. */
function createdId(r: Res): string | undefined {
  if (!okStatus(r)) return undefined;
  if (r.json?.resourceType && r.json?.id) return r.json.id;
  // OpenEMR answers some FHIR creates with its own record ({id, uuid} or {eid, euuid, ...}).
  for (const k of ['uuid', 'euuid', 'puuid']) if (typeof r.json?.[k] === 'string') return r.json[k];
  const loc = r.headers.get('location') ?? '';
  const m = loc.match(/\/([0-9a-f-]{36})(?:\/_history\/\d+)?$/);
  return m?.[1];
}
function okStatus(r: Res) {
  return r.status >= 200 && r.status < 300;
}
function short(r: Res) {
  return okStatus(r) ? `${r.status}` : `${r.status} ${errorShape(r)}`;
}
/** What a create answered with: a FHIR resource, or OpenEMR's own record keys. */
function bodyKind(r: Res): string {
  if (!okStatus(r)) return '';
  if (r.json?.resourceType) return `FHIR ${r.json.resourceType}`;
  if (r.json && typeof r.json === 'object') return `{${Object.keys(r.json).slice(0, 3).join(',')}${Object.keys(r.json).length > 3 ? ',…' : ''}}`;
  return r.text ? 'text' : 'empty';
}
/** Human-readable error message from a refusal (OperationOutcome diagnostics or validation keys). */
function message(r: Res): string {
  const j = r.json;
  if (j?.resourceType === 'OperationOutcome') return (j.issue ?? []).map((i: any) => String(i.diagnostics ?? i.details?.text ?? i.code).replace(/\s*\(incident [0-9a-f]+\)/, '')).join(' | ');
  if (j?.validationErrors) return JSON.stringify(j.validationErrors);
  if (j?.message) return String(j.message);
  if (j?.error) return `${j.error}${j.error_description ? `: ${j.error_description}` : ''}`;
  return r.text.slice(0, 160);
}

const patientBody = (family: string, extra: any = {}) => ({
  identifier: [{ system: 'urn:firstline:test:mrn', value: `FLV-${run}-${family}` }],
  name: [{ use: 'official', family, given: ['Verify'] }],
  gender: 'female',
  birthDate: '1991-02-03',
  ...extra,
});

async function main() {
  const user = await userToken();
  const clients = readState<Clients>('clients')!;
  const seed = readState<any>('seed');
  const seededPid1 = seed?.seeded?.['FLT-0001'];

  // ---------- V1 create and update ----------
  const v1: string[] = [];
  // OpenEMR reads only a name with use "official"; check what happens without it.
  const noUse = await fhirPost(user, 'Patient', { ...patientBody('Nouse'), name: [{ family: 'Nouse', given: ['Verify'] }] });
  v1.push(`Patient without name.use: ${short(noUse)}${okStatus(noUse) ? '' : ` ("${message(noUse).slice(0, 90)}")`}`);
  const pat = await fhirPost(user, 'Patient', patientBody('Runpatient'));
  const pid = createdId(pat);
  if (!pid) throw new Error(`Patient create failed: ${short(pat)} ${message(pat)}`);
  const patRead = await fhirGet(user, `Patient/${pid}`);
  const patPut = await fhirPut(user, 'Patient', pid, { ...patientBody('Runpatient'), telecom: [{ system: 'phone', value: '+10000000000' }] });
  v1.push(`Patient create ${pat.status} → ${bodyKind(pat)}, update ${short(patPut)}`);
  const subject = { reference: `Patient/${pid}` };
  const vPidEarly = db(`SELECT pid FROM patient_data WHERE uuid = UNHEX(REPLACE(${sqlString(pid)}, '-', ''))`)[0]?.[0];

  const condBody = (extra: any = {}) => ({
    subject,
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'problem-list-item' }] }],
    code: { text: 'Made-up chronic cough' },
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
    onsetDateTime: '2024-05-06',
    ...extra,
  });
  const cond = await fhirPost(user, 'Condition', condBody());
  const condId = createdId(cond);
  const condPut = condId ? await fhirPut(user, 'Condition', condId, condBody({ note: [{ text: 'updated' }] })) : null;
  v1.push(`Condition create ${short(cond)}${okStatus(cond) ? ` → ${bodyKind(cond)}` : ''}, update ${condPut ? short(condPut) : 'n/a'}`);

  const allergyBody = (extra: any = {}) => ({
    patient: subject,
    code: { text: 'Made-up dust allergy' },
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
    verificationStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-verification', code: 'confirmed' }] },
    reaction: [{ manifestation: [{ text: 'sneezing' }], severity: 'mild' }],
    ...extra,
  });
  const al = await fhirPost(user, 'AllergyIntolerance', allergyBody());
  const alId = createdId(al);
  const alPut = alId ? await fhirPut(user, 'AllergyIntolerance', alId, allergyBody({ note: [{ text: 'updated' }] })) : null;
  v1.push(`AllergyIntolerance create ${short(al)}${okStatus(al) ? ` → ${bodyKind(al)}` : ''}, update ${alPut ? short(alPut) : 'n/a'}`);

  const medBody = (extra: any = {}) => ({
    status: 'active', intent: 'order', subject,
    medicationCodeableConcept: { text: 'Made-up lisinopril 10 mg' },
    authoredOn: '2026-12-01',
    ...extra,
  });
  const med = await fhirPost(user, 'MedicationRequest', medBody());
  const medId = createdId(med);
  const medPut = medId ? await fhirPut(user, 'MedicationRequest', medId, medBody({ dosageInstruction: [{ text: 'once daily' }] })) : null;
  v1.push(`MedicationRequest create ${short(med)}${okStatus(med) ? ` → ${bodyKind(med)}` : ''}, update ${medPut ? short(medPut) : 'n/a'}`);

  const proc = await fhirPost(user, 'Procedure', { status: 'completed', subject, code: { text: 'Made-up tonsillectomy' }, performedDateTime: '2001-01-01' });
  v1.push(`Procedure create ${short(proc)} ("${message(proc).slice(0, 60)}")`);

  const encBody = (extra: any = {}) => ({
    status: 'finished',
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    type: [{ text: 'Office Visit' }],
    subject,
    period: { start: '2026-12-01T10:00:00Z', end: '2026-12-01T10:30:00Z' },
    ...extra,
  });
  const enc = await fhirPost(user, 'Encounter', encBody());
  const encId = createdId(enc);
  const encPut = encId ? await fhirPut(user, 'Encounter', encId, encBody({ reasonCode: [{ text: 'made-up check' }] })) : null;
  v1.push(`Encounter create ${short(enc)}${okStatus(enc) ? ` → ${bodyKind(enc)}` : ''}${enc.status >= 300 ? ` ("${message(enc).slice(0, 80)}")` : ''}, update ${encPut ? short(encPut) : 'n/a'}`);

  const vitalBody = (value: number, withEncounter: boolean) => ({
    status: 'final',
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
    code: { coding: [{ system: 'http://loinc.org', code: '8867-4', display: 'Heart rate' }] },
    subject,
    ...(withEncounter && encId ? { encounter: { reference: `Encounter/${encId}` } } : {}),
    effectiveDateTime: '2026-12-01T10:05:00Z',
    valueQuantity: { value, unit: '/min', system: 'http://unitsofmeasure.org', code: '/min' },
  });
  const vit = await fhirPost(user, 'Observation', vitalBody(71, true));
  const vitId = createdId(vit);
  const vitPut = vitId ? await fhirPut(user, 'Observation', vitId, vitalBody(74, true)) : null;
  const vitNoEnc = await fhirPost(user, 'Observation', vitalBody(70, false));
  v1.push(`vitals Observation create ${short(vit)}${okStatus(vit) ? ` → ${bodyKind(vit)}` : ''}${vit.status >= 300 ? ` ("${message(vit).slice(0, 80)}")` : ''}, update ${vitPut ? short(vitPut) : 'n/a'}; without an encounter ${short(vitNoEnc)}`);
  const v1ok = [pat, cond, al, med, enc, vit].every(okStatus) && !okStatus(proc);
  record('V1', 'Create and update per resource', v1.join('; '), true);

  // ---------- V2 Condition dates ----------
  const noOnset = await fhirPost(user, 'Condition', condBody({ onsetDateTime: undefined, code: { text: 'Made-up no-onset problem' } }));
  const yearOnly = await fhirPost(user, 'Condition', condBody({ onsetDateTime: '2020', code: { text: 'Made-up year-only problem' } }));
  const monthOnly = await fhirPost(user, 'Condition', condBody({ onsetDateTime: '2020-05', code: { text: 'Made-up month-only problem' } }));
  record('V2', 'Condition without onset / year-only',
    `no onsetDateTime: ${short(noOnset)}${okStatus(noOnset) ? ' (accepted)' : ` ("${message(noOnset).slice(0, 80)}")`}; ` +
    `year-only "2020": ${short(yearOnly)}${okStatus(yearOnly) ? ' (accepted)' : ` ("${message(yearOnly).slice(0, 80)}")`}; ` +
    `"2020-05": ${short(monthOnly)}${okStatus(monthOnly) ? ' (accepted)' : ''}`);

  // ---------- V3 reported MedicationRequest ----------
  const rep = await fhirPost(user, 'MedicationRequest', medBody({ intent: 'plan', reportedBoolean: true, medicationCodeableConcept: { text: `Made-up reported vitamin C ${run}` } }));
  const repId = createdId(rep);
  const repRead = repId ? await fhirGet(user, `MedicationRequest/${repId}`) : null;
  const repRow = repId ? db(`SELECT request_intent, usage_category, active, provider_id FROM prescriptions WHERE drug = ${sqlString(`Made-up reported vitamin C ${run}`)}`)[0] : undefined;
  // The same medicine through OpenEMR's own medication list (lists.type = medication), for comparison.
  const listMedTitle = `Made-up reported zinc ${run}`;
  const listMed = await http('POST', `${API}/patient/${vPidEarly}/medication`, { token: user, body: { title: listMedTitle, begdate: '2026-12-01 00:00:00' } });
  const listMedFhir = ((await fhirGet(user, `MedicationRequest?patient=${pid}`)).json?.entry ?? []).map((e: any) => e.resource)
    .find((m: any) => m.medicationCodeableConcept?.text === listMedTitle);
  record('V3', 'Reported MedicationRequest in the chart',
    `create ${short(rep)}; reads back intent=${repRead?.json?.intent ?? '?'}, reportedBoolean=${repRead?.json?.reportedBoolean ?? 'absent'}; ` +
    `stored as a prescriptions row (request_intent=${repRow?.[0] ?? '?'}, usage_category=${repRow?.[1] ?? '?'}), shown under Prescriptions. ` +
    `A medicine added to the medication list via POST /api/patient/:pid/medication (${listMed.status}) reads back over FHIR as MedicationRequest ` +
    `intent=${listMedFhir?.intent ?? '?'}, reportedBoolean=${listMedFhir?.reportedBoolean ?? '?'}, and shows under Medications. Chart: screenshots/v3-reported-medicine.png`, okStatus(rep));

  // ---------- V4 Procedure ----------
  record('V4', 'Where a written Procedure lands',
    `POST /fhir/Procedure ${proc.status}: "${message(proc).slice(0, 100)}". Nothing is stored; surgeries go through the surgery list route (V17)`, !okStatus(proc));

  // ---------- V5 system scopes vs writes ----------
  const sysWriteTok = await backendToken('system/Patient.cud');
  let v5 = `client_credentials asking system/Patient.cud from the registered backend client: ${sysWriteTok.status}${sysWriteTok.token ? ` (granted "${sysWriteTok.json?.scope}")` : ` ${sysWriteTok.json?.error ?? ''}`}`;
  if (sysWriteTok.token) {
    const w = await fhirPost(sysWriteTok.token, 'Patient', patientBody('Systemwrite'));
    v5 += `; POST /fhir/Patient with it ${short(w)}`;
  }
  const bt = await backendToken();
  const sysPost = await fhirPost(bt.token!, 'Patient', patientBody('Systemwritetwo'));
  v5 += `; POST /fhir/Patient with the read/export token ${short(sysPost)}`;
  v5 += `; authorization-code token with user/ scopes: Patient/Condition/AllergyIntolerance/MedicationRequest writes ${[pat, cond, al, med].every(okStatus) ? 'work' : 'FAIL'}`;
  record('V5', 'system/ writes; user/ send', v5, [pat, cond, al, med].every(okStatus));

  // ---------- V6 refresh token lifetime and revocation ----------
  const exp = db(`SELECT TIMESTAMPDIFF(DAY, NOW(), expiry) FROM api_refresh_token WHERE client_id = ${sqlString(clients.user.client_id)} AND revoked = 0 ORDER BY id DESC LIMIT 1`)[0]?.[0];
  // A second sign-in, then revoke its refresh token the way Admin → API Clients → Revoke does.
  const second = await authorizationCodeSignIn(clients.user, clients.user.scope);
  const rotated = await refreshUserToken(clients.user, second.refresh_token);
  const reuseOld = await refreshUserToken(clients.user, second.refresh_token);
  const newest = db(`SELECT id FROM api_refresh_token WHERE client_id = ${sqlString(clients.user.client_id)} AND revoked = 0 ORDER BY id DESC LIMIT 1`)[0]?.[0];
  db(`UPDATE api_refresh_token SET revoked = 1 WHERE id = ${Number(newest)}`);
  const afterRevoke = await refreshUserToken(clients.user, rotated.json?.refresh_token ?? '');
  record('V6', 'Refresh token lifetime; revoked token',
    `refresh token expires ${exp} days after issue (api_refresh_token.expiry); each refresh returns a new refresh token (${rotated.status}); ` +
    `reusing the replaced one: ${reuseOld.status} ${reuseOld.json?.error ?? ''}; revoked one: ${afterRevoke.status} ${afterRevoke.json?.error ?? ''}` +
    `${afterRevoke.json?.error_description ? ` ("${afterRevoke.json.error_description}")` : ''}`,
    rotated.status === 200 && afterRevoke.status >= 400);

  // ---------- V7 versionId and If-Match ----------
  const v7: string[] = [];
  for (const [type, id, body] of [['Patient', pid, patientBody('Runpatient')], ['Condition', condId, condBody()]] as const) {
    if (!id) { v7.push(`${type}: no id`); continue; }
    const before = await fhirGet(user, `${type}/${id}`);
    await Bun.sleep(1100); // so a changed meta.lastUpdated (second precision) can show
    const put = await fhirPut(user, type, id, { ...body, ...(type === 'Patient' ? { gender: 'other' } : { note: [{ text: `v7 ${run}` }] }) });
    const after = await fhirGet(user, `${type}/${id}`);
    const stale = await fhirPut(user, type, id, body, { 'If-Match': 'W/"999999"' });
    v7.push(`${type}: versionId ${before.json?.meta?.versionId ?? 'absent'} → ${after.json?.meta?.versionId ?? 'absent'} after update (${put.status}); ` +
      `meta.lastUpdated ${before.json?.meta?.lastUpdated === after.json?.meta?.lastUpdated ? 'unchanged' : 'changes'}; ETag ${after.headers.get('etag') ?? 'none'}; stale If-Match → ${stale.status}`);
  }
  record('V7', 'meta.versionId and If-Match', v7.join('; '));

  // ---------- V8 (separate script) ----------
  const v8 = readState<{ result: string; version: string; date: string }>('v8');
  record('V8', 'Bulk export on 7.0.x', v8 ? v8.result : 'not run here: see v8-old-image.sh', true);

  // ---------- V9 Patient refusals ----------
  const oneLetter = await fhirPost(user, 'Patient', patientBody('X'));
  const noGender = await fhirPost(user, 'Patient', { ...patientBody('Nogender'), gender: undefined });
  const ownApi = seed?.oneLetterLastName;
  record('V9', 'Patient with 1-letter last name / no gender',
    `FHIR 1-letter family: ${oneLetter.status} "${message(oneLetter).slice(0, 120)}"; FHIR no gender: ${noGender.status}${okStatus(noGender) ? ' (accepted)' : ` "${message(noGender).slice(0, 120)}"`}; ` +
    `own API 1-letter lname: ${ownApi?.status ?? '?'} ${ownApi?.body?.validationErrors ? JSON.stringify(ownApi.body.validationErrors).slice(0, 120) : ''}`,
    !okStatus(oneLetter));

  // ---------- V10 health-concern ----------
  const hc = await fhirPost(user, 'Condition', condBody({
    code: { text: 'Made-up worry about sleep' },
    category: [{ coding: [{ system: 'http://hl7.org/fhir/us/core/CodeSystem/condition-category', code: 'health-concern' }] }],
  }));
  const hcId = createdId(hc);
  const hcRead = hcId ? await fhirGet(user, `Condition/${hcId}`) : null;
  record('V10', 'Condition category health-concern on write',
    `${short(hc)}${okStatus(hc) ? `; reads back with category ${JSON.stringify(hcRead?.json?.category?.map((c: any) => c.coding?.map((x: any) => x.code)).flat())}` : ` "${message(hc).slice(0, 100)}"`}`);

  // ---------- V11 error bodies ----------
  const marker = `Zqxmarker${run}`;
  const echoProbe = await fhirPost(user, 'Patient', { ...patientBody('Q'), name: [{ use: 'official', family: 'Q', given: [marker] }] });
  const echoProbe2 = await fhirPost(user, 'Condition', condBody({ onsetDateTime: undefined, code: { text: `${marker} problem` } }));
  const echoed = [echoProbe, echoProbe2].map((r) => r.text.includes(marker));
  record('V11', 'Error body shape; echoes patient text?',
    `Patient refusal: ${echoProbe.status} ${errorShape(echoProbe)}, echoes submitted text: ${echoed[0] ? 'yes' : 'no'}; ` +
    `Condition refusal: ${echoProbe2.status} ${errorShape(echoProbe2)}, echoes: ${echoed[1] ? 'yes' : 'no'}; ` +
    `own API refusal: ${ownApi?.status ?? '?'} json{${Object.keys(ownApi?.body ?? {}).join(',')}}`);

  // ---------- V12 one sign-in, both APIs ----------
  const tokState = readState<UserToken>('user-token')!;
  const fhirOk = await fhirGet(user, `Patient/${pid}`);
  const oemrOk = await http('GET', `${API}/patient/${seededPid1?.uuid ?? ''}`, { token: user });
  record('V12', 'api:fhir + api:oemr in one sign-in with refresh',
    `one authorization-code sign-in with offline_access; the same access token reads /fhir (${fhirOk.status}) and /api (${oemrOk.status}), and keeps working after refresh. ` +
    `Granted scope string lists the resource scopes but not "api:fhir"/"api:oemr" (${tokState.scope.includes('api:fhir') ? 'present' : 'absent'})`,
    okStatus(fhirOk) && okStatus(oemrOk));

  // ---------- V13 document upload: field, id, path ----------
  const vPid = db(`SELECT pid FROM patient_data WHERE uuid = UNHEX(REPLACE(${sqlString(pid)}, '-', ''))`)[0]?.[0];
  const upload = async (pidOrUuid: string, path: string, field: string, name: string, content: BlobPart, type = 'text/plain') => {
    const form = new FormData();
    form.append(field, new File([content], name, { type }));
    return http('POST', `${API}/patient/${encodeURIComponent(pidOrUuid)}/document?path=${encodeURIComponent(path)}`, { token: user, multipart: form });
  };
  const categoryOf = (name: string) => db(`SELECT c.name FROM documents d JOIN categories_to_documents ctd ON ctd.document_id = d.id JOIN categories c ON c.id = ctd.category_id WHERE d.name = ${sqlString(name)}`)[0]?.[0] ?? 'not stored';
  const v13: string[] = [];
  const tries: [string, string, string][] = [
    ['pid', 'medical_record', 'document'], ['uuid', 'medical_record', 'document'], ['pid', 'medical_record', 'file'],
    ['pid', 'Medical Record', 'document'], ['pid', 'Categories/Medical Record', 'document'], ['pid', '/medical_record', 'document'],
    ['pid', 'Categories/medical_record', 'document'], ['pid', 'MedicalRecord', 'document'],
  ];
  for (const [idKind, path, field] of tries) {
    const name = `v13 ${run} ${idKind} ${path.replace(/\//g, '_')} ${field}.txt`;
    const r = await upload(idKind === 'pid' ? vPid : pid, path, field, name, 'Made-up note body for V13.');
    v13.push(`${idKind}+"${path}"+${field}: ${r.status} ${r.text.slice(0, 20)} → ${categoryOf(name)}`);
  }
  const listed = await http('GET', `${API}/patient/${vPid}/document?path=${NOTE_PATH}`, { token: user });
  record('V13', 'Upload field name, patient id, path spelling',
    `${v13.join('; ')}. GET ?path=${NOTE_PATH} lists ${rows(listed).length} documents (id, filename, mimetype, docdate, hash)`);

  // ---------- V14 UTF-8 text and PDF ----------
  const utf8 = `Made-up note (UTF-8)\nArabic: المريض يشعر بتحسن اليوم.\nUkrainian: Пацієнт почувається краще.\n`;
  const utfName = `Firstline soap ${today()} ${run.slice(0, 8)} v14.txt`;
  const up14 = await upload(vPid, NOTE_PATH, 'document', utfName, utf8);
  const docId = rows(await http('GET', `${API}/patient/${vPid}/document?path=${NOTE_PATH}`, { token: user })).find((d: any) => d.filename === utfName)?.id;
  const dl = docId ? await http('GET', `${API}/patient/${vPid}/document/${docId}`, { token: user, headers: { Accept: '*/*' } }) : null;
  const pdfName = `v14 ${run} note.pdf`;
  const upPdf = await upload(vPid, NOTE_PATH, 'document', pdfName, minimalPdf('Made-up note as PDF'), 'application/pdf');
  // A file whose bytes are not on the allow-list (secure_upload): a tiny executable header.
  const badName = `v14 ${run} bad.txt`;
  const upBad = await upload(vPid, NOTE_PATH, 'document', badName, new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
  record('V14', 'UTF-8 .txt (Arabic, Ukrainian); PDF',
    `UTF-8 .txt upload ${up14.status} ${up14.text.slice(0, 10)}, stored as ${categoryOf(utfName)}; download returns identical bytes: ${dl?.text === utf8 ? 'yes' : 'no'} ` +
    `(content-type ${dl?.headers.get('content-type') ?? '?'}); PDF upload ${upPdf.status} ${upPdf.text.slice(0, 10)} → ${categoryOf(pdfName)}; ` +
    `ELF bytes named .txt: ${upBad.status} ${upBad.text.slice(0, 40)} → ${categoryOf(badName)}. Chart view: screenshots/note-document.png, v14-utf8-note.png, v14-pdf-note.png`,
    okStatus(up14) && dl?.text === utf8);

  // ---------- V15 MedicationRequest field survival ----------
  const practitioner = (await fhirGet(user, 'Practitioner'))?.json?.entry?.[0]?.resource?.id;
  const full = await fhirPost(user, 'MedicationRequest', medBody({
    medicationCodeableConcept: { text: `Made-up amoxicillin 500 mg ${run}` },
    category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/medicationrequest-category', code: 'outpatient' }] }],
    dosageInstruction: [{ text: '1 capsule three times a day for 7 days' }],
    dispenseRequest: { quantity: { value: 21 } },
    reasonCode: [{ text: 'Made-up ear infection' }],
    requester: { display: 'Dr. Test Clinician' },
    authoredOn: '2026-12-02',
  }));
  const fullId = createdId(full);
  const back = fullId ? (await fhirGet(user, `MedicationRequest/${fullId}`)).json : null;
  const withRef = practitioner ? await fhirPost(user, 'MedicationRequest', medBody({ requester: { reference: `Practitioner/${practitioner}` } })) : null;
  const backRef = withRef && createdId(withRef) ? (await fhirGet(user, `MedicationRequest/${createdId(withRef)}`)).json : null;
  record('V15', 'Which MedicationRequest fields survive',
    `create ${short(full)}; dosage text: ${back?.dosageInstruction?.[0]?.text ? 'kept' : 'lost'}; quantity: ${back?.dispenseRequest?.quantity?.value ?? 'lost'}; ` +
    `reason: ${back?.reasonCode?.[0]?.text ?? (back?.reasonCode ? JSON.stringify(back.reasonCode).slice(0, 60) : 'lost')}; ` +
    `requester display: ${back?.requester?.display ?? 'lost'}${back?.requester?.reference ? ` (reads back as ${back.requester.reference.split('/')[0]})` : ''}; ` +
    `requester as Practitioner reference: ${backRef?.requester?.reference ? 'kept' : withRef ? 'lost' : 'not tested (no Practitioner on the server)'}; ` +
    `category: ${back?.category?.[0]?.coding?.[0]?.code ?? 'lost'}; authoredOn: ${back?.authoredOn ?? 'lost'}; intent ${back?.intent}; status ${back?.status}`,
    okStatus(full));

  // V17 writes come before the bulk export so the export can show them.
  const s1 = await http('POST', `${API}/patient/${vPid}/surgery`, { token: user, body: { title: `Made-up hernia repair ${run}`, begdate: '2015-03-04 00:00:00' } });
  const s2 = await http('POST', `${API}/patient/${vPid}/surgery`, { token: user, body: { title: `Made-up cataract surgery ${run}`, begdate: '2018-07-08' } });
  const s3 = await http('POST', `${API}/patient/${vPid}/surgery`, { token: user, body: { title: `Made-up wisdom tooth removal ${run}` } });

  // ---------- V16 documents in FHIR and bulk export ----------
  const bt2 = await backendToken();
  const docRefs = await fhirGet(bt2.token!, `DocumentReference?patient=${pid}`);
  const docEntries = (docRefs.json?.entry ?? []).map((e: any) => e.resource);
  const nonCcd = docEntries.filter((d: any) => !(d.content ?? []).some((c: any) => String(c.attachment?.contentType ?? '').includes('xml')));
  const exportInfo = await bulkExport();
  const typed = await bulkExport('Patient/$export?_type=Patient');
  const medAll = await fhirGet(bt2.token!, 'MedicationRequest');
  const medOne = await fhirGet((await backendToken()).token!, `MedicationRequest?patient=${seededPid1?.uuid ?? pid}`);
  const exportedDocs = (exportInfo.files.DocumentReference ?? []).filter((d: any) => d.subject?.reference === `Patient/${pid}`);
  const stored = Number(db(`SELECT COUNT(*) FROM documents WHERE foreign_id = ${Number(vPid)} AND deleted = 0`)[0]?.[0] ?? 0);
  const names = new Set(db(`SELECT name FROM documents WHERE foreign_id = ${Number(vPid)}`).map((r) => r[0]));
  const d0 = docEntries.find((d: any) => d.content?.[0]?.attachment?.contentType === 'text/plain') ?? docEntries[0];
  const nameField = d0 ? (names.has(d0.content?.[0]?.attachment?.title) ? 'content[0].attachment.title' : names.has(d0.description) ? 'description' : 'not found') : 'n/a';
  record('V16', 'Uploaded document in GET /fhir/DocumentReference and in bulk export',
    `GET DocumentReference?patient= ${docRefs.status}: ${docEntries.length} entries for ${stored} stored documents (uncategorised ones included: ${docEntries.length === stored ? 'yes' : 'no'})` +
    `${d0 ? `; file name is in ${nameField}; category ${JSON.stringify(d0.category?.map((c: any) => c.coding?.[0]?.code ?? c.text))}, type ${d0.type?.coding?.[0]?.code ?? d0.type?.text ?? 'none'}, ` +
      `attachment ${d0.content?.[0]?.attachment?.url ? 'by url' : d0.content?.[0]?.attachment?.data ? 'inline data' : 'none'}` : ''}; ` +
    `bulk export (${exportInfo.status}) DocumentReference lines for that patient: ${exportedDocs.length}. ` +
    `Export line counts: ${Object.entries(exportInfo.files).map(([k, v]) => `${k} ${v.length}`).join(', ')}; ` +
    `GET MedicationRequest without patient= returns ${medAll.json?.total ?? '?'}, with patient= ${medOne.json?.total ?? '?'}; ` +
    `Patient/$export?_type=Patient returns ${typed.types.length} types (_type ${typed.types.length > 1 ? 'ignored' : 'honoured'})`,
    docRefs.status === 200 && exportInfo.ok);

  // ---------- V17 surgery route ----------
  const sList = rows(await http('GET', `${API}/patient/${vPid}/surgery`, { token: user }));
  const procs = await fhirGet(bt2.token!, `Procedure?patient=${pid}`);
  const procEntries = (procs.json?.entry ?? []).map((e: any) => e.resource);
  const exportedProcs = (exportInfo.files.Procedure ?? []).filter((p: any) => p.subject?.reference === `Patient/${pid}`);
  record('V17', 'Surgery through the list route; back as FHIR Procedure?',
    `POST with "Y-m-d H:i:s" begdate ${short(s1)}, with "Y-m-d" ${short(s2)}${okStatus(s2) ? '' : ` ("${message(s2).slice(0, 60)}")`}, without a date ${short(s3)}; ` +
    `GET surgery lists ${sList.length}; GET /fhir/Procedure?patient= ${procs.status} with ${procEntries.length} entries; bulk export Procedure lines for that patient: ${exportedProcs.length}. Chart: screenshots/v17-surgery.png`,
    okStatus(s1));

  // ---------- V18 icd-10-cm round trip ----------
  const icd = await fhirPost(user, 'Condition', condBody({ code: { coding: [{ system: 'http://hl7.org/fhir/sid/icd-10-cm', code: 'J45.909', display: 'Unspecified asthma, uncomplicated' }], text: 'Made-up asthma' } }));
  const icdId = createdId(icd);
  const icdBack = icdId ? (await fhirGet(user, `Condition/${icdId}`)).json : null;
  const icdRow = icdId ? db(`SELECT diagnosis FROM lists WHERE uuid = UNHEX(REPLACE(${sqlString(icdId)}, '-', ''))`)[0]?.[0] : undefined;
  const seededIcd = (await fhirGet(user, `Condition?patient=${seededPid1?.uuid ?? ''}`)).json?.entry?.map((e: any) => e.resource.code?.coding?.map((c: any) => c.system)).flat().filter(Boolean);
  const ownProblem = icdId ? await http('GET', `${API}/patient/${pid}/medical_problem/${icdId}`, { token: user }) : null;
  const ownDiag = rows(ownProblem!)[0]?.diagnosis ?? ownProblem?.json?.data?.diagnosis;
  record('V18', 'icd-10-cm written; system read back',
    `create ${short(icd)}; stored diagnosis "${icdRow ?? '?'}"; reads back with system(s) ${JSON.stringify(icdBack?.code?.coding?.map((c: any) => `${c.system}|${c.code}`))}; ` +
    `seeded "ICD10:" problems read back with ${JSON.stringify([...new Set(seededIcd ?? [])])} (Condition reads carry code.text only); ` +
    `own API GET medical_problem returns diagnosis ${JSON.stringify(ownDiag ?? null).slice(0, 120)}`,
    okStatus(icd));

  // ---------- fixture ----------
  if (!process.argv.includes('--no-fixture') && exportInfo.ok) writeFixture(exportInfo, 'openemr-8.6.0', `openemr/openemr:${IMAGE_VERSION}`);

  // ---------- output ----------
  const date = today();
  const md = [
    `| # | Question | OpenEMR version | Result | Date |`,
    `|---|---|---|---|---|`,
    ...results.map((r) => `| ${r.id} | ${r.question} | ${r.id === 'V8' && v8 ? v8.version : IMAGE_VERSION} | ${r.result.replace(/\|/g, '\\|')} | ${r.id === 'V8' && v8 ? v8.date : date} |`),
  ].join('\n');
  writeState('verify-results', { run, date, results });
  writeFileSync(join(STATE_DIR, 'verify-results.md'), md + '\n');
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length} checks answered, ${failed.length} not as expected${failed.length ? `: ${failed.map((f) => f.id).join(', ')}` : ''}.`);
  console.log(`Table: ${relative(process.cwd(), join(STATE_DIR, 'verify-results.md'))}. Test patient this run: FLV-${run}. V1 all-expected: ${v1ok}`);
  if (failed.length) process.exit(1);
}

/** Smallest valid one-page PDF with one line of ASCII text. */
function minimalPdf(text: string): Uint8Array {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    null,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const stream = `BT /F1 14 Tf 72 770 Td (${text}) Tj ET`;
  objs[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

main().catch((e) => {
  console.error(`verify failed: ${e.message}`);
  process.exit(1);
});
