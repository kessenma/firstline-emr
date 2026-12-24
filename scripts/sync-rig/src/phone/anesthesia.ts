// scripts/sync-rig/src/phone/anesthesia.ts
// The anesthesia record's local writes on a headless phone. Each one does what the function of
// the same purpose in apps/mobile/src/services/anesthesiaCases.ts does, with the app's own
// pure builders (utils/anesthesia/rows.ts, charting.ts) and the app's own `currentAuthor`; the
// only difference is that the ids come from the scenario, so a later step can name the row.
// Like the app's screens, a write is not offered when the account may not write the record
// (`canWriteAnesthesia`), when the case or patient is not on this phone, or when someone else
// is charting the case here (the case is read-only until this phone takes charting over).
//
// Not modelled: the beta switch as the phone sees it. The app reads it from /api/org/profile
// (cached up to 60 s, and not at all offline); here a write is offered whatever the switch
// says, which stands for a phone with an old profile. The server then answers feature_off and
// the phone keeps the change in anesthesia_unsent ("Not on the server").
import type { AnesEntryTable, WriteOp } from '../scenario';
import type { LocalWrite, WriteDeps, WriteResult } from './writes';

type AnesOp = Extract<WriteOp, { kind: `anes.${string}` }>;
type Row = Record<string, any>;

const skip = (reason: string): WriteResult => ({ applied: false, skipped: reason, writes: [] });
const done = (...writes: LocalWrite[]): WriteResult => ({ applied: true, writes });

const fromApp = (spec: string, mobileSrc: string) => import(Bun.resolveSync(spec, mobileSrc));

/** Made-up values for each kind of entry, as the app's forms would save them. */
function valueFor(table: AnesEntryTable, op: Extract<AnesOp, { kind: 'anes.entry' }>): { value: any; cols: Record<string, unknown> } {
  switch (table) {
    case 'events': {
      const kind = op.step ?? 'note';
      const detail = kind === 'note' ? 'rig note' : null;
      return { value: { kind, detail }, cols: { kind } };
    }
    case 'doses':
      return { value: { drug: 'Propofol', drugKey: null, strength: null, dose: 50, unit: 'mg', route: 'IV' }, cols: { drug: 'Propofol', dose: 50 } };
    case 'fluids':
      return { value: { kind: 'fluid_in', volumeMl: 250, label: 'Saline' }, cols: { kind: 'fluid_in', volume_ml: 250 } };
    case 'readings':
      return {
        value: { pulse: 72, systolic: 118, diastolic: 76, spo2: 98, etco2: null, respiration: null, temperature: null, respondsToVoice: null },
        cols: { pulse: 72, spo2: 98 },
      };
    case 'checklists':
      return { value: { pause: 'checklist_1', answers: { identity: 'confirmed' } }, cols: { pause: 'checklist_1' } };
    case 'controlledDrugs':
      return {
        value: { drug: 'Fentanyl', drugKey: null, drawnUp: 100, wasted: 0, unit: 'mcg', witnessUserId: null, witnessName: 'Rig Witness' },
        cols: { drug: 'Fentanyl', drawn_up: 100 },
      };
  }
}

export async function applyAnesthesiaWrite(op: AnesOp, deps: WriteDeps): Promise<WriteResult> {
  const { service, user, mobileSrc } = deps;
  if (!user) return skip('nobody is signed in');
  const db = service.getDatabase();
  if (!db) return skip('the local database is not open (no sync for this account)');
  const shared = await fromApp('@firstline/shared/anesthesia', mobileSrc);
  if (!shared.canWriteAnesthesia(user.accountType)) return skip("this account may not write the anesthesia record (the app doesn't offer it)");

  const rows = await import(`${mobileSrc}/utils/anesthesia/rows.ts`);
  const charting = await import(`${mobileSrc}/utils/anesthesia/charting.ts`);
  const { currentAuthor } = await import(`${mobileSrc}/services/anesthesiaCases.ts`);
  const one = async (sql: string, params: unknown[]): Promise<Row | null> => ((await service.query(sql, params)) as Row[])[0] ?? null;
  // services/anesthesiaCases.ts run(): every write is one transaction.
  const run = (statements: { sql: string; params: unknown[] }[]) =>
    db.writeTransaction(async (tx: any) => {
      for (const s of statements) await tx.execute(s.sql, s.params);
    });
  const nowIso = new Date().toISOString();
  const me = await currentAuthor();

  if (op.kind === 'anes.start') {
    // startCase(): the case and the people on it; this phone charts it from now on.
    const listed = await one('SELECT id FROM patients WHERE id = ?', [op.patientId]);
    if (!listed) return skip('this patient is not on this phone');
    const people = op.people ?? {};
    const staff = op.staff.map((s) => ({ role: s.role, userId: people[s.who]?.userId ?? null, name: people[s.who]?.name ?? s.who }));
    const monitors = Object.fromEntries(Object.keys(shared.emptyMonitors()).map((k) => [k, { inUse: true, reason: '' }]));
    const value = { operation: op.operation, staffingMode: op.mode, technique: 'General', templateKey: 'general_tube', monitors, noSeparateWatcher: false, staff };
    let k = 0;
    await run(rows.startCaseStatements({ caseId: op.id, patientId: op.patientId, value, author: me, nowIso, newId: () => op.staff[k++].id }));
    return done(
      { table: 'surgical_cases', id: op.id, kind: 'insert', cols: { operation: op.operation, staffing_mode: op.mode }, patientId: op.patientId },
      ...op.staff.map((s, i): LocalWrite => ({ table: 'case_staff', id: s.id, kind: 'insert', cols: { role: s.role, name: staff[i].name }, patientId: op.patientId })),
    );
  }

  const caseRow = await one(rows.CASE_SQL, [op.caseId]);
  const c = rows.caseFromRow(caseRow);
  if (!c) return skip('this case is not on this phone');
  const view = charting.chartingView(c, me);

  if (op.kind === 'anes.sign') {
    // signCase(): offered while the case is not signed and this phone is charting it.
    if (view.state === 'signed') return skip('the case is already signed');
    if (view.state === 'other') return skip('someone else is charting this case; it is read-only here');
    await run([rows.signStatement(c.id, me, nowIso)]);
    return done({ table: 'surgical_cases', id: c.id, kind: 'update', cols: { status: 'signed' }, patientId: c.patientId });
  }

  if (op.kind === 'anes.take') {
    // takeCharting(): "Take over charting" (or opening a case nobody charts yet).
    if (view.state === 'signed') return skip('the case is signed: nobody charts it');
    if (view.state === 'mine') return skip('this phone is already charting the case');
    await run([rows.chartingStatement(c.id, charting.takeOverHolder(me), nowIso)]);
    // Who charts in the end is the server's to decide (it records every take-over): only
    // that the change arrived is compared, not the columns.
    return done({ table: 'surgical_cases', id: c.id, kind: 'update', cols: {}, patientId: c.patientId });
  }

  if (op.kind === 'anes.handover') {
    // handOverCharting(): only the person charting on this phone can hand over.
    if (view.state !== 'mine') return skip('only the person charting on this phone can hand over');
    const incoming = op.people?.[op.to];
    if (!incoming) return skip('the person to hand over to has no account in this scenario');
    const staff = rows.staffFromRows(await service.query(rows.STAFF_SQL, [c.id]));
    const statements = [rows.chartingStatement(c.id, charting.handoverHolder(incoming, me), nowIso)];
    const change = charting.staffChangeForHandover(c, staff);
    const writes: LocalWrite[] = [{ table: 'surgical_cases', id: c.id, kind: 'update', cols: {}, patientId: c.patientId }];
    if (change.closeId && change.role) {
      statements.push(rows.staffEndStatement(change.closeId, nowIso));
      statements.push(
        rows.staffStatement({ id: op.staffId, caseId: c.id, patientId: c.patientId, userId: incoming.userId, name: incoming.name.trim(), role: change.role, author: me, nowIso }),
      );
      writes.push({ table: 'case_staff', id: change.closeId, kind: 'update', cols: {}, patientId: c.patientId });
      writes.push({ table: 'case_staff', id: op.staffId, kind: 'insert', cols: { role: change.role, user_id: incoming.userId }, patientId: c.patientId });
    }
    await run(statements);
    return done(...writes);
  }

  const tableName = rows.ENTRY_TABLE_NAMES[op.table] as string;
  if (view.state === 'other') return skip('someone else is charting this case; it is read-only here');

  if (op.kind === 'anes.strike') {
    // strikeEntry(): refused with a reason on a signed record or a struck entry (nothing written).
    const entry = await one(`SELECT id, status FROM ${tableName} WHERE id = ?`, [op.id]);
    if (!entry) return skip('the entry is not on this phone');
    const plan = shared.strikePatch(entry, me.name, nowIso, c.status === 'signed');
    if (!plan.ok) return skip(`the app refuses: ${plan.error}`);
    await run([rows.strikeStatement(op.table, op.id, plan.patch)]);
    return done({ table: tableName, id: op.id, kind: 'update', cols: { status: 'entered_in_error' }, patientId: c.patientId });
  }

  // anes.entry: addEvent / addDose / addFluid / addRound / saveChecklistPause / addControlledDrug,
  // and a correction when `replaces` names an earlier entry of the same kind.
  if (view.state === 'nobody') await run([rows.chartingStatement(c.id, charting.takeOverHolder(me), nowIso)]);
  if (op.replaces) {
    const old = await one(`SELECT id FROM ${tableName} WHERE id = ?`, [op.replaces]);
    if (!old) return skip('the entry to correct is not on this phone');
  }
  const stamp = {
    id: op.id,
    caseId: c.id,
    patientId: c.patientId,
    happenedAt: shared.isoAt(Date.now() - (op.minutesAgo ?? 0) * 60_000),
    author: charting.authorOnCase(me, c),
    nowIso,
    replaces: op.replaces ?? null,
    addendum: c.status === 'signed',
  };
  const { value, cols } = valueFor(op.table, op);
  const builders: Record<AnesEntryTable, (s: typeof stamp, v: any) => { sql: string; params: unknown[] }> = {
    events: rows.eventStatement,
    doses: rows.doseStatement,
    fluids: rows.fluidStatement,
    readings: rows.readingStatement,
    checklists: rows.checklistStatement,
    controlledDrugs: rows.controlledDrugStatement,
  };
  const write = builders[op.table](stamp, value);
  const more = op.table === 'events' && op.step === 'anesthesia_end' ? [rows.recoveryStatement(c.id)] : [];
  const statements = op.replaces ? [...rows.correctionStatements(op.table, op.replaces, write, stamp), ...more] : [write, ...more];
  await run(statements);
  const writes: LocalWrite[] = [{ table: tableName, id: op.id, kind: 'insert', cols, patientId: c.patientId }];
  if (op.replaces) writes.push({ table: tableName, id: op.replaces, kind: 'update', cols: { status: 'entered_in_error' }, patientId: c.patientId });
  return done(...writes);
}
