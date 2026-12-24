// scripts/sync-rig/src/phone/writes.ts
// The local writes a scenario asks a headless phone to make. Each one goes into the phone's
// SQLite database the way the app's screen would put it there, and PowerSync's queue and the
// app's upload code take it from there.
//
// Where the app has a pure builder for the write (visits, lists, dashboard rows), that builder
// runs here. Where the write lives inside a React hook, the statement is copied from the hook
// and the comment names it; those copies are the stand-ins listed in README.md.
import type { WriteOp } from '../scenario';
import { applyAnesthesiaWrite } from './anesthesia';

export interface LocalWrite {
  table: string;
  id: string;
  kind: 'insert' | 'update' | 'delete';
  /** The columns a person would expect to see on the server afterwards. */
  cols: Record<string, unknown>;
  patientId?: string;
}

export interface WriteResult {
  applied: boolean;
  /** Why the app would not have offered this write on this phone (not an error). */
  skipped?: string;
  writes: LocalWrite[];
}

export interface WriteDeps {
  mobileSrc: string;
  service: any; // the app's PowerSyncService instance
  user: { id: string; email: string; firstName?: string; lastName?: string; accountType?: string } | null;
  /** The sync stream is up: what the screens read as `useSyncConnection().isConnected`. */
  connected?: boolean;
  /** A request to the web API with the phone's own session (online-only screens). Throws without a connection. */
  request?: (path: string, init: { method: string; body?: unknown }) => Promise<{ status: number; body: any }>;
}

const skip = (reason: string): WriteResult => ({ applied: false, skipped: reason, writes: [] });
const done = (...writes: LocalWrite[]): WriteResult => ({ applied: true, writes });

type Row = Record<string, any>;

/** A module of the workspace, resolved the way the phone app resolves it. */
const fromApp = (spec: string, mobileSrc: string) => import(Bun.resolveSync(spec, mobileSrc));

export async function applyWrite(op: WriteOp, deps: WriteDeps): Promise<WriteResult> {
  const { service, user, mobileSrc } = deps;
  if (!user) return skip('nobody is signed in');
  if (!service.getDatabase()) return skip('the local database is not open (no sync for this account)');
  const db = service.getDatabase();
  const one = async (sql: string, params: unknown[]): Promise<Row | null> =>
    ((await service.query(sql, params)) as Row[])[0] ?? null;
  const nowIso = new Date().toISOString();
  const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();

  // The anesthesia record has its own file (the app's own builders, its own screen rules).
  if (op.kind.startsWith('anes.')) return applyAnesthesiaWrite(op as Parameters<typeof applyAnesthesiaWrite>[0], deps);

  switch (op.kind) {
    // hooks/usePatientDraftViewModel.ts, publish(): the patient row, then its list rows, in
    // one transaction.
    case 'patient.create': {
      const { newPatientSpecialtyColumns } = await import(`${mobileSrc}/db/specialtySql.ts`);
      const { syncRowFromInput, LIST_ITEM_SYNC_COLUMNS } = await fromApp('@firstline/shared/clinical', mobileSrc);
      const data: Row = {
        first_name: op.firstName,
        last_name: op.lastName,
        dob: op.dob ?? null,
        language: 'English',
        chief_complaint: op.complaint ?? null,
        city: op.city ?? null,
        country: null,
        phone: null,
        ...newPatientSpecialtyColumns(op.specialty ? [op.specialty] : []),
        mission_id: null,
        hospital: null,
        created_by_id: user.id,
        updated_at: nowIso,
      };
      const writes: LocalWrite[] = [];
      await db.writeTransaction(async (tx: any) => {
        await tx.execute(
          `INSERT INTO patients (id, ${Object.keys(data).join(', ')}, status, priority, created_at)
           VALUES (?, ${Object.keys(data).map(() => '?').join(', ')}, ?, ?, ?)`,
          [op.id, ...Object.values(data), 'Pre-Op / Not Cleared', 'Not Selected', nowIso],
        );
        writes.push({
          table: 'patients',
          id: op.id,
          kind: 'insert',
          cols: { first_name: op.firstName, last_name: op.lastName, chief_complaint: op.complaint ?? null },
          patientId: op.id,
        });
        for (const item of op.items ?? []) {
          const row = syncRowFromInput({ id: item.id, kind: item.kind, text: item.text }, op.id, nowIso, () => item.id);
          await tx.execute(
            `INSERT INTO patient_list_items (id, ${LIST_ITEM_SYNC_COLUMNS.join(', ')})
             VALUES (?, ${LIST_ITEM_SYNC_COLUMNS.map(() => '?').join(', ')})`,
            [row.id, ...LIST_ITEM_SYNC_COLUMNS.map((c: string) => row[c])],
          );
          writes.push({
            table: 'patient_list_items',
            id: item.id,
            kind: 'insert',
            cols: { text: item.text, kind: item.kind },
            patientId: op.id,
          });
        }
      });
      return done(...writes);
    }

    // The Patient Info sheet's save: an UPDATE of the chart row this phone holds.
    case 'patient.edit': {
      if (!(await one('SELECT id FROM patients WHERE id = ?', [op.id]))) return skip('this chart is not on this phone');
      await service.update('patients', op.id, { ...op.fields, updated_at: nowIso });
      return done({ table: 'patients', id: op.id, kind: 'update', cols: { ...op.fields }, patientId: op.id });
    }

    // utils/dashboardRow.ts: the chart row when the phone holds it, else the list row.
    case 'dashboard.edit': {
      const { updateDashboardRow } = await import(`${mobileSrc}/utils/dashboardRow.ts`);
      const held = await one('SELECT id FROM patients WHERE id = ?', [op.id]);
      const listed = held ?? (await one('SELECT id FROM patient_list WHERE id = ?', [op.id]));
      if (!listed) return skip('this patient is not on this phone');
      await updateDashboardRow(
        { query: (sql: string, p: unknown[]) => service.query(sql, p), update: (t: string, id: string, d: Row) => service.update(t, id, d) },
        op.id,
        { ...op.fields, updated_at: nowIso },
      );
      // Both tables upload as a patient update; the truth is the patients row.
      return done({ table: 'patients', id: op.id, kind: 'update', cols: { ...op.fields }, patientId: op.id });
    }

    // hooks/useNotes.ts, createNote().
    case 'note.create': {
      if (!(await one('SELECT id FROM patients WHERE id = ?', [op.patientId]))) return skip('this chart is not on this phone');
      const content = JSON.stringify({ noteField: op.text });
      await service.execute(
        `INSERT INTO notes
           (id, patient_id, email, note_type, date, author_name, author_id,
            attending_physician_id, attending_physician_name, content, draft,
            last_editor_id, last_editor_name, last_editor_account_type, last_editor_care_team_role,
            skip_edit_record, encounter_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [op.id, op.patientId, user.email, 'blank', nowIso, fullName || null, user.id, null, null, content,
          op.draft ? 1 : 0, user.id, fullName || null, user.accountType ?? null, null, 0, null, nowIso, nowIso],
      );
      return done({ table: 'notes', id: op.id, kind: 'insert', cols: { content, draft: op.draft ? 1 : 0 }, patientId: op.patientId });
    }

    // hooks/useNotes.ts, updateNote().
    case 'note.edit': {
      const note = await one('SELECT id, patient_id FROM notes WHERE id = ?', [op.id]);
      if (!note) return skip('this note is not on this phone');
      const content = JSON.stringify({ noteField: op.text });
      await service.execute(
        `UPDATE notes SET content = ?, last_editor_id = ?, last_editor_name = ?, last_editor_account_type = ?,
           skip_edit_record = ?, updated_at = ? WHERE id = ?`,
        [content, user.id, fullName || null, user.accountType ?? null, 0, nowIso, op.id],
      );
      return done({ table: 'notes', id: op.id, kind: 'update', cols: { content }, patientId: note.patient_id });
    }

    // hooks/useNotes.ts, publishNote().
    case 'note.publish': {
      const note = await one('SELECT id, patient_id FROM notes WHERE id = ?', [op.id]);
      if (!note) return skip('this note is not on this phone');
      await service.execute(
        `UPDATE notes SET draft = 0, updated_at = ?, last_editor_id = ?, last_editor_name = ?,
           last_editor_account_type = ?, last_editor_care_team_role = ?, skip_edit_record = 0 WHERE id = ?`,
        [nowIso, user.id, fullName || null, user.accountType ?? null, null, op.id],
      );
      return done({ table: 'notes', id: op.id, kind: 'update', cols: { draft: 0 }, patientId: note.patient_id });
    }

    // hooks/useNotes.ts, deleteNote(): the patient id is noted first, the upload needs it.
    case 'note.delete': {
      const note = await one('SELECT id, patient_id FROM notes WHERE id = ?', [op.id]);
      if (!note) return skip('this note is not on this phone');
      service.registerPendingNoteDelete(op.id, note.patient_id);
      await service.execute('DELETE FROM notes WHERE id = ?', [op.id]);
      return done({ table: 'notes', id: op.id, kind: 'delete', cols: {}, patientId: note.patient_id });
    }

    // components/patient-chart/clinical-lists/clinicalListsLogic.ts (the app's own builders).
    case 'list.add': {
      if (!(await one('SELECT id FROM patients WHERE id = ?', [op.patientId]))) return skip('this chart is not on this phone');
      const lists = await import(`${mobileSrc}/components/patient-chart/clinical-lists/clinicalListsLogic.ts`);
      const { syncRowFromInput } = await fromApp('@firstline/shared/clinical', mobileSrc);
      const row = syncRowFromInput({ id: op.id, kind: op.listKind, text: op.text }, op.patientId, nowIso, () => op.id);
      const st = lists.insertStatement(row);
      await service.execute(st.sql, st.params);
      return done({ table: 'patient_list_items', id: op.id, kind: 'insert', cols: { text: op.text, kind: op.listKind }, patientId: op.patientId });
    }
    case 'list.edit':
    case 'list.remove': {
      const lists = await import(`${mobileSrc}/components/patient-chart/clinical-lists/clinicalListsLogic.ts`);
      const raw = await one('SELECT * FROM patient_list_items WHERE id = ?', [op.id]);
      const item = raw ? lists.itemsFromSyncRows([raw])[0] : null;
      if (!raw || !item) return skip('this list entry is not on this phone');
      if (op.kind === 'list.remove') {
        const plan = lists.planRemove(item, nowIso);
        if (!plan.ok || !plan.statement) return skip(`the app refused: ${plan.ok ? 'nothing to change' : plan.error}`);
        await service.execute(plan.statement.sql, plan.statement.params);
        return done({ table: 'patient_list_items', id: op.id, kind: 'update', cols: { status: 'entered_in_error' }, patientId: raw.patient_id });
      }
      const st = lists.updateStatement(op.id, { note: op.note, updated_at: nowIso });
      await service.execute(st.sql, st.params);
      return done({ table: 'patient_list_items', id: op.id, kind: 'update', cols: { note: op.note }, patientId: raw.patient_id });
    }

    // components/patient-chart/visits/visitsLogic.ts (the app's own builders).
    case 'vitals.add': {
      if (!(await one('SELECT id FROM patients WHERE id = ?', [op.patientId]))) return skip('this chart is not on this phone');
      const visits = await import(`${mobileSrc}/components/patient-chart/visits/visitsLogic.ts`);
      const encounters = visits.encountersFromSyncRows(
        await service.query('SELECT * FROM patient_encounters WHERE patient_id = ?', [op.patientId]),
      );
      const draft = visits.emptyVitalsDraft('metric');
      draft.heart_rate.value = String(op.heartRate);
      if (op.systolic) {
        draft.systolic = String(op.systolic);
        draft.diastolic = String(op.diastolic ?? 80);
      }
      const ids = [...op.ids];
      const plan = visits.planAddVitals(draft, {
        patientId: op.patientId,
        encounters,
        now: new Date(),
        newId: () => {
          const id = ids.shift();
          if (!id) throw new Error('vitals.add ran out of ids');
          return id;
        },
      });
      if (!plan.ok) return skip(`the app refused: ${plan.error}`);
      const writes: LocalWrite[] = [];
      await db.writeTransaction(async (tx: any) => {
        for (const st of plan.statements) await tx.execute(st.sql, st.params);
      });
      for (const st of plan.statements as { sql: string; params: unknown[] }[]) {
        const table = /INSERT INTO (\w+)/.exec(st.sql)?.[1] ?? '';
        writes.push({ table, id: String(st.params[0]), kind: 'insert', cols: {}, patientId: op.patientId });
      }
      return done(...writes);
    }
    case 'vital.remove': {
      const visits = await import(`${mobileSrc}/components/patient-chart/visits/visitsLogic.ts`);
      const raw = await one('SELECT * FROM patient_observations WHERE id = ?', [op.id]);
      const obs = raw ? visits.observationFromSyncRow(raw) : null;
      if (!raw || !obs) return skip('this reading is not on this phone');
      const plan = visits.planRemoveVital(obs, nowIso);
      if (!plan.ok || !plan.statement) return skip(`the app refused: ${plan.ok ? 'nothing to change' : plan.error}`);
      await service.execute(plan.statement.sql, plan.statement.params);
      return done({ table: 'patient_observations', id: op.id, kind: 'update', cols: { status: 'entered_in_error' }, patientId: raw.patient_id });
    }
    case 'visit.remove': {
      const visits = await import(`${mobileSrc}/components/patient-chart/visits/visitsLogic.ts`);
      const raw = await one('SELECT * FROM patient_encounters WHERE id = ?', [op.id]);
      const enc = raw ? visits.encounterFromSyncRow(raw) : null;
      if (!raw || !enc) return skip('this visit is not on this phone');
      const plan = visits.planRemoveVisit(enc, nowIso);
      if (!plan.ok || !plan.statement) return skip(`the app refused: ${plan.ok ? 'nothing to change' : plan.error}`);
      await service.execute(plan.statement.sql, plan.statement.params);
      return done({ table: 'patient_encounters', id: op.id, kind: 'update', cols: { status: 'entered_in_error' }, patientId: raw.patient_id });
    }

    // hooks/useCareTeamActions.ts: joinAsRole(), yieldLead(), leaveTeam().
    case 'team.join': {
      const listed =
        (await one('SELECT id FROM patients WHERE id = ?', [op.patientId])) ??
        (await one('SELECT id FROM patient_list WHERE id = ?', [op.patientId]));
      if (!listed) return skip('this patient is not on this phone');
      const mine = await one('SELECT id FROM patient_care_team WHERE patient_id = ? AND user_id = ? AND removed_at IS NULL', [op.patientId, user.id]);
      if (mine) return skip('already on this care team');
      await service.insert('patient_care_team', {
        id: op.id,
        patient_id: op.patientId,
        user_id: user.id,
        role: op.role,
        is_lead: op.lead ? 1 : 0,
        assigned_at: nowIso,
        assigned_by: user.id,
        removed_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      });
      return done({ table: 'patient_care_team', id: op.id, kind: 'insert', cols: { role: op.role, user_id: user.id }, patientId: op.patientId });
    }
    case 'team.leave':
    case 'team.yield': {
      const mine = await one('SELECT id FROM patient_care_team WHERE patient_id = ? AND user_id = ? AND removed_at IS NULL', [op.patientId, user.id]);
      if (!mine) return skip('not on this care team');
      if (op.kind === 'team.yield') {
        await service.update('patient_care_team', mine.id, { is_lead: 0, updated_at: nowIso });
        return done({ table: 'patient_care_team', id: mine.id, kind: 'update', cols: { is_lead: 0 }, patientId: op.patientId });
      }
      await service.update('patient_care_team', mine.id, { removed_at: nowIso, updated_at: nowIso });
      // A member who left is no longer sent to the phone: nothing to compare column by column.
      return done({ table: 'patient_care_team', id: mine.id, kind: 'delete', cols: {}, patientId: op.patientId });
    }

    // components/patient-chart/messaging/TelegramLinkCode.tsx: only the server makes link codes
    // (finding F2, fixed). Offline the button is off and the screen says a connection is needed;
    // online it asks the server and shows the server's code. Nothing is written on the phone.
    case 'linkcode.create': {
      const listed =
        (await one('SELECT id FROM patients WHERE id = ?', [op.patientId])) ??
        (await one('SELECT id FROM patient_list WHERE id = ?', [op.patientId]));
      if (!listed) return skip('this patient is not on this phone');
      if (!deps.connected || !deps.request) return skip('offline: the screen makes no code and says a connection is needed');
      let answer: { status: number; body: any };
      try {
        answer = await deps.request(`/patient/${op.patientId}/generate-telegram-link-code`, {
          method: 'POST',
          body: { language: 'English' },
        });
      } catch {
        return skip('the request never reached the server: the screen says a connection is needed');
      }
      if (answer.status < 200 || answer.status >= 300 || typeof answer.body?.code !== 'string') {
        return skip(`the server answered ${answer.status}: the screen shows its sentence`);
      }
      // The code the screen shows is the server's own: nothing local to compare.
      return done();
    }

    // What a build before the F2 fix did offline: it made the code on the phone and queued the
    // row. A phone updated with such a row still queued uploads it with today's code.
    case 'linkcode.queuedByEarlierBuild': {
      const listed =
        (await one('SELECT id FROM patients WHERE id = ?', [op.patientId])) ??
        (await one('SELECT id FROM patient_list WHERE id = ?', [op.patientId]));
      if (!listed) return skip('this patient is not on this phone');
      const expires = new Date(Date.now() + 7 * 86_400_000).toISOString();
      await service.execute(
        `INSERT INTO telegram_link_codes (id, code, patient_id, created_by_id, is_used, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [op.id, op.code, op.patientId, '', 0, expires, nowIso],
      );
      return done({ table: 'telegram_link_codes', id: op.id, kind: 'insert', cols: { code: op.code }, patientId: op.patientId });
    }
  }
  return skip(`the rig has no local write for ${(op as { kind: string }).kind}`);
}
