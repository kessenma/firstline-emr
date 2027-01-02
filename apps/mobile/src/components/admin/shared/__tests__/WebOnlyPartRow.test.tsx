// WebOnlyPartRow (admin parity D5): names the part, says why it is on the web (shared line), and
// opens the server's web admin in the browser.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { ADMIN_WEB_ONLY_PARTS } from '@firstline/shared/admin';
import { ThemeProvider } from '../../../../contexts/ThemeContext';

const mockBase: { value: string } = { value: 'https://clinic.example.org' };
jest.mock('../../../../config', () => ({ getBaseUrl: () => mockBase.value }));

import { WebOnlyPartRow } from '../WebOnlyPartRow';

describe('WebOnlyPartRow', () => {
  let openURL: jest.SpyInstance;
  beforeEach(() => {
    mockBase.value = 'https://clinic.example.org';
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    openURL.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('says why and opens the web admin at the section', () => {
    const screen = render(
      <ThemeProvider>
        <WebOnlyPartRow part="missions-management/cases-settings" title="Cases settings" />
      </ThemeProvider>,
    );
    expect(screen.getByText('Cases settings')).toBeTruthy();
    expect(screen.getByText(ADMIN_WEB_ONLY_PARTS['missions-management/cases-settings'].why)).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Cases settings: open on the web'));
    expect(openURL).toHaveBeenCalledWith('https://clinic.example.org/admin?section=missions-management');
  });

  it("opens a part's own page", () => {
    const screen = render(
      <ThemeProvider>
        <WebOnlyPartRow
          part="missions-management/anesthesia-settings"
          title="Anesthesia settings"
          path="/anesthesia-settings/m1"
        />
      </ThemeProvider>,
    );
    fireEvent.press(screen.getByLabelText('Anesthesia settings: open on the web'));
    expect(openURL).toHaveBeenCalledWith('https://clinic.example.org/anesthesia-settings/m1');
  });

  it('does nothing without a server address', () => {
    mockBase.value = '';
    const screen = render(
      <ThemeProvider>
        <WebOnlyPartRow part="missions-management/cases-settings" title="Cases settings" />
      </ThemeProvider>,
    );
    fireEvent.press(screen.getByLabelText('Cases settings: open on the web'));
    expect(openURL).not.toHaveBeenCalled();
  });
});
