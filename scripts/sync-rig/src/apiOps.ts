// scripts/sync-rig/src/apiOps.ts
// The requests behind a scenario's API steps. One place builds them, so a web user (the rig's
// own client, src/server.ts) and a phone's online-only screens (src/phone/main.ts) send the
// same thing through the same routes.
import type { ApiOp, Role } from './scenario';
import type { LocalWrite } from './phone/writes';

export interface ApiContext {
  /** The acting account. */
  selfId: string;
  selfEmail: string;
  selfName?: string;
  /** Every account of the scenario: role → user id. */
  users: Partial<Record<Role, string>>;
  /** The two specialty names the scenario calls S1 and S2. */
  specialties: { S1: string; S2: string };
}

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Relative to the server's `/api`. */
  path: string;
  body?: unknown;
}

export interface ApiAnswer {
  status: number;
  body: any;
}

export type Send = (req: ApiRequest) => Promise<ApiAnswer>;

export interface ApiResult {
  /** The status of the request that mattered (the last one sent). 0: nothing reached a server. */
  status: number;
  skipped?: string;
  /** What should be on the server when the status is 2xx. */
  writes: LocalWrite[];
  body?: any;
}

const spec = (ctx: ApiContext, names: readonly (string | null | undefined)[]): string[] =>
  names.filter((n): n is string => !!n).map((n) => (n === 'S1' ? ctx.specialties.S1 : n === 'S2' ? ctx.specialties.S2 : n));

const CAMEL_TO_COLUMN: Record<string, string> = {
  firstName: 'first_name',
  lastName: 'last_name',
  status: 'status',
  priority: 'priority',
  dashboardNotes: 'dashboard_notes',
  chiefComplaint: 'chief_complaint',
};

/** The single request for the ops that need only one, or null. Used by the phone too. */
export function apiRequestFor(op: ApiOp, ctx: ApiContext): ApiRequest | null {
  switch (op.kind) {
    case 'api.patient.create':
      return {
        method: 'POST',
        path: '/patient',
        body: {
          id: op.id,
          firstName: op.firstName,
          lastName: op.lastName,
          language: 'English',
          country: 'Jordan',
          city: 'Rigtown',
          chiefComplaint: 'made-up complaint',
          specialties: spec(ctx, [op.specialty]),
        },
      };
    case 'api.patient.edit':
      return { method: 'PATCH', path: `/patient/${op.id}`, body: { ...op.fields } };
    case 'api.patient.specialties':
      return { method: 'PATCH', path: `/patient/${op.id}`, body: { specialties: spec(ctx, op.specialties) } };
    case 'api.note.save':
      return {
        method: 'PATCH',
        path: `/patient/${op.patientId}/notes/doctor-notes`,
        body: {
          noteId: op.id,
          noteType: 'blank',
          content: { noteField: op.text },
          email: ctx.selfEmail,
          authorName: ctx.selfName ?? 'Rig User',
          authorId: ctx.selfId,
          draft: op.draft,
          lastEditorId: ctx.selfId,
          lastEditorName: ctx.selfName ?? 'Rig User',
        },
      };
    // The web's Publish button (CombinedNotesViewModel.ts, publishNote): nothing but the switch.
    case 'api.note.publish':
      return {
        method: 'PATCH',
        path: `/patient/${op.patientId}/notes/doctor-notes`,
        body: { noteId: op.id, draft: false, lastEditorId: ctx.selfId, lastEditorName: ctx.selfName ?? 'Rig User' },
      };
    case 'api.list.add':
      return { method: 'POST', path: `/patient/${op.patientId}/list-items`, body: { items: [{ id: op.id, kind: op.listKind, text: op.text }] } };
    case 'api.list.edit':
      return { method: 'PATCH', path: `/patient/${op.patientId}/list-items/${op.id}`, body: { note: op.note } };
    case 'api.team.join':
      return {
        method: 'POST',
        path: '/patient/care-team',
        body: { id: op.id, patientId: op.patientId, userId: ctx.selfId, role: op.role, isLead: op.lead, assignedAt: new Date().toISOString(), assignedBy: ctx.selfId },
      };
    case 'api.look.start':
      return { method: 'POST', path: `/patient/${op.patientId}/chart-look`, body: { reason: op.reason } };
    case 'api.medorder.create':
      return {
        method: 'POST',
        path: `/patient/${op.patientId}/medications/med-order`,
        body: {
          doctorSpecialty: ctx.specialties.S1,
          patientName: 'Rig Patient',
          patientPhone: '0000000',
          patientCity: 'Rigtown',
          patientCountry: 'Jordan',
          orderDate: new Date().toISOString(),
          validated: false,
          medications: [{ diagnosis: 'made-up', medication: op.text, dosage: '1', frequency: 'daily', quantity: '1' }],
        },
      };
    case 'api.rx.create':
      return {
        method: 'POST',
        path: `/patient/${op.patientId}/medications/rx-order`,
        body: {
          doctorSpecialty: ctx.specialties.S1,
          validTill: new Date(Date.now() + 30 * 86_400_000).toISOString(),
          city: 'Rigtown',
          prescriptions: [{ medication: op.text, dosage: '1', frequency: 'daily', diagnosis: 'made-up' }],
        },
      };
    case 'api.settings.set':
      return { method: 'PATCH', path: `/user-settings/${ctx.selfId}`, body: { [op.field]: op.value } };
    case 'admin.approve':
      return ctx.users[op.who] ? { method: 'POST', path: '/admin/POST/approve-users', body: { userIds: [ctx.users[op.who]] } } : null;
    case 'admin.deny':
      return ctx.users[op.who] ? { method: 'POST', path: '/admin/POST/deny-existing-users', body: { userIds: [ctx.users[op.who]] } } : null;
    case 'admin.reapprove':
      return ctx.users[op.who] ? { method: 'POST', path: '/admin/POST/re-approve-users', body: { userIds: [ctx.users[op.who]] } } : null;
    case 'admin.signOutPhones':
      return ctx.users[op.who] ? { method: 'POST', path: '/admin/POST/sign-out-phones', body: { userId: ctx.users[op.who] } } : null;
    case 'admin.patient.delete':
      return { method: 'DELETE', path: `/admin/patients/delete?id=${op.id}` };
    case 'admin.beta':
      return { method: 'POST', path: '/admin/POST/beta-features', body: { key: op.key, enabled: op.enabled } };
    case 'api.anes.assessment': {
      const now = new Date().toISOString();
      return {
        method: 'POST',
        path: '/anesthesia/assessments',
        body: { id: op.id, patientId: op.patientId, caseId: op.caseId ?? null, happenedAt: now, enteredAt: now, deviceId: 'web', asaClass: op.asaClass, ready: true },
      };
    }
    default:
      return null;
  }
}

/** What a 2xx answer to this op should leave on the server. */
function writesFor(op: ApiOp, ctx: ApiContext): LocalWrite[] {
  switch (op.kind) {
    case 'api.patient.create':
      return [{ table: 'patients', id: op.id, kind: 'insert', cols: { first_name: op.firstName, last_name: op.lastName }, patientId: op.id }];
    case 'api.patient.edit': {
      const cols: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(op.fields)) cols[CAMEL_TO_COLUMN[k] ?? k] = v;
      return [{ table: 'patients', id: op.id, kind: 'update', cols, patientId: op.id }];
    }
    case 'api.note.save':
      return [{ table: 'notes', id: op.id, kind: 'update', cols: { content: JSON.stringify({ noteField: op.text }), draft: op.draft ? 1 : 0 }, patientId: op.patientId }];
    case 'api.note.publish':
      return [{ table: 'notes', id: op.id, kind: 'update', cols: { draft: 0 }, patientId: op.patientId }];
    case 'api.list.add':
      return [{ table: 'patient_list_items', id: op.id, kind: 'insert', cols: { text: op.text, kind: op.listKind }, patientId: op.patientId }];
    case 'api.list.edit':
      return [{ table: 'patient_list_items', id: op.id, kind: 'update', cols: { note: op.note }, patientId: op.patientId }];
    case 'admin.patient.delete':
      return [{ table: 'patients', id: op.id, kind: 'delete', cols: {}, patientId: op.id }];
    case 'api.anes.assessment':
      return [{ table: 'anesthesia_assessments', id: op.id, kind: 'insert', cols: { asa_class: op.asaClass }, patientId: op.patientId }];
    default:
      return [];
  }
}

/** Run an API op: usually one request, a lookup first where the route needs a server id. */
export async function runApiOp(op: ApiOp, ctx: ApiContext, send: Send): Promise<ApiResult> {
  if (op.kind === 'api.team.leave') {
    const list = await send({ method: 'GET', path: `/patient/care-team?patientId=${op.patientId}` });
    if (list.status !== 200) return { status: list.status, writes: [], skipped: 'could not read the care team' };
    const mine = (list.body?.careTeam ?? []).find((m: any) => m.userId === ctx.selfId);
    if (!mine) return { status: 0, writes: [], skipped: 'not on this care team' };
    const res = await send({ method: 'DELETE', path: `/patient/care-team?id=${mine.id}` });
    return { status: res.status, writes: [], body: res.body };
  }
  if (op.kind === 'api.message.send') {
    const to = ctx.users[op.to];
    if (!to || to === ctx.selfId) return { status: 0, writes: [], skipped: 'nobody to write to' };
    const thread = await send({ method: 'POST', path: '/internal-messages/direct', body: { participantId: to } });
    const threadId = thread.body?.thread?.id ?? thread.body?.threadId ?? thread.body?.id;
    if (thread.status >= 300 || !threadId) return { status: thread.status, writes: [], skipped: 'no thread' };
    const res = await send({ method: 'POST', path: `/internal-messages/${threadId}`, body: { text: op.text, type: 'text' } });
    return { status: res.status, writes: [], body: res.body };
  }
  const req = apiRequestFor(op, ctx);
  if (!req) return { status: 0, writes: [], skipped: 'nothing to send' };
  const res = await send(req);
  const ok = res.status >= 200 && res.status < 300;
  return { status: res.status, writes: ok ? writesFor(op, ctx) : [], body: res.body };
}
