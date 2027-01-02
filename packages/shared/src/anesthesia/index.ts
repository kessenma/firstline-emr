// packages/shared/src/anesthesia/index.ts
// The anesthesia record's shared logic and contract (docs/features/anesthesia/contract.md).
// Pure: no React, no database. The phone and the web app both read a case through these.
//
// Nothing here advises on a dose or reacts to a reading. The one comparison with a limit is the
// local anesthetic check (localAnestheticLimits.ts), which is off until a clinician picks a table.
export * from './types';
export * from './api';
export * from './web';
export * from './caseShape';
export * from './facts';
export * from './listLine';
export * from './rules';
export * from './catalog';
export * from './checklist';
export * from './clock';
export * from './entries';
export * from './forms';
export * from './grid';
export * from './localAnestheticLimits';
export * from './limitChoiceSave';
export * from './missing';
export * from './reader';
export * from './reminders';
export * from './rounds';
export * from './setup';
export * from './caseMission';
export * from './steps';
export * from './summary';
export * from './timers';
export * from './totals';
// Round 2 (docs/features/anesthesia/round-2/contract.md): the stored shapes of Phase 5.
export * from './shortCase';
export * from './infusions';
export * from './handoffs';
// Round 2, Phase 5B: the entry tables the server's routes take, and the lead's rights.
export * from './serverEntries';
export * from './leadRights';
export * from './requests';
export * from './requestViews';
export * from './missionSettings';
// Drugs on a mission, phases DR2 and DR2A: the sheet's row, its save and who keeps it.
export * from './drugSheet';
// Drugs on a mission, phase DR4: the names a person can tick as needed, and where each came from.
export * from './drugNames';
export * from './listChanges';
// Round 2, Phase 6C: the History of the two lists and the admin's switch, as a person reads them.
export * from './listHistory';
export * from './templateButtons';
// Round 2, Phase 6: the words and the form of a mission's Anesthesia settings page.
export * from './settingsPage';
