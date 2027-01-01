// MedGemma's suggestion as drawn on the phone (components/medgemma/TriageSuggestion.tsx): the
// web's words, a Use button per name that hands the name on, Suggest now only when offered, and
// the text readable in both themes. What shows when is tested in
// utils/__tests__/medgemmaTriageSuggestion.test.ts.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { MEDGEMMA_NEEDED_LINE, TRIAGE_SPECIALTY_WORDS as WORDS } from '@firstline/shared/medgemma';

let mockDark = false;
jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => (mockDark ? require('../../../utils/colors').darkColors : require('../../../utils/colors').lightColors),
}));
jest.mock('lucide-react-native', () => ({ Sparkles: () => null }));
jest.mock('../../../services/medgemma', () => ({ suggestNow: jest.fn() }));
jest.mock('../../../hooks/useServerInfo', () => ({ useServerInfo: () => ({ serverInfo: null }) }));
jest.mock('../../../hooks/useAvailableSpecialties', () => ({ useAvailableSpecialties: () => ({ availableSpecialties: [], hasSpecialty: () => true }) }));

import { TriageSuggestionView } from '../TriageSuggestion';

const noop = () => undefined;

describe('the suggestion line', () => {
  afterEach(() => {
    mockDark = false;
  });

  it('suggested: names, the reason, "no clinician yet", and Use hands the name on', async () => {
    const onUse = jest.fn();
    const view = render(
      <TriageSuggestionView
        shows={{
          kind: 'suggested',
          unsure: false,
          names: [
            { name: 'Internal Medicine', reason: 'chest pain over 50', noClinician: false },
            { name: 'Cardiology', reason: null, noClinician: true },
          ],
        }}
        busy={false}
        problem={null}
        onUse={onUse}
        onSuggestNow={noop}
      />,
    );
    expect(view.getByText(`${WORDS.suggested}:`)).toBeTruthy();
    expect(view.getByText(/Internal Medicine/)).toBeTruthy();
    expect(view.getByText(' · "chest pain over 50"')).toBeTruthy();
    expect(view.getByText(` · ${WORDS.noClinician}`)).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByLabelText('Use Cardiology'));
    });
    expect(onUse).toHaveBeenCalledWith('Cardiology');
  });

  it('unsure says so; needs a person says why; no number anywhere', () => {
    const unsure = render(
      <TriageSuggestionView shows={{ kind: 'suggested', unsure: true, names: [{ name: 'Psychiatry', reason: null, noClinician: false }] }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />,
    );
    expect(unsure.getByText(`${WORDS.unsure}:`)).toBeTruthy();
    expect(unsure.toJSON() && JSON.stringify(unsure.toJSON())).not.toMatch(/\d+ ?%/);
    const thin = render(<TriageSuggestionView shows={{ kind: 'needsPerson', why: 'too_thin' }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />);
    expect(thin.getByText(WORDS.needsPerson)).toBeTruthy();
    const notSure = render(<TriageSuggestionView shows={{ kind: 'needsPerson', why: 'not_sure' }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />);
    expect(notSure.getByText(WORDS.notSure)).toBeTruthy();
  });

  it('waiting: the next batch, and Suggest now only when the server offers it', async () => {
    const onSuggestNow = jest.fn();
    const offered = render(
      <TriageSuggestionView shows={{ kind: 'waiting', nextRunAt: null, suggestNow: true }} busy={false} problem="MedGemma did not answer" onUse={noop} onSuggestNow={onSuggestNow} />,
    );
    expect(offered.getByText(WORDS.waiting)).toBeTruthy();
    expect(offered.getByText('MedGemma did not answer')).toBeTruthy();
    await act(async () => {
      fireEvent.press(offered.getByText(WORDS.suggestNow));
    });
    expect(onSuggestNow).toHaveBeenCalled();
    const not = render(<TriageSuggestionView shows={{ kind: 'waiting', nextRunAt: null, suggestNow: false }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />);
    expect(not.queryByText(WORDS.suggestNow)).toBeNull();
  });

  it('greyed: the line and the docs link; nothing draws nothing', () => {
    const greyed = render(<TriageSuggestionView shows={{ kind: 'greyed' }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />);
    expect(greyed.getByText(`${MEDGEMMA_NEEDED_LINE} · `)).toBeTruthy();
    expect(greyed.getByLabelText('What MedGemma does')).toBeTruthy();
    const nothing = render(<TriageSuggestionView shows={{ kind: 'nothing' }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />);
    expect(nothing.toJSON()).toBeNull();
  });

  it('draws in the dark theme too', () => {
    mockDark = true;
    const view = render(
      <TriageSuggestionView shows={{ kind: 'suggested', unsure: false, names: [{ name: 'Psychiatry', reason: 'low mood', noClinician: false }] }} busy={false} problem={null} onUse={noop} onSuggestNow={noop} />,
    );
    expect(view.getByText(/Psychiatry/)).toBeTruthy();
  });
});
