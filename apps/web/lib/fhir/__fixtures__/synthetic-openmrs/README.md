# OpenMRS-shaped records (synthetic)

Made up by hand in the shape the OpenMRS FHIR2 module returned on its public dev server
(`dev3.openmrs.org`) on 2026-12-29 (`docs/features/ehr-exchange/research/04-sample-mapping.md`):

- Vital signs come under category `exam`, coded first with the concept uuid (no system), then
  CIEL (`https://cielterminology.org`), sometimes SNOMED. Only diastolic pressure carries a LOINC
  code, and that one (35094-2) isn't a vital-sign code Firstline knows.
- Systolic and diastolic come as two Observations, never one blood pressure reading.
- Units can be words: `DEG C`, `beats/min`, `breaths/min`.
- One `exam` finding that isn't a vital, and one lab result coded with LOINC.

CIEL codes are the public CIEL concepts for these vitals. Names, ids and values are invented.
