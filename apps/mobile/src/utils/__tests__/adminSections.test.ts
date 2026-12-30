// apps/mobile/src/utils/__tests__/adminSections.test.ts
//
// The phone's admin section list is built from the shared one (@firstline/shared/admin,
// docs/features/admin-parity M0): titles and subtitles come from there, the phone keeps
// only the order, icons and views.
import fs from 'fs';
import path from 'path';
import {
  ADMIN_CATEGORY_LABELS,
  ADMIN_CATEGORY_ORDER,
  ADMIN_SECTIONS,
  PHONE_ONLY_ADMIN_SECTIONS,
} from '@firstline/shared/admin';
import {
  PHONE_ADMIN_SECTIONS,
  PHONE_ADMIN_SECTION_ORDER,
  PHONE_ONLY_PLACES,
  adminHelpLines,
  adminListRows,
  adminRowIndex,
  adminSectionGroups,
  adminSectionMatches,
  phoneAdminSection,
  phoneSectionShown,
} from '../adminSections';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
// Read as text: importing them would pull in every admin view.
const dashboard = read('components/admin/AdminDashboardView.tsx');
const views = read('components/admin/sectionComponents.tsx');

describe('the phone admin section list', () => {
  it("is the web's order, with the phone-only sections where they fit (M7)", () => {
    // The web lists the shared sections in the shared list's order, under ADMIN_CATEGORY_ORDER
    // (apps/web/components/adminDashboard/sectionRegistry.ts follows the same list).
    const webOrder = ADMIN_CATEGORY_ORDER.flatMap(c =>
      ADMIN_SECTIONS.filter(s => s.category === c && s.onPhone !== 'none').map(s => s.appId),
    );
    const expected = [...webOrder];
    for (const [id, after] of Object.entries(PHONE_ONLY_PLACES)) {
      expected.splice(expected.indexOf(after) + 1, 0, id);
    }
    expect([...PHONE_ADMIN_SECTION_ORDER]).toEqual(expected);
    // Said in words, for the reader: where the phone-only ones are.
    expect(PHONE_ONLY_PLACES).toEqual({
      userLogs: 'pwReset',
      patientMedia: 'imageStorage',
      testing: 'verifyAuthMigration',
    });
    expect(Object.keys(PHONE_ONLY_PLACES).sort()).toEqual(PHONE_ONLY_ADMIN_SECTIONS.map(s => s.appId).sort());
  });

  it('keeps each category together, in ADMIN_CATEGORY_ORDER', () => {
    const categories = PHONE_ADMIN_SECTIONS.map(s => s.category);
    const runs = categories.filter((c, i) => i === 0 || categories[i - 1] !== c);
    expect(runs).toEqual(ADMIN_CATEGORY_ORDER.filter(c => categories.includes(c)));
    // A phone-only section sits in the category of the one it follows.
    for (const [id, after] of Object.entries(PHONE_ONLY_PLACES)) {
      expect(phoneAdminSection(id)?.category).toBe(phoneAdminSection(after)?.category);
    }
    // Testing is last of System Tools, as the web adds its server-rendered section.
    const tools = PHONE_ADMIN_SECTIONS.filter(s => s.category === 'systemTools').map(s => s.id);
    expect(tools[tools.length - 1]).toBe('testing');
  });

  it('has every shared section the phone has, and marks the rest link or none', () => {
    const onPhone = ADMIN_SECTIONS.filter(s => s.onPhone !== 'none').map(s => s.appId);
    const phoneOnly = PHONE_ONLY_ADMIN_SECTIONS.map(s => s.appId);
    expect([...PHONE_ADMIN_SECTION_ORDER].sort()).toEqual([...onPhone, ...phoneOnly].sort());
    for (const s of ADMIN_SECTIONS) {
      if (s.onPhone === 'none') {
        expect((PHONE_ADMIN_SECTION_ORDER as readonly string[]).includes(s.appId)).toBe(false);
      }
    }
  });

  it('takes titles and subtitles from the shared list', () => {
    expect(PHONE_ADMIN_SECTIONS).toHaveLength(PHONE_ADMIN_SECTION_ORDER.length);
    for (const s of PHONE_ADMIN_SECTIONS) {
      const shared =
        ADMIN_SECTIONS.find(x => x.appId === s.id) ??
        PHONE_ONLY_ADMIN_SECTIONS.find(x => x.appId === s.id);
      expect(shared).toBeDefined();
      expect(s.title).toBe(shared!.title);
      expect(s.subtitle).toBe(shared!.subtitle);
    }
    expect(phoneAdminSection('pwReset')?.title).toBe('Password & 2FA Reset');
    expect(phoneAdminSection('existing')?.title).toBe('Existing Clinicians & Triage');
    expect(phoneAdminSection('nothing')).toBeNull();
  });

  it('has a view and an icon for every section, in one file', () => {
    for (const id of PHONE_ADMIN_SECTION_ORDER) {
      expect(views).toMatch(new RegExp(`^  ${id}: \\{ icon: [A-Za-z0-9]+, render: `, 'm'));
    }
    // The dashboard writes no titles of its own and has no placeholder for missing sections.
    expect(dashboard).not.toMatch(/title: '/);
    expect(dashboard).not.toContain('component will be implemented here');
    expect(dashboard).toContain('PHONE_ADMIN_SECTIONS');
  });
});

describe('the help modal', () => {
  it('lists every phone section, with its title and subtitle', () => {
    const lines = adminHelpLines();
    expect(lines).toHaveLength(PHONE_ADMIN_SECTIONS.length);
    PHONE_ADMIN_SECTIONS.forEach((s, i) => {
      expect(lines[i]).toBe(`• ${s.title} - ${s.subtitle}`);
    });
  });

  it('is what the dashboard shows', () => {
    // M6e: the dashboard passes the sections it lists (Testing only where test accounts are on).
    expect(dashboard).toContain('adminHelpLines(');
    expect(dashboard).toContain('phoneSectionShown(s.id, { testAccountsOn })');
    expect(dashboard).not.toContain('Existing Users - View and manage active users');
  });
});

describe('sections listed on this server', () => {
  it('lists Testing only where the server has test accounts on; every other section always', () => {
    expect(phoneSectionShown('testing', { testAccountsOn: false })).toBe(false);
    expect(phoneSectionShown('testing', { testAccountsOn: true })).toBe(true);
    for (const id of PHONE_ADMIN_SECTION_ORDER.filter(x => x !== 'testing')) {
      expect(`${id}: ${phoneSectionShown(id, { testAccountsOn: false })}`).toBe(`${id}: true`);
    }
    // The dashboard filters with it and asks the server only off a demo.
    expect(dashboard).toContain('useTestAccountsOn(isDemo, refreshCount)');
  });
});

describe('search (M7)', () => {
  const org = phoneAdminSection('organizationProfile')!;

  it('matches the title, the subtitle and the category, ignoring case', () => {
    expect(adminSectionMatches(org, 'ORGANIZATION PRO')).toBe(true); // title
    expect(adminSectionMatches(org, 'contact details')).toBe(true); // subtitle
    const pwReset = phoneAdminSection('pwReset')!;
    expect(adminSectionMatches(pwReset, 'user management')).toBe(true); // category
    expect(adminSectionMatches(pwReset, 'organization')).toBe(false);
    expect(adminSectionMatches(pwReset, '   ')).toBe(true); // no search
  });

  it('finds every section of a category by its name', () => {
    const found = PHONE_ADMIN_SECTIONS.filter(s => adminSectionMatches(s, 'system tools')).map(s => s.id);
    expect(found).toEqual(PHONE_ADMIN_SECTIONS.filter(s => s.category === 'systemTools').map(s => s.id));
  });

  it('is what the dashboard filters with', () => {
    expect(dashboard).toContain('adminListRows(shownSections, debouncedSearchTerm)');
  });
});

describe('the rows of the list (M7)', () => {
  it('puts a heading over each category, in ADMIN_CATEGORY_ORDER', () => {
    const rows = adminListRows(PHONE_ADMIN_SECTIONS, '');
    const headings = rows.filter(r => r.type === 'heading');
    expect(headings.map(r => (r.type === 'heading' ? r.label : ''))).toEqual(
      ADMIN_CATEGORY_ORDER.map(c => ADMIN_CATEGORY_LABELS[c]),
    );
    expect(headings.map(r => r.type === 'heading' && r.first)).toEqual(headings.map((_, i) => i === 0));
    // Every section once, in the phone's order, each under its own heading.
    const ids = rows.flatMap(r => (r.type === 'section' ? [r.section.id] : []));
    expect(ids).toEqual([...PHONE_ADMIN_SECTION_ORDER]);
    let current = '';
    for (const r of rows) {
      if (r.type === 'heading') current = r.category;
      else expect(`${r.section.id}: ${r.section.category}`).toBe(`${r.section.id}: ${current}`);
    }
    // Keys are unique (a FlatList needs them so).
    expect(new Set(rows.map(r => r.key)).size).toBe(rows.length);
  });

  it('shows only the headings of categories with a match while searching', () => {
    const rows = adminListRows(PHONE_ADMIN_SECTIONS, 'legal');
    expect(rows.map(r => (r.type === 'heading' ? `# ${r.label}` : r.section.id))).toEqual([
      '# Organization',
      'legalDocuments',
    ]);
    expect(adminListRows(PHONE_ADMIN_SECTIONS, 'zzz')).toEqual([]);
  });

  it('finds the row of a section, after the headings', () => {
    const rows = adminListRows(PHONE_ADMIN_SECTIONS, '');
    const i = adminRowIndex(rows, 'createUser');
    expect(i).toBe(1);
    const legal = adminRowIndex(rows, 'legalDocuments');
    expect(rows[legal].type === 'section' && rows[legal].section.id).toBe('legalDocuments');
    expect(adminRowIndex(rows, 'nothing')).toBe(-1);
  });

  it('groups the sections for the jump sheet, leaving empty categories out', () => {
    const groups = adminSectionGroups(PHONE_ADMIN_SECTIONS.filter(s => s.id !== 'userFeedback'));
    expect(groups.map(g => g.category)).toEqual(ADMIN_CATEGORY_ORDER.filter(c => c !== 'feedback'));
    expect(groups[0].sections[0].id).toBe('createUser');
  });
});

describe('links between sections (M7)', () => {
  it('hands every section a way to open another section in the app', () => {
    expect(views).toContain('openSection: (id: PhoneAdminSectionId) => void;');
    expect(dashboard).toContain('view.render({ isDemo, openEmail: initialEmail, openSection: openSectionById })');
    expect(views).toContain("onOpenAppearance={() => openSection('appearance')}");
  });

  it('opens no section on the web that the phone has', () => {
    // A section's link to the web admin is only for web-only parts (WebOnlyPartRow, D5) and
    // the checklist's steps (stepDestination picks the app's section when there is one).
    const dir = path.join(__dirname, '..', '..', 'components', 'admin');
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) {
          if (e.name !== '__tests__') walk(full);
        } else if (/\.tsx?$/.test(e.name)) files.push(full);
      }
    };
    walk(dir);
    const users = files.filter(f => fs.readFileSync(f, 'utf8').includes('webAdminSectionUrl('));
    expect(users).toEqual([]);
  });
});

describe('the dashboard shell (M7)', () => {
  it('shows the jump row first in the list, and nothing new fixed on screen (D9)', () => {
    // The jump row heads the list's header (it scrolls away), before the reminder and the
    // checklist; the fixed header above the list is unchanged.
    const header = dashboard.slice(dashboard.indexOf('const listHeader'));
    expect(header.indexOf('<AdminJumpRow')).toBeLessThan(header.indexOf('<CodeListNoticesCard'));
    expect(header.indexOf('<CodeListNoticesCard')).toBeLessThan(header.indexOf('<SetupChecklistCard'));
    expect(dashboard).toContain('ListHeaderComponent={listHeader}');
  });

  it('reloads the open section on a pull to refresh, and says so in the help', () => {
    // The open section's view is keyed by the refresh count, so it is drawn afresh and its
    // view model loads again (Beta Features included).
    expect(dashboard).toContain('key={`${section.id}:${refreshCount}`}');
    expect(dashboard).toContain('setRefreshCount(n => n + 1)');
    expect(dashboard).toContain('useCodeListNoticesReminder(refreshCount)');
    expect(dashboard).toMatch(/to load the open section again\s+from the server and this phone/);
  });

  it('starts a new search at the top, and lands on a section opened from another', () => {
    // Seen on the simulator: a search typed while far down an open section showed an empty
    // screen (the matches were above), and "Open Appearance" stopped past Appearance because
    // Organization Profile above it folded away after the first scroll.
    expect(dashboard).toContain(
      'if (debouncedSearchTerm.trim()) listRef.current?.scrollToOffset({ offset: 0, animated: false });',
    );
    expect(dashboard).toContain('requestAnimationFrame(scroll);');
    expect(dashboard).toContain('setTimeout(scroll, 450);');
  });
});
