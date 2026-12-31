import { describe, expect, test } from 'bun:test';
import { ADMIN_CATEGORY_LABELS, ADMIN_CATEGORY_ORDER, ADMIN_SECTIONS } from './constants';
import { adminCategoryLabel, adminSectionWords } from './missionWords';

describe('the admin dashboard in the organisation\'s word for "mission"', () => {
  test('with the default word (or none) every label and section reads exactly as before', () => {
    for (const category of ADMIN_CATEGORY_ORDER) {
      expect(adminCategoryLabel(category)).toBe(ADMIN_CATEGORY_LABELS[category]);
      expect(adminCategoryLabel(category, 'mission')).toBe(ADMIN_CATEGORY_LABELS[category]);
    }
    for (const section of ADMIN_SECTIONS) {
      expect(adminSectionWords(section)).toEqual(section);
      expect(adminSectionWords(section, 'mission')).toEqual(section);
    }
  });

  test('Program (a telehealth visitor on the demo, or the Telehealth preset): Programs', () => {
    expect(adminCategoryLabel('missions', 'program')).toBe('Programs');
    expect(adminCategoryLabel('systemTools', 'program')).toBe('System Tools');
    const byId = (id: string) => ADMIN_SECTIONS.find((s) => s.id === id)!;
    expect(adminSectionWords(byId('missions-management'), 'program')).toMatchObject({
      title: 'Programs Management',
      subtitle: 'Create and manage medical programs',
    });
    expect(adminSectionWords(byId('mission-join-requests'), 'program')).toMatchObject({
      title: 'Program Join Requests',
      subtitle: 'Review program join requests',
    });
    // Nothing else changes.
    const others = ADMIN_SECTIONS.filter((s) => s.id !== 'missions-management' && s.id !== 'mission-join-requests');
    for (const s of others) expect(adminSectionWords(s, 'program')).toEqual(s);
  });

  test('an unknown word reads as Mission', () => {
    expect(adminCategoryLabel('missions', 'expedition' as never)).toBe('Missions');
  });
});
