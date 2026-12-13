// lib/fhir/schemaCompat.ts
//
// Compile-time only: proves a database row can be passed straight to each mapper, so a schema
// change that breaks a mapper's input shape fails `check-types`. Type imports are erased at
// runtime; nothing here loads the database code.

import type { Patient as PatientRow } from "@/db/schema/patients";
import type { OrganizationProfileRow } from "@/db/schema/organization";
import type { Mission } from "@/db/schema/missions";
import type { User } from "@/db/schema/users";
import type { PatientRowInput } from "./patient";
import type { OrganizationProfileInput } from "./organization";
import type { MissionInput } from "./location";
import type { StaffInput } from "./practitioner";

type Assert<T extends true> = T;
type Fits<Row, Input> = Row extends Input ? true : false;

export type SchemaCompat = [
  Assert<Fits<PatientRow, PatientRowInput>>,
  Assert<Fits<OrganizationProfileRow, OrganizationProfileInput>>,
  Assert<Fits<Mission, MissionInput>>,
  Assert<Fits<User, StaffInput>>,
];
