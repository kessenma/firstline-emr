// packages/shared/src/anesthesia/listChanges.test.ts
// The history of the two lists a lead may change: which lists, and which kind of line a save writes.
import { describe, expect, test } from 'bun:test';
import { LEAD_EDITABLE_LISTS, LIST_CHANGE_BY_AS, LIST_CHANGE_KINDS, isLeadEditableList, listChangeKind } from './listChanges';

describe('the lists a lead may change', () => {
  test('the drug list and the templates, and nothing else', () => {
    expect([...LEAD_EDITABLE_LISTS]).toEqual(['drug_list', 'case_templates']);
    expect(isLeadEditableList('drug_list')).toBe(true);
    expect(isLeadEditableList('case_templates')).toBe(true);
    for (const other of ['la_limit_tables', 'org_feature_flags', 'organization_profile', 'surgery_clearance', '', null, 3]) {
      expect(isLeadEditableList(other)).toBe(false);
    }
  });

  test('the stored words', () => {
    expect([...LIST_CHANGE_KINDS]).toEqual(['added', 'changed', 'switched_off', 'switched_on']);
    expect([...LIST_CHANGE_BY_AS]).toEqual(['admin', 'anesthesia_lead']);
  });
});

describe('the kind of a line', () => {
  test('a new row is added; a change of `active` is a switch; anything else is changed', () => {
    expect(listChangeKind(null, { active: true })).toBe('added');
    expect(listChangeKind(undefined, { active: false })).toBe('added');
    expect(listChangeKind({ active: true }, { active: false })).toBe('switched_off');
    expect(listChangeKind({ active: false }, { active: true })).toBe('switched_on');
    expect(listChangeKind({ active: true }, { active: true })).toBe('changed');
    expect(listChangeKind({ active: false }, { active: false })).toBe('changed');
    expect(listChangeKind({ active: 1 }, { active: 0 })).toBe('switched_off');
    expect(listChangeKind({}, {})).toBe('changed');
  });
});
