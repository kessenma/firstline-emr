import { toApiPayload } from '../apiPayload';

describe('toApiPayload', () => {
  // What the phone's create form writes into the local patients table.
  const localPatientRow = {
    id: 'b0b5c1d2-0000-4000-8000-000000000001',
    first_name: 'Lina',
    last_name: 'Saleh',
    phone: JSON.stringify({ countryCode: '+962', phoneNumber: '791234567' }),
    // A pick of specialties made on this phone (db/specialtySql.ts): its own local column.
    specialties_pick: JSON.stringify(['Spine']),
    mission_id: null,
  };

  it('sends phone as an object, the shape the web sends to POST /api/patient', () => {
    const body = JSON.parse(JSON.stringify(toApiPayload('patients', localPatientRow)));
    expect(body.phone).toEqual({ countryCode: '+962', phoneNumber: '791234567' });
    expect(typeof body.phone).toBe('object');
  });

  it('sends the pick as the field `specialties`, an array, for a chart row and a list row', () => {
    for (const table of ['patients', 'patient_list']) {
      const body = toApiPayload(table, localPatientRow);
      expect(body.specialties).toEqual(['Spine']);
      expect(Object.keys(body).filter((k) => /pick/i.test(k))).toEqual([]);
    }
    // On another table a column of that name is not a patient's pick.
    expect(toApiPayload('notes', { specialties_pick: '["Spine"]' })).toEqual({ specialtiesPick: '["Spine"]' });
    expect(toApiPayload('patients', localPatientRow).specialties).toEqual(['Spine']);
  });

  it('camelCases keys, drops id and keeps nulls', () => {
    const body = toApiPayload('patients', localPatientRow);
    expect(body.id).toBeUndefined();
    expect(body.firstName).toBe('Lina');
    expect(body.missionId).toBeNull();
  });

  it('leaves a PATCH without phone alone and a cleared phone as null', () => {
    expect(toApiPayload('patients', { city: 'Irbid' })).toEqual({ city: 'Irbid' });
    expect(toApiPayload('patients', { phone: null })).toEqual({ phone: null });
  });

  it('still decodes note content and leaves plain text alone', () => {
    expect(toApiPayload('notes', { content: '{"subjective":"ok"}' }).content).toEqual({
      subjective: 'ok',
    });
    expect(toApiPayload('notes', { content: 'plain' }).content).toBe('plain');
  });

  it('does not touch text columns of other tables', () => {
    expect(toApiPayload('users', { phone: '{"a":1}' }).phone).toBe('{"a":1}');
  });

  it('passes null data through', () => {
    expect(toApiPayload('patients', null)).toBeNull();
  });

  it('sends a note author as authorID too, the name the doctor-notes route reads', () => {
    const author = '11111111-1111-4111-8111-111111111111';
    const body = toApiPayload('notes', { patient_id: 'p1', author_id: author, content: 'x' });
    expect(body.authorID).toBe(author);
    expect(body.authorId).toBe(author);
  });

  it('adds no author to a note PATCH that did not change it, nor to other tables', () => {
    expect(toApiPayload('notes', { content: 'x' })).toEqual({ content: 'x' });
    expect(toApiPayload('patients', { author_id: 'a' }).authorID).toBeUndefined();
  });
});
