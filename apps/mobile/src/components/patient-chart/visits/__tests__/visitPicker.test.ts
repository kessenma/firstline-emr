// The visit picker on the phone's note and prescription forms (Q110).
// Dates are built with local-time constructors so the tests pass in any time zone.
import type { EncounterRow } from '@firstline/shared/visits';
import {
  NO_VISIT,
  RX_VISIT_WAIT_ATTEMPTS,
  chosenVisitId,
  defaultVisitId,
  isUnknownVisitError,
  isVisitOnlyOnPhone,
  rxVisitStep,
  visitIdFromPicker,
  visitOptionLabel,
  visitOptions,
} from '../visitPicker';

function visit(over: Partial<EncounterRow>): EncounterRow {
  return {
    id: 'v1',
    patientId: 'p1',
    class: 'AMB',
    status: 'in_progress',
    startAt: new Date(2026, 11, 14, 9, 0).toISOString(),
    endAt: null,
    reasonText: null,
    missionId: null,
    videoCallSessionId: null,
    source: 'clinician',
    recordedById: 'u1',
    recordedByName: 'Dr. Test',
    note: null,
    createdAt: new Date(2026, 11, 14, 9, 0).toISOString(),
    updatedAt: new Date(2026, 11, 14, 9, 0).toISOString(),
    ...over,
  };
}

const NOW = new Date(2026, 11, 14, 11, 30);

describe('visit picker choices', () => {
  it('starts with No visit and labels visits like the web', () => {
    const opts = visitOptions(
      [visit({ id: 'a', reasonText: 'Cough' }), visit({ id: 'b', class: 'VR', startAt: new Date(2026, 11, 10, 8).toISOString() })],
      null,
    );
    expect(opts.map((o) => o.value)).toEqual([NO_VISIT, 'a', 'b']);
    // Q12: the month by name in English too, as on the web
    expect(opts[1].label).toBe('14 Dec 2026 · In person · Cough');
    expect(opts[2].label).toBe('10 Dec 2026 · Video');
  });

  it('leaves removed visits out but keeps the one a note already points at', () => {
    const opts = visitOptions([visit({ id: 'a' }), visit({ id: 'gone', status: 'entered_in_error' })], 'gone');
    expect(opts.map((o) => [o.value, o.label])).toEqual([
      [NO_VISIT, 'No visit'],
      ['gone', 'A removed visit'],
      ['a', visitOptionLabel(visit({ id: 'a' }))],
    ]);
  });

  it('maps the picker value back to an id', () => {
    expect(visitIdFromPicker(NO_VISIT)).toBeNull();
    expect(visitIdFromPicker('')).toBeNull();
    expect(visitIdFromPicker('a')).toBe('a');
  });
});

describe('visit picker default', () => {
  it("is today's open visit", () => {
    const today = visit({ id: 'today' });
    const finished = visit({ id: 'done', status: 'finished' });
    const older = visit({ id: 'old', startAt: new Date(2026, 11, 13, 9).toISOString() });
    expect(defaultVisitId([older, finished, today], NOW)).toBe('today');
  });

  it('is no visit when none is open today', () => {
    expect(defaultVisitId([visit({ id: 'done', status: 'finished' })], NOW)).toBeNull();
    expect(defaultVisitId([], NOW)).toBeNull();
  });

  it("follows the clinician's choice once made, No visit included", () => {
    expect(chosenVisitId(undefined, 'today')).toBe('today');
    expect(chosenVisitId(null, 'today')).toBeNull();
    expect(chosenVisitId('other', 'today')).toBe('other');
  });
});

describe('prescription with a visit made on this phone', () => {
  const unknown = { status: 400, error: 'encounterId names no visit of this patient' };

  it('knows a visit that has not reached the server', () => {
    expect(isVisitOnlyOnPhone(visit({ recordedById: null }))).toBe(true);
    expect(isVisitOnlyOnPhone(visit({}))).toBe(false);
    expect(isVisitOnlyOnPhone(visit({ recordedById: null, source: 'openemr' as EncounterRow['source'] }))).toBe(false);
  });

  it('is done on a 2xx', () => {
    expect(rxVisitStep({ status: 201 }, { visitOnlyOnPhone: true, attempt: 0 })).toEqual({ kind: 'done' });
  });

  it('waits for the visit upload a few times, then says so', () => {
    for (let attempt = 0; attempt < RX_VISIT_WAIT_ATTEMPTS; attempt++) {
      expect(rxVisitStep(unknown, { visitOnlyOnPhone: true, attempt })).toEqual({ kind: 'wait' });
    }
    const last = rxVisitStep(unknown, { visitOnlyOnPhone: true, attempt: RX_VISIT_WAIT_ATTEMPTS });
    expect(last).toEqual({
      kind: 'fail',
      message: "The visit hasn't reached the server yet. Try again in a moment, or choose No visit.",
    });
  });

  it("doesn't wait for a visit the server should already have", () => {
    expect(rxVisitStep(unknown, { visitOnlyOnPhone: false, attempt: 0 })).toMatchObject({ kind: 'fail' });
  });

  it('leaves other failures to the caller', () => {
    expect(rxVisitStep({ status: 400, error: 'Missing required fields' }, { visitOnlyOnPhone: true, attempt: 0 })).toBeNull();
    expect(rxVisitStep({ status: 0, error: 'Network request failed' }, { visitOnlyOnPhone: true, attempt: 0 })).toBeNull();
    expect(isUnknownVisitError(403, 'encounterId')).toBe(false);
  });
});
