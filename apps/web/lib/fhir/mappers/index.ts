// lib/fhir/mappers/index.ts
//
// Outgoing mappers (Firstline row → FHIR R4), one module per record type. Each exports
// `toFhir(row, ctx)` with ctx = MapperContext (lib/fhir/jobs/types.ts). Incoming mappers for
// clinical resources live in lib/fhir/import/ (P2-B).

export * as problem from "./problem";
export * as allergy from "./allergy";
export * as medication from "./medication";
export * as surgery from "./surgery";
export * as familyHistory from "./familyHistory";
export * as listItem from "./listItem";
export * as patientConditions from "./patientConditions";
export * as socialHistory from "./socialHistory";
export * as note from "./note";
export * as careTeam from "./careTeam";
export * as medOrder from "./medOrder";
export * as prescription from "./prescription";
export * as encounter from "./encounter";
export * as observation from "./observation";
export type { ListItemRowInput } from "./common";
