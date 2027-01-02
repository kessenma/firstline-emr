// apps/web/components/ui/Table/filters.ts

import { PATIENT_PRIORITY_VALUES } from '@firstline/shared/patient';

export const PRIORITIES = PATIENT_PRIORITY_VALUES as readonly string[];

// Statuses come from the organization's status set: hooks/usePatientStatusSet.ts (org-modules D5).

export const EXPAND_OPTIONS = ["Expand All", "Collapse All"];