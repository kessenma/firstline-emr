// packages/shared/src/demo/entrySetup.ts
//
// The demo entry's kinds for an answer to "Surgical missions or telehealth?" (org-modules D14;
// docs/features/specialties-and-demo-entry, "The demo entry"). The seeded clinician is
// orthopedic, so the entry offered orthopedic specialties to a visitor who had just answered
// "Telehealth". A kind may now carry `forSetup`: for that answer its field and names are those
// (Medicine for telehealth). The web's wizard (components/demo/demoEntry.ts), the phone's
// (utils/demoWizard.ts) and the server's check of a request (lib/demo/entryChoice.ts) all read a
// kind through `kindForSetup`, so what is offered and what is taken can't drift. Without an
// answer, and for an answer the kind lists nothing for, the kind is as it was.

import { isDemoSetup, type DemoSetup } from './setup';

/** What these read of a kind: the entry's (types.ts, DemoEntryKind) or the server's own list. */
export interface KindWithSetups {
  field?: string;
  specialties?: readonly string[];
  forSetup?: Partial<Record<DemoSetup, { field?: string; specialties?: readonly string[] }>>;
  notFor?: readonly DemoSetup[];
}

/**
 * Is the kind offered after `setup`? Not after an answer it lists in `notFor` (the anesthesia
 * clinician after "Telehealth": the anesthesia record needs surgery). Without an answer every
 * kind is, as before the question existed.
 */
export function kindOfferedAfter(kind: KindWithSetups, setup: DemoSetup | null | undefined): boolean {
  if (!isDemoSetup(setup)) return true;
  return !(Array.isArray(kind.notFor) && kind.notFor.includes(setup));
}

/** The kind as offered after `setup`: its field and names for that answer when it lists them. */
export function kindForSetup<K extends KindWithSetups>(
  kind: K,
  setup: DemoSetup | null | undefined,
): K {
  if (!isDemoSetup(setup)) return kind;
  const instead = kind.forSetup?.[setup];
  if (!instead || typeof instead !== 'object') return kind;
  const names = Array.isArray(instead.specialties) && instead.specialties.length > 0 ? instead.specialties : null;
  return {
    ...kind,
    ...(typeof instead.field === 'string' && instead.field.trim() !== '' ? { field: instead.field } : {}),
    ...(names ? { specialties: [...names] } : {}),
  } as K;
}

/** Every specialty name a kind offers for any answer (its own first), once each. */
export function kindNamesForAnySetup(kind: KindWithSetups): string[] {
  const names = [...(kind.specialties ?? [])];
  for (const instead of Object.values(kind.forSetup ?? {})) {
    for (const name of instead?.specialties ?? []) if (!names.includes(name)) names.push(name);
  }
  return names;
}
