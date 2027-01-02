// The What's new list (W5): the open releases first with their lines under group icons, "(beta)"
// as a Beta tag, the date under each version, earlier versions folded, "New" tags only where
// asked, and the two links (Q6). Lines keep their English order on a right-to-left screen (W9).
import React from 'react';
import { I18nManager, Linking, StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { lineKey, markSeen } from '@firstline/shared/whatsNew';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

import { WhatsNewList } from '../WhatsNewList';
import { whatsNew } from '../../../whatsNew/data';
import { phoneWhatsNew } from '../../../whatsNew/rules';

jest.setTimeout(30_000);

const DOCS = 'https://docs.firstline.care/about/whats-new/#v1.1.0';
const WEB = 'https://org.example.org/whats-new';

/** A TestFlight build of phone 1.0.1, read by an admin: `[Unreleased]`, then 1.1.0; 1.0.0 folded. */
const adminTest = phoneWhatsNew(whatsNew, '1.0.1', true, 'admin');

/** How many drawn elements under `node` carry this testID. */
function hosts(node: { findAll: (f: (n: { type: unknown; props: { testID?: string } }) => boolean) => unknown[] }, id: string): number {
  return node.findAll((n) => typeof n.type === 'string' && n.props.testID === id).length;
}

function lineTexts(view: ReturnType<typeof render>): string[] {
  return view.getAllByTestId('whats-new-line', { includeHiddenElements: true }).map((node) => {
    const text = node.findAll((n) => typeof n.props.children === 'string' && n.props.children.length > 12)[0];
    return text?.props.children as string;
  });
}

describe('WhatsNewList', () => {
  it('shows the open releases with their names, dates and group icons', () => {
    const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.getByText('In testing')).toBeTruthy();
    expect(view.getByText('Version 1.0.1')).toBeTruthy();
    expect(view.getByText('10 Nov 2026')).toBeTruthy();
    // [Unreleased] has added and fixed lines; 1.1.0 added and changed (the admin's web line is not here).
    const unreleased = view.getByTestId('whats-new-release-unreleased');
    expect(hosts(unreleased, 'whats-new-group-added')).toBe(1);
    expect(hosts(unreleased, 'whats-new-group-fixed')).toBe(1);
    expect(hosts(view.getByTestId('whats-new-release-v1.1.0'), 'whats-new-group-changed')).toBe(1);
    // Icons only, no group titles; a screen reader hears the group's word.
    expect(view.queryByText('Added')).toBeNull();
    expect(view.getAllByLabelText('Added').length).toBeGreaterThan(0);
    expect(view.getByLabelText('Fixed')).toBeTruthy();
    expect(lineTexts(view)).toEqual([
      "A What's new sheet once after an update.",
      'Admins see which lines are for admins.',
      'Dates in notes keep their time zone.',
      "Profile shows the app's version and build.",
      'Staff screens say "clinician" where they said "doctor".',
    ]);
  });

  it('"(beta)" becomes a Beta tag', () => {
    const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.queryByText(/\(beta\)/)).toBeNull();
    expect(view.getAllByTestId('whats-new-beta')).toHaveLength(1);
  });

  it('no "New" tags unless asked (the launch sheet)', () => {
    const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.queryAllByTestId('whats-new-new')).toHaveLength(0);
  });

  it('the Profile list tags the lines not in the seen set', () => {
    const seen = markSeen(adminTest.open[1].lines); // read 1.1.0 before; [Unreleased] is new
    const view = render(<WhatsNewList view={adminTest} tagsAgainst={seen} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.getAllByTestId('whats-new-new')).toHaveLength(adminTest.open[0].lines.length);
    expect(hosts(view.getByTestId('whats-new-release-v1.1.0'), 'whats-new-new')).toBe(0);
  });

  it('nothing stored yet: every line is tagged New', () => {
    const view = render(<WhatsNewList view={adminTest} tagsAgainst={null} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.getAllByTestId('whats-new-new')).toHaveLength(adminTest.openLines.length);
  });

  it('earlier versions are folded and open on a tap', () => {
    const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.getByText('Earlier versions')).toBeTruthy();
    expect(view.getByText('Version 1.0.0')).toBeTruthy();
    expect(view.queryByText('Signing out ends your session on the server.')).toBeNull();
    fireEvent.press(view.getByTestId('whats-new-fold-v1.0.0'));
    expect(view.getByText('Signing out ends your session on the server.')).toBeTruthy();
    expect(view.getByTestId('whats-new-group-security')).toBeTruthy();
  });

  it('an App Store build shows no "In testing" section', () => {
    const view = render(<WhatsNewList view={phoneWhatsNew(whatsNew, '1.0.1', false, 'staff')} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.queryByText('In testing')).toBeNull();
    expect(view.getByText('Version 1.0.1')).toBeTruthy();
  });

  it('a version no release names, on a store build: nothing open, the earlier ones folded', () => {
    const view = render(<WhatsNewList view={phoneWhatsNew(whatsNew, '9.9.9', false, 'staff')} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.queryByTestId('whats-new-release-v1.1.0')).toBeNull();
    expect(view.getByTestId('whats-new-fold-v1.1.0')).toBeTruthy();
  });

  it('nothing at all: says so, and the links are still there', () => {
    const empty = { open: [], earlier: [], openLines: [] };
    const view = render(<WhatsNewList view={empty} webUrl={WEB} docsUrl={DOCS} />);
    expect(view.getByTestId('whats-new-empty')).toBeTruthy();
    expect(view.getByText('The full changelog')).toBeTruthy();
  });

  it('the links open the server\'s page and the docs', () => {
    const opened: string[] = [];
    const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} onOpenLink={(url) => opened.push(url)} />);
    fireEvent.press(view.getByText('Changes on the web'));
    fireEvent.press(view.getByText('The full changelog'));
    expect(opened).toEqual([WEB, DOCS]);
  });

  it('by default a link opens in the browser', () => {
    const spy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    spy.mockClear();
    const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
    fireEvent.press(view.getByText('The full changelog'));
    expect(spy).toHaveBeenCalledWith(DOCS);
    spy.mockRestore();
  });

  it('no server known: no web link', () => {
    const view = render(<WhatsNewList view={adminTest} webUrl={null} docsUrl={DOCS} />);
    expect(view.queryByText('Changes on the web')).toBeNull();
  });

  it('right to left: each line keeps its English order', () => {
    const before = I18nManager.isRTL;
    Object.defineProperty(I18nManager, 'isRTL', { configurable: true, value: true });
    try {
      const view = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
      for (const line of view.getAllByTestId('whats-new-line')) {
        expect(StyleSheet.flatten(line.props.style).direction).toBe('ltr');
      }
    } finally {
      Object.defineProperty(I18nManager, 'isRTL', { configurable: true, value: before });
    }
    // Left to right: no direction of its own.
    const ltr = render(<WhatsNewList view={adminTest} webUrl={WEB} docsUrl={DOCS} />);
    expect(StyleSheet.flatten(ltr.getAllByTestId('whats-new-line')[0].props.style).direction).toBeUndefined();
  });

  it('line keys are the text (W11): the seen set works across the release step', () => {
    expect(markSeen(adminTest.open[0].lines)).toContain(lineKey("A What's new sheet once after an update."));
  });
});
