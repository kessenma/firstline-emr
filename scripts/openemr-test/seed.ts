// Seeds the local test OpenEMR with made-up patients through OpenEMR's own API (api:oemr).
// Each patient gets problems, allergies and medicines; two get a visit with vitals. One extra
// patient with a 1-letter last name is attempted and must be refused (V9). One visit also gets an
// OpenEMR clinical note (Phase 4: a pull imports it as a note, E5). OpenEMR's API has no write
// for clinical notes or lab results, so the note is written in SQL the way its Clinical Notes
// form saves one; no lab result is seeded.
// Safe to run again: patients are found by their public id (pubpid FLT-00NN) and skipped.
// Usage: bun scripts/openemr-test/seed.ts
import { API, db, http, rows, sqlString, userToken, writeState, type Res } from './lib';

type SeedPatient = {
  pubpid: string; fname: string; lname: string; sex: 'Male' | 'Female'; DOB: string; city: string; country_code: string;
  problems: { title: string; begdate: string; diagnosis?: string }[];
  allergies: { title: string; reaction?: string; severity_al?: string }[];
  medications: { title: string; begdate: string; comments?: string }[];
  visit?: { reason: string; date: string; vitals: Record<string, string> };
};

// All names, dates and findings are invented.
export const PATIENTS: SeedPatient[] = [
  { pubpid: 'FLT-0001', fname: 'Amira', lname: 'Haddad', sex: 'Female', DOB: '1984-03-12', city: 'Testville', country_code: 'JO',
    problems: [{ title: 'Essential hypertension', begdate: '2019-06-01', diagnosis: 'ICD10:I10' }, { title: 'Iron deficiency anemia', begdate: '2022-02-14', diagnosis: 'ICD10:D50.9' }],
    allergies: [{ title: 'Penicillin', reaction: 'hives', severity_al: 'moderate' }],
    medications: [{ title: 'Amlodipine 5 mg tablet', begdate: '2019-06-01', comments: 'once daily' }, { title: 'Ferrous sulfate 325 mg', begdate: '2022-02-14' }],
    visit: { reason: 'Follow-up of blood pressure (made-up)', date: '2026-11-02', vitals: { bps: '138', bpd: '86', pulse: '72', weight: '150', height: '64', temperature: '98.4' } } },
  { pubpid: 'FLT-0002', fname: 'Yusuf', lname: 'Rahimi', sex: 'Male', DOB: '1979-07-02', city: 'Testville', country_code: 'AF',
    problems: [{ title: 'Type 2 diabetes mellitus', begdate: '2015-09-10', diagnosis: 'ICD10:E11.9' }, { title: 'Low back pain', begdate: '2024-01-05' }],
    allergies: [{ title: 'Sulfonamides', reaction: 'rash' }],
    medications: [{ title: 'Metformin 500 mg tablet', begdate: '2015-09-10', comments: 'twice daily with food' }, { title: 'Ibuprofen 400 mg', begdate: '2024-01-05' }],
    visit: { reason: 'Diabetes check (made-up)', date: '2026-11-20', vitals: { bps: '124', bpd: '79', pulse: '80', weight: '182', height: '69', temperature: '98.6' } } },
  { pubpid: 'FLT-0003', fname: 'Olena', lname: 'Kovalenko', sex: 'Female', DOB: '1990-11-23', city: 'Sampleton', country_code: 'UA',
    problems: [{ title: 'Asthma, mild intermittent', begdate: '2008-04-01', diagnosis: 'ICD10:J45.20' }, { title: 'Migraine without aura', begdate: '2016-10-12' }],
    allergies: [{ title: 'Peanuts', reaction: 'swelling of lips', severity_al: 'severe' }, { title: 'Latex' }],
    medications: [{ title: 'Salbutamol inhaler 100 mcg', begdate: '2008-04-01', comments: 'as needed' }, { title: 'Sumatriptan 50 mg', begdate: '2016-10-12' }] },
  { pubpid: 'FLT-0004', fname: 'Samuel', lname: 'Okafor', sex: 'Male', DOB: '1965-01-30', city: 'Sampleton', country_code: 'NG',
    problems: [{ title: 'Hyperlipidemia', begdate: '2012-03-03', diagnosis: 'ICD10:E78.5' }, { title: 'Gout', begdate: '2020-07-19' }],
    allergies: [{ title: 'Aspirin', reaction: 'wheezing' }],
    medications: [{ title: 'Atorvastatin 20 mg', begdate: '2012-03-03' }, { title: 'Allopurinol 100 mg', begdate: '2020-07-19' }] },
  { pubpid: 'FLT-0005', fname: 'Lina', lname: 'Nasser', sex: 'Female', DOB: '2001-05-17', city: 'Demotown', country_code: 'LB',
    problems: [{ title: 'Hypothyroidism', begdate: '2021-08-30', diagnosis: 'ICD10:E03.9' }, { title: 'Anxiety disorder', begdate: '2023-03-11' }],
    allergies: [{ title: 'Shellfish', reaction: 'vomiting' }],
    medications: [{ title: 'Levothyroxine 50 mcg', begdate: '2021-08-30' }, { title: 'Sertraline 50 mg', begdate: '2023-03-11' }] },
  { pubpid: 'FLT-0006', fname: 'Dmytro', lname: 'Shevchuk', sex: 'Male', DOB: '1972-09-09', city: 'Demotown', country_code: 'UA',
    problems: [{ title: 'Chronic obstructive pulmonary disease', begdate: '2018-12-12', diagnosis: 'ICD10:J44.9' }, { title: 'Tobacco use', begdate: '1990-01-01' }],
    allergies: [{ title: 'Codeine', reaction: 'nausea' }],
    medications: [{ title: 'Tiotropium inhaler', begdate: '2018-12-12' }, { title: 'Nicotine patch 21 mg', begdate: '2026-10-01' }] },
  { pubpid: 'FLT-0007', fname: 'Fatima', lname: 'Idris', sex: 'Female', DOB: '1958-12-01', city: 'Exampleburg', country_code: 'SD',
    problems: [{ title: 'Osteoarthritis of knee', begdate: '2014-05-05', diagnosis: 'ICD10:M17.9' }, { title: 'Cataract', begdate: '2025-02-02' }],
    allergies: [{ title: 'Ciprofloxacin', reaction: 'tendon pain' }],
    medications: [{ title: 'Paracetamol 500 mg', begdate: '2014-05-05', comments: 'up to 4 times a day' }, { title: 'Calcium carbonate 600 mg', begdate: '2019-01-01' }] },
  { pubpid: 'FLT-0008', fname: 'Omar', lname: 'Sayed', sex: 'Male', DOB: '1995-04-14', city: 'Exampleburg', country_code: 'EG',
    problems: [{ title: 'Seasonal allergic rhinitis', begdate: '2010-03-20', diagnosis: 'ICD10:J30.2' }, { title: 'Acne', begdate: '2011-06-06' }],
    allergies: [{ title: 'Pollen', reaction: 'sneezing' }],
    medications: [{ title: 'Cetirizine 10 mg', begdate: '2010-03-20' }, { title: 'Benzoyl peroxide gel 5%', begdate: '2011-06-06' }] },
  { pubpid: 'FLT-0009', fname: 'Nadia', lname: 'Petrenko', sex: 'Female', DOB: '1988-08-08', city: 'Mocksville', country_code: 'UA',
    problems: [{ title: 'Gastroesophageal reflux disease', begdate: '2017-11-11', diagnosis: 'ICD10:K21.9' }, { title: 'Vitamin D deficiency', begdate: '2024-04-04' }],
    allergies: [{ title: 'Erythromycin', reaction: 'stomach cramps' }],
    medications: [{ title: 'Omeprazole 20 mg', begdate: '2017-11-11' }, { title: 'Vitamin D3 1000 IU', begdate: '2024-04-04' }] },
  { pubpid: 'FLT-0010', fname: 'Karim', lname: 'Aziz', sex: 'Male', DOB: '2010-02-20', city: 'Mocksville', country_code: 'SY',
    problems: [{ title: 'Attention deficit disorder', begdate: '2018-09-01' }, { title: 'Eczema', begdate: '2012-01-15', diagnosis: 'ICD10:L30.9' }],
    allergies: [{ title: 'Eggs', reaction: 'itching' }],
    medications: [{ title: 'Hydrocortisone cream 1%', begdate: '2012-01-15' }, { title: 'Methylphenidate 10 mg', begdate: '2018-09-01' }] },
];

export const SURGERIES = [
  { pubpid: 'FLT-0004', title: 'Appendectomy', begdate: '1989-06-15' },
  { pubpid: 'FLT-0007', title: 'Total knee replacement, right', begdate: '2021-10-04' },
];

/** A made-up OpenEMR clinical note inside a seeded visit (E5: read back with the text inline). */
export const CLINICAL_NOTE = {
  pubpid: 'FLT-0002',
  date: '2026-11-20',
  type: 'progress_note',
  code: 'LOINC:11506-3',
  codetext: 'Progress note',
  text: 'Made-up progress note: sugars better on metformin; feet checked, no ulcers. Review in 3 months.',
};

// The category path spelling that reaches "Medical Record" (V13).
export const NOTE_PATH = 'medical_record';

function noteFile(type: string, date: string, id: string, header: string[], body: string) {
  return { file: `Firstline ${type} ${date} ${id.slice(0, 8)} v1.txt`, body: [...header, `Sent from Firstline on ${date}`, '', body].join('\n') };
}

// Made-up notes in the file format of fhir-mapping.md → Notes.
export const NOTES = [
  { pubpid: 'FLT-0001', ...noteFile('soap', '2026-11-02', 'a1b2c3d4-0000-4000-8000-000000000001',
    ['Patient: Amira Haddad (FLT-0001)', 'Note type: SOAP', 'Date: 2026-11-02', 'Author: Dr. Test Clinician'],
    'Subjective\nHeadaches in the morning for two weeks.\n\nObjective\nBP 138/86, pulse 72.\n\nAssessment\nHypertension, not at goal.\n\nPlan\nIncrease amlodipine to 10 mg. Review in 4 weeks.\n\nملاحظة: المريضة تتناول الدواء بانتظام.') },
  { pubpid: 'FLT-0003', ...noteFile('progress', '2026-11-15', 'a1b2c3d4-0000-4000-8000-000000000003',
    ['Patient: Olena Kovalenko (FLT-0003)', 'Note type: Progress', 'Date: 2026-11-15', 'Author: Dr. Test Clinician'],
    'Asthma well controlled. Uses inhaler twice a week.\n\nПримітка: пацієнтка почувається добре, скарг немає.') },
];

function must(r: Res, what: string): Res {
  if (r.status < 200 || r.status >= 300) {
    // Error bodies can echo submitted text; only made-up data is sent here, so the body is shown.
    throw new Error(`${what}: ${r.status} ${r.text.slice(0, 300)}`);
  }
  return r;
}

/** List routes want begdate as "Y-m-d H:i:s" on 8.6.0 and "Y-m-d" on 7.0.0: try both. */
async function postListItem(token: string, url: string, body: { title: string; begdate: string }): Promise<Res> {
  const r = await http('POST', url, { token, body: { ...body, begdate: `${body.begdate} 00:00:00` } });
  if (r.status === 400 && r.text.includes('begdate')) return http('POST', url, { token, body });
  return r;
}

async function findByPubpid(token: string, pubpid: string): Promise<{ uuid: string; pid: string } | null> {
  const r = must(await http('GET', `${API}/patient?pubpid=${encodeURIComponent(pubpid)}`, { token }), 'search patient');
  const row = rows(r).find((p: any) => p.pubpid === pubpid);
  return row ? { uuid: row.uuid, pid: String(row.pid) } : null;
}

async function main() {
  const token = await userToken();
  const seeded: Record<string, { uuid: string; pid: string; encounter?: string }> = {};
  let created = 0;
  let skipped = 0;
  for (const p of PATIENTS) {
    const existing = await findByPubpid(token, p.pubpid);
    if (existing) {
      seeded[p.pubpid] = existing;
      skipped++;
      continue;
    }
    const pr = must(await http('POST', `${API}/patient`, {
      token,
      body: { pubpid: p.pubpid, fname: p.fname, lname: p.lname, sex: p.sex, DOB: p.DOB, city: p.city, country_code: p.country_code },
    }), `create ${p.pubpid}`);
    const uuid = pr.json?.data?.uuid as string;
    const pid = String(pr.json?.data?.pid);
    for (const prob of p.problems) {
      must(await http('POST', `${API}/patient/${uuid}/medical_problem`, { token, body: prob }), `problem for ${p.pubpid}`);
    }
    for (const a of p.allergies) {
      let ar = await http('POST', `${API}/patient/${uuid}/allergy`, { token, body: a });
      // 8.6.0 takes allergies without a date; 7.0.0 refuses an empty begdate.
      if (ar.status === 400 && JSON.stringify(ar.json?.validationErrors ?? {}).includes('begdate')) {
        ar = await http('POST', `${API}/patient/${uuid}/allergy`, { token, body: { ...a, begdate: '2020-01-01' } });
      }
      must(ar, `allergy for ${p.pubpid}`);
    }
    for (const m of p.medications) {
      must(await postListItem(token, `${API}/patient/${pid}/medication`, m), `medication for ${p.pubpid}`);
    }
    const entry: { uuid: string; pid: string; encounter?: string } = { uuid, pid };
    if (p.visit) {
      const er = must(await http('POST', `${API}/patient/${uuid}/encounter`, {
        token,
        body: { date: p.visit.date, reason: p.visit.reason, pc_catid: '5', class_code: 'AMB', facility_id: '3', billing_facility: '3', sensitivity: 'normal' },
      }), `visit for ${p.pubpid}`);
      const enc = String(er.json?.data?.encounter ?? er.json?.data?.eid ?? '');
      entry.encounter = enc;
      must(await http('POST', `${API}/patient/${pid}/encounter/${enc}/vital`, { token, body: p.visit.vitals }), `vitals for ${p.pubpid}`);
    }
    seeded[p.pubpid] = entry;
    created++;
  }

  // What Firstline itself would send through OpenEMR's own API (D20): surgeries and note documents.
  for (const s of SURGERIES) {
    const pid = seeded[s.pubpid].pid;
    const list = await http('GET', `${API}/patient/${pid}/surgery`, { token });
    if (list.status !== 404) must(list, 'list surgeries'); // 7.0.0 answers an empty list with 404
    if (!rows(list).some((row: any) => row.title === s.title)) {
      must(await postListItem(token, `${API}/patient/${pid}/surgery`, { title: s.title, begdate: s.begdate }), `surgery for ${s.pubpid}`);
    }
  }
  for (const n of NOTES) {
    const pid = seeded[n.pubpid].pid;
    // An empty category answers 404 with no body.
    const list = await http('GET', `${API}/patient/${pid}/document?path=${NOTE_PATH}`, { token });
    if (list.status !== 404) must(list, 'list documents');
    if (!rows(list).some((d: any) => d.filename === n.file)) {
      const form = new FormData();
      form.append('document', new File([n.body], n.file, { type: 'text/plain' }));
      const r = must(await http('POST', `${API}/patient/${pid}/document?path=${NOTE_PATH}`, { token, multipart: form }), `note for ${n.pubpid}`);
      if (r.json?.data !== true && r.json !== true) throw new Error(`note for ${n.pubpid} not stored: ${r.text.slice(0, 200)}`);
    }
  }

  // An OpenEMR clinical note in FLT-0002's visit, as the Clinical Notes form stores it (forms +
  // form_clinical_notes). There is no API write for these; skipped when already there.
  const noteVisit = seeded[CLINICAL_NOTE.pubpid];
  let clinicalNote = false;
  if (noteVisit) {
    const pid = Number(noteVisit.pid);
    const encounter = noteVisit.encounter
      ? Number(noteVisit.encounter)
      : Number(db(`SELECT encounter FROM form_encounter WHERE pid = ${pid} ORDER BY date LIMIT 1`)[0]?.[0] ?? 0);
    const there = db(`SELECT COUNT(*) FROM form_clinical_notes WHERE pid = ${pid} AND description = ${sqlString(CLINICAL_NOTE.text)}`)[0]?.[0];
    if (encounter && Number(there) === 0) {
      const formId = Number(db('SELECT COALESCE(MAX(form_id), 0) + 1 FROM form_clinical_notes')[0]?.[0] ?? 1);
      db(
        `INSERT INTO form_clinical_notes (form_id, date, pid, encounter, user, groupname, authorized, activity, code, codetext, description, clinical_notes_type, clinical_notes_category, last_updated) ` +
          `VALUES (${formId}, ${sqlString(CLINICAL_NOTE.date)}, ${pid}, ${sqlString(String(encounter))}, 'admin', 'Default', 1, 1, ${sqlString(CLINICAL_NOTE.code)}, ` +
          `${sqlString(CLINICAL_NOTE.codetext)}, ${sqlString(CLINICAL_NOTE.text)}, ${sqlString(CLINICAL_NOTE.type)}, '', NOW())`,
      );
      db(
        `INSERT INTO forms (date, encounter, form_name, form_id, pid, user, groupname, authorized, deleted, formdir) ` +
          `VALUES (${sqlString(`${CLINICAL_NOTE.date} 10:00:00`)}, ${encounter}, 'Clinical Notes', ${formId}, ${pid}, 'admin', 'Default', 1, 0, 'clinical_notes')`,
      );
    }
    clinicalNote = encounter > 0;
  }

  // V9 groundwork: a 1-letter last name must be refused, so this patient never exists.
  const bad = await http('POST', `${API}/patient`, { token, body: { pubpid: 'FLT-0099', fname: 'Test', lname: 'X', sex: 'Female', DOB: '1990-01-01' } });
  const refused = bad.status >= 400 || (bad.json?.validationErrors && Object.keys(bad.json.validationErrors).length > 0);
  writeState('seed', { seeded, clinicalNote, oneLetterLastName: { status: bad.status, refused, body: bad.json } });
  console.log(`Seed done: ${created} patients created, ${skipped} already there; clinical note ${clinicalNote ? 'there' : 'MISSING'}; 1-letter last name ${refused ? 'refused' : 'ACCEPTED'} (HTTP ${bad.status}).`);
  if (!refused) process.exit(1);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`seed failed: ${e.message}`);
    process.exit(1);
  });
}
