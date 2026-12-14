// lib/fhir/mappers/schemaCompat.ts
//
// Compile-time only: each database row can be passed straight to its outgoing mapper, so a
// schema change that breaks a mapper's input fails `check-types` (same idea as
// lib/fhir/schemaCompat.ts). Type imports are erased at runtime.

import type { Patient as PatientRow, RxOrder } from "@/db/schema/patients";
import type { PatientListItem } from "@/db/schema/patientListItems";
import type { Note } from "@/db/schema/notes";
import type { MedOrder } from "@/db/schema/medOrders";
import type { ListItemRowInput } from "./common";
import type { PatientConditionsInput } from "./patientConditions";
import type { SocialHistoryInput } from "./socialHistory";
import type { NoteRowInput } from "./note";
import type { MedOrderInput } from "./medOrder";
import type { PrescriptionInput, RxOrderItemInput } from "./prescription";
import type { PatientEncounter, PatientObservation, RxOrderItem } from "@/db/schema/encounters";
import type { EncounterRowInput } from "./encounter";
import type { ObservationRowInput } from "./observation";

type Assert<T extends true> = T;
type Fits<Row, Input> = Row extends Input ? true : false;

export type MapperSchemaCompat = [
  Assert<Fits<PatientListItem, ListItemRowInput>>,
  Assert<Fits<PatientRow, PatientConditionsInput>>,
  Assert<Fits<PatientRow, SocialHistoryInput>>,
  Assert<Fits<Note, NoteRowInput>>,
  Assert<Fits<MedOrder, MedOrderInput>>,
  Assert<Fits<RxOrder, PrescriptionInput>>,
  Assert<Fits<PatientEncounter, EncounterRowInput>>,
  Assert<Fits<PatientObservation, ObservationRowInput>>,
  Assert<Fits<RxOrderItem, RxOrderItemInput>>,
];
