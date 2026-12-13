// lib/fhir/scripts/fixtureOutputs.ts
//
// Runs every mapper over the made-up fixtures in __fixtures__/firstline/. Shared by the tests and
// dump-fixtures.ts so the validator sees exactly what the tests check.

import type { Bundle, Location, Organization, Patient, Practitioner } from "../types";
import { patientToFhir } from "../patient";
import { organizationToFhir } from "../organization";
import { locationToFhir } from "../location";
import { practitionerToFhir } from "../practitioner";
import { buildCollectionBundle } from "../bundle";
import context from "../__fixtures__/firstline/context.json";
import patientFull from "../__fixtures__/firstline/patient-full.json";
import patientEmpty from "../__fixtures__/firstline/patient-empty.json";
import organization from "../__fixtures__/firstline/organization.json";
import mission from "../__fixtures__/firstline/mission.json";
import staff from "../__fixtures__/firstline/staff.json";

export const FIXTURE_CONTEXT = { serverUrl: context.serverUrl };
export const FIXTURE_NOW = new Date(context.now);

export interface FixtureOutputs {
  patient: Patient;
  patientEmpty: Patient;
  organization: Organization;
  location: Location;
  practitioner: Practitioner;
  bundle: Bundle;
}

export function buildFixtureOutputs(): FixtureOutputs {
  const patient = patientToFhir(patientFull, FIXTURE_CONTEXT);
  const empty = patientToFhir(patientEmpty, FIXTURE_CONTEXT);
  const org = organizationToFhir(organization, FIXTURE_CONTEXT);
  const location = locationToFhir(mission, FIXTURE_CONTEXT);
  const practitioner = practitionerToFhir(staff, FIXTURE_CONTEXT);
  const bundle = buildCollectionBundle([org, location, practitioner, patient, empty], {
    ...FIXTURE_CONTEXT,
    clock: () => FIXTURE_NOW,
  });
  return { patient, patientEmpty: empty, organization: org, location, practitioner, bundle };
}
