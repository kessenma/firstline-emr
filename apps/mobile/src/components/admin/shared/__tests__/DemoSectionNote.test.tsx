// The note a demo shows in place of an admin section it doesn't run: what the section does, in
// the web's words (from @firstline/shared/admin), then "Not available in the demo".
import React from 'react';
import { render } from '@testing-library/react-native';
import { DEMO_ADMIN_SECTION_DESCRIPTIONS } from '@firstline/shared/admin';
import { DEMO_BLOCKED_MESSAGE } from '../../../../utils/demoBlocked';
import { demoAdminSectionNote } from '../../../../utils/demoAdminSections';

jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
}));

import { DemoSectionNote } from '../DemoSectionNote';

describe('DemoSectionNote', () => {
  it("shows the section's description, then the note", () => {
    const description = demoAdminSectionNote('translationService');
    expect(description).toBe(DEMO_ADMIN_SECTION_DESCRIPTIONS['translation-service']);
    const { getByText } = render(<DemoSectionNote description={description} />);
    getByText(DEMO_ADMIN_SECTION_DESCRIPTIONS['translation-service']);
    getByText(DEMO_BLOCKED_MESSAGE);
    getByText("This works on an organization's own server.");
  });

  it('shows only the note when there is no description', () => {
    const { getByText, toJSON } = render(<DemoSectionNote />);
    getByText(DEMO_BLOCKED_MESSAGE);
    expect(JSON.stringify(toJSON())).not.toContain('translation service');
  });
});
