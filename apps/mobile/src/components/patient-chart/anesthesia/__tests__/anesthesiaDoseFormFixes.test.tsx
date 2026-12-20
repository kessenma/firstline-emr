// Two known problems fixed in package P5, as the dose form shows them: "Strike and chart the
// right one" opens on the struck entry's drug and route with the dose empty, and a number typed
// before a drug was chosen survives picking it; a local anesthetic the limit table in use has
// no row for gets a sentence instead of silence.
// Made-up people, drugs and numbers only: a number stands for "what someone typed".
import React from 'react';
import { ScrollView } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { lightColors } from '../../../../utils/colors';
import { LOAD_CALC_TABLE, STATPEARLS_TABLE, templateByKey } from '@firstline/shared/anesthesia';
import { at, dose, record } from '@firstline/shared/anesthesia/testing';
import { DosePanel } from '../DosePanel';
import { CaseLimitCheck } from '../LimitCheck';

jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
  useIsDarkMode: () => false,
}));
const mockColors: Record<string, string> = lightColors;
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));

const block = templateByKey('block_local')!;
const facts = { initials: 'M.Q.', weight: { kg: 60, measuredAt: null }, allergies: 'No known allergies' };
const now = at('15:10');
const saved = () => jest.fn(async () => {});

const NOT_CHECKED = 'The limit table in use has no row for bupivacaine. This dose is not checked.';

function above(node: ReactTestInstance): ReactTestInstance[] {
  const out: ReactTestInstance[] = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}
const inScrollingBody = (node: ReactTestInstance) => above(node).some((p) => p.type === ScrollView);

describe('strike and chart the right one: how the dose form opens', () => {
  const wrong = dose('Ketamine', 300, 'mg', '14:05', { id: 'dose-wrong', drugKey: 'ketamine', route: 'IM' });
  const open = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) => {
    const onSave = saved();
    const view = render(
      <DosePanel
        template={templateByKey('ketamine')!}
        record={record({ doses: [wrong] })}
        facts={facts}
        nowMs={now}
        replacesId="dose-wrong"
        onClose={jest.fn()}
        onSave={onSave}
        {...props}
      />,
    );
    return { ...view, onSave };
  };
  const selected = (view: ReturnType<typeof render>, label: string) => view.getByLabelText(label).props.accessibilityState?.selected;

  it('with the struck entry’s drug and route chosen, and the dose empty', () => {
    const view = open();
    expect(view.getByTestId('anesthesia-dose-drug').props.children).toBe('Ketamine');
    expect(view.queryByText('No drug chosen')).toBeNull();
    expect(selected(view, 'Drug: Ketamine')).toBe(true);
    // The route of the struck entry (IM), not the drug's usual one (IV).
    expect(selected(view, 'Route: IM')).toBe(true);
    expect(selected(view, 'Route: IV')).toBe(false);
    // Never its number.
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
    expect(view.queryByText('300')).toBeNull();
    expect(view.getByTestId('anesthesia-dose-replaces').props.children).toBe(
      'Replaces Ketamine 300 mg IM, which is left out of the sums here.',
    );
  });

  it('the right number is typed and saved in one tap, as a dose of that drug by that route', async () => {
    const view = open();
    for (const key of ['3', '0']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    await act(async () => {
      fireEvent.press(view.getByLabelText('Save dose'));
    });
    expect(view.onSave).toHaveBeenCalledWith(
      { drug: 'Ketamine', drugKey: 'ketamine', strength: null, dose: 30, unit: 'mg', route: 'IM' },
      now,
    );
  });

  it('saved untouched it is refused: no number was filled in for the person', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Save dose'));
    expect(view.getByText('Enter the dose.')).toBeTruthy();
    expect(view.onSave).not.toHaveBeenCalled();
  });

  it('changing to another drug still empties a number typed for the first', () => {
    const view = open();
    for (const key of ['3', '0']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    fireEvent.press(view.getByLabelText('Drug: Midazolam'));
    expect(view.getByTestId('anesthesia-dose-drug').props.children).toBe('Midazolam');
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
  });

  it('a drug typed by hand opens as that name', () => {
    const typed = dose('Madeupine', 4, 'mg', '14:05', { id: 'dose-typed', route: 'Local' });
    const view = open({ record: record({ doses: [typed] }), replacesId: 'dose-typed' });
    expect(view.getByTestId('anesthesia-dose-drug').props.children).toBe('Madeupine');
    expect(view.getByLabelText('Or type a drug').props.value).toBe('Madeupine');
    expect(selected(view, 'Route: Local')).toBe(true);
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
  });
});

describe('the plain dose form: a number typed before the drug', () => {
  const open = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) => {
    const onSave = saved();
    const view = render(
      <DosePanel template={templateByKey('ketamine')!} record={record()} facts={facts} nowMs={now} onClose={jest.fn()} onSave={onSave} {...props} />,
    );
    return { ...view, onSave };
  };

  it('survives picking the drug, and saves as typed', async () => {
    const view = open();
    expect(view.getByTestId('anesthesia-dose-drug').props.children).toBe('No drug chosen');
    for (const key of ['2', '5']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    fireEvent.press(view.getByLabelText('Drug: Ketamine'));
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('25');
    await act(async () => {
      fireEvent.press(view.getByLabelText('Save dose'));
    });
    expect(view.onSave).toHaveBeenCalledWith({ drug: 'Ketamine', drugKey: 'ketamine', strength: null, dose: 25, unit: 'mg', route: 'IV' }, now);
  });

  it('a unit chosen first is kept too: the drug’s usual unit does not replace it under the number', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Key 5'));
    fireEvent.press(view.getByLabelText('Unit: mcg'));
    fireEvent.press(view.getByLabelText('Drug: Morphine'));
    expect(view.getByLabelText('Unit: mcg').props.accessibilityState?.selected).toBe(true);
    expect(view.getByLabelText('Unit: mg').props.accessibilityState?.selected).toBe(false);
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('5');
  });

  it('from one drug to another the number is emptied, as before', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Drug: Ketamine'));
    for (const key of ['2', '5']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    fireEvent.press(view.getByLabelText('Drug: Midazolam'));
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
    // And from a drug of the list to a name typed by hand.
    fireEvent.press(view.getByLabelText('Key 9'));
    fireEvent.changeText(view.getByLabelText('Or type a drug'), 'M');
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
  });

  it('the same drug tapped again keeps what was typed', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Drug: Ketamine'));
    fireEvent.press(view.getByLabelText('Key 8'));
    fireEvent.press(view.getByLabelText('Drug: Ketamine'));
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('8');
  });

  it('the watcher’s planned-drug button still opens on an empty dose', () => {
    const view = open({ initialDrugKey: 'ketamine', readBack: true });
    expect(view.getByTestId('anesthesia-dose-drug').props.children).toBe('Ketamine');
    expect(view.getByTestId('anesthesia-dose-value').props.children).toBe('_');
  });
});

describe('a local anesthetic the limit table in use has no row for', () => {
  const open = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) => {
    const onSave = saved();
    const view = render(
      <DosePanel template={block} record={record()} facts={facts} nowMs={now} limitTable={LOAD_CALC_TABLE} onClose={jest.fn()} onSave={onSave} {...props} />,
    );
    return { ...view, onSave };
  };

  it('the dose form says the dose is not checked, and names the table', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Drug: Bupivacaine'));
    expect(view.getByText(NOT_CHECKED)).toBeTruthy();
    const note = view.getByTestId('anesthesia-dose-not-checked');
    expect(note.findAll((n) => n.props.children === 'Table: LoAD Calc (Geneva)').length).toBeGreaterThan(0);
    // No limit, no percent and no question about epinephrine: there is nothing to compare with.
    expect(view.queryByTestId('anesthesia-dose-limit-check')).toBeNull();
    expect(view.queryByText(/% of the limit/)).toBeNull();
    expect(view.queryByText(/^Limit/)).toBeNull();
    expect(view.queryByLabelText('Epinephrine: With epinephrine')).toBeNull();
    // In the body, with the number it is about.
    expect(inScrollingBody(note)).toBe(true);
  });

  it('saving stays one tap: the dose is charted as typed, with nothing asked', async () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Drug: Bupivacaine'));
    for (const key of ['5', '0']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    expect(view.getByText(NOT_CHECKED)).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByLabelText('Save dose'));
    });
    expect(view.queryByTestId('anesthesia-over-limit-question')).toBeNull();
    expect(view.onSave).toHaveBeenCalledWith({ drug: 'Bupivacaine', drugKey: 'bupivacaine', strength: null, dose: 50, unit: 'mg', route: 'Block' }, now);
  });

  it('the read-back says it too', () => {
    const view = open({ readBack: true, calledOutBy: 'Dr Surgeon', initialDrugKey: 'bupivacaine' });
    for (const key of ['5', '0']) fireEvent.press(view.getByLabelText(`Key ${key}`));
    fireEvent.press(view.getByLabelText('Next: read it back'));
    expect(view.getByTestId('anesthesia-read-back-text').props.children).toBe('Bupivacaine 50 mg Block');
    expect(view.getByTestId('anesthesia-read-back-not-checked').props.children).toBe(NOT_CHECKED);
  });

  it('typed by hand it is the same drug', () => {
    const view = open();
    fireEvent.changeText(view.getByLabelText('Or type a drug'), 'bupivacaine');
    expect(view.getByText(NOT_CHECKED)).toBeTruthy();
  });

  it('nothing is said for a drug the table has, for another kind of drug, or with the check off', () => {
    const view = open();
    fireEvent.press(view.getByLabelText('Drug: Lidocaine'));
    expect(view.queryByText(/has no row for/)).toBeNull();
    expect(view.getByTestId('anesthesia-dose-limit-check')).toBeTruthy();
    fireEvent.press(view.getByLabelText('Drug: Midazolam'));
    expect(view.queryByText(/has no row for/)).toBeNull();

    const statpearls = open({ limitTable: STATPEARLS_TABLE });
    fireEvent.press(statpearls.getByLabelText('Drug: Bupivacaine'));
    expect(statpearls.queryByText(/has no row for/)).toBeNull();
    expect(statpearls.getByTestId('anesthesia-dose-limit-check')).toBeTruthy();

    const off = open({ limitTable: null });
    fireEvent.press(off.getByLabelText('Drug: Bupivacaine'));
    expect(off.queryByText(/has no row for/)).toBeNull();
    const readBack = open({ limitTable: null, readBack: true, initialDrugKey: 'bupivacaine' });
    fireEvent.press(readBack.getByLabelText('Key 5'));
    fireEvent.press(readBack.getByLabelText('Next: read it back'));
    expect(readBack.queryByTestId('anesthesia-read-back-not-checked')).toBeNull();
  });

  describe('with the case’s limit check (Now, the watcher’s screen, the summary)', () => {
    const CASE_LINE = 'The limit table in use has no row for bupivacaine. Its doses are not checked.';
    const lidocaine = dose('Lidocaine', 90, 'mg', '14:05', { drugKey: 'lidocaine' });
    const bupivacaine = dose('Bupivacaine', 50, 'mg', '14:10', { drugKey: 'bupivacaine' });

    it('beside a checked drug: the check is as before, and the line says what is left out', () => {
      const view = render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={[lidocaine, bupivacaine]} weightKg={60} />);
      expect(view.getByText('Lidocaine: 90 mg given (1.5 mg per kg)')).toBeTruthy();
      expect(view.getByText('50% of the limit')).toBeTruthy();
      expect(view.getByText(CASE_LINE)).toBeTruthy();
      // Nothing is added for it: no "Together", since only one drug was checked.
      expect(view.queryByText(/^Together/)).toBeNull();
    });

    it('alone: the block shows with the table’s name and the line, and no numbers', () => {
      const view = render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={[bupivacaine]} weightKg={null} />);
      expect(view.getByText('Table: LoAD Calc (Geneva)')).toBeTruthy();
      expect(view.getByText(CASE_LINE)).toBeTruthy();
      expect(view.queryByText(/of the limit/)).toBeNull();
      expect(view.queryByText(/No weight/)).toBeNull();
    });

    it('a struck dose does not bring the line', () => {
      const struck = { ...bupivacaine, status: 'entered_in_error' as const };
      expect(render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={[struck]} weightKg={60} />).toJSON()).toBeNull();
    });
  });
});
