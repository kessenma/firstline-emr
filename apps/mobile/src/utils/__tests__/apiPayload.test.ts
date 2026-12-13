import { toApiPayload } from '../apiPayload';

describe('toApiPayload', () => {
  // What the phone's create form writes into the local patients table.
  const localPatientRow = {
    id: 'b0b5c1d2-0000-4000-8000-000000000001',
    first_name: 'Lina',
    last_name: 'Saleh',
    phone: JSON.stringify({ countryCode: '+962', phoneNumber: '791234567' }),
    specialties: JSON.stringify(['Spine']),
    mission_id: null,
  };

  it('sends phone as an object, the shape the web sends to POST /api/patient', () => {
    const body = JSON.parse(JSON.stringify(toApiPayload('patients', localPatientRow)));
    expect(body.phone).toEqual({ countryCode: '+962', phoneNumber: '791234567' });
    expect(typeof body.phone).toBe('object');
  });

  it('sends specialties as an array', () => {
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
});
