import { PATIENT_INFO_FIELDS, patientInfoPatchBody, type PatientInfoForm } from '../patientInfoPatch';

const blank = Object.fromEntries(PATIENT_INFO_FIELDS.map(f => [f, ''])) as PatientInfoForm;
const started: PatientInfoForm = { ...blank, city: 'Irbid', email: 'x@example.test', country: 'Jordan' };

describe('patientInfoPatchBody (ST-12)', () => {
  it('sends only the field that changed', () => {
    expect(patientInfoPatchBody(started, { ...started, city: 'Amman' })).toEqual({ city: 'Amman' });
  });

  it("leaves a mission alone that the form never touched (a colleague's assignment stays)", () => {
    // The form opened with no mission; someone assigned one meanwhile; this edit is the city.
    const body = patientInfoPatchBody(started, { ...started, city: 'Amman' });
    expect(body).not.toHaveProperty('missionId');
    expect(body).not.toHaveProperty('hospital');
  });

  it('sends a cleared field as null', () => {
    expect(patientInfoPatchBody(started, { ...started, email: '' })).toEqual({ email: null });
  });

  it('sends nothing when nothing changed (spaces only count as no change)', () => {
    expect(patientInfoPatchBody(started, { ...started, city: ' Irbid ' })).toEqual({});
  });

  it('sends a mission picked in the form', () => {
    expect(patientInfoPatchBody(started, { ...started, missionId: 'm-1' })).toEqual({ missionId: 'm-1' });
  });
});
