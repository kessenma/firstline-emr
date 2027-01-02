// Drips and "After the case" as the phone's screens show them (round 2, D7, D8 and D19): the
// three drip forms, the lines of running drips, the handoff form and the After tab.
//
// What these tests hold above all: no form proposes a rate or a total, the worked-out figure is
// on the Stop form only with the mission's setting on and is saved only when it was taken, and
// with the setting off no figure is anywhere in what the form draws.
// Made-up people and drugs only; every rate is a test value, not a regimen.
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { LOAD_CALC_TABLE, builtInDestinations, templateByKey, type CaseInfusionStep } from '@firstline/shared/anesthesia';
import { leadLabelOf } from '@firstline/shared/my-cases';
import { anesCase, at, dose, event, handoff, infusionStep, reading, record } from '@firstline/shared/anesthesia/testing';
import { FIGURE_NOT_PLAIN } from '../../../../utils/anesthesia/drips';
import type { PhoneCase } from '../../../../utils/anesthesia/rows';

let mockBetaFeatures: string[] | undefined;
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({
    profile: mockBetaFeatures === undefined ? { displayName: 'Clinic' } : { displayName: 'Clinic', betaFeatures: mockBetaFeatures },
  }),
}));
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../../../PrivacyCover', () => ({ PrivacyCover: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, SafeAreaProvider: View };
});
jest.mock('react-native-pdf', () => {
  const { View } = require('react-native');
  return { __esModule: true, default: () => <View testID="manual-pdf" /> };
});
jest.mock('../../../../services/emergencyManualFile', () => ({
  emergencyManualSource: async () => ({ uri: 'file:///app/assets/SEM_interactive.pdf' }),
}));

import { AfterView, HANDOFF_NOT_CHARTED } from '../AfterView';
import { DosePanel } from '../DosePanel';
import { HANDOFF_SIGNED_HINT, HandoffPanel } from '../HandoffPanel';
import { InfusionPanel, NO_FIGURE_HERE } from '../InfusionPanel';
import { CaseLimitCheck } from '../LimitCheck';
import { RunningDrips } from '../RunningDrips';

jest.setTimeout(30_000);

const spinal = templateByKey('spinal')!;
const now = at('15:10');
const saved = () => jest.fn(async () => {});
const facts = { initials: 'M.Q.', weight: { kg: 60, measuredAt: null }, allergies: 'No known allergies' };
/** A lead's label, from the one file that spells it. */
const LEAD = leadLabelOf([{ userId: 'user-lina', role: 'anesthesia_lead' }], 'user-lina')!;

/** A drip of a made-up drug, started at 14:40 at a test rate. */
const started = (rate = 12, rateUnit = 'ml/h', over: Partial<CaseInfusionStep> = {}) =>
  infusionStep('start', 'Test drug', '14:40', { id: 'd1', rate, rateUnit, ...over });

const selected = (view: ReturnType<typeof render>, label: string) => view.getByLabelText(label).props.accessibilityState?.selected;
const keys = (view: ReturnType<typeof render>, typed: string) => {
  for (const k of typed) fireEvent.press(view.getByLabelText(k === '.' ? 'Point' : `Key ${k}`));
};
const drawn = (view: ReturnType<typeof render>) => JSON.stringify(view.toJSON());

function openDrip(mode: React.ComponentProps<typeof InfusionPanel>['mode'], steps: CaseInfusionStep[], figureShown: boolean) {
  const onSave = saved();
  const view = render(
    <InfusionPanel mode={mode} steps={steps} template={spinal} figureShown={figureShown} nowMs={now} onClose={jest.fn()} onSave={onSave} />,
  );
  return { view, onSave };
}

describe('starting a drip', () => {
  it('opens with nothing proposed: no drug, an empty rate, no unit and no route chosen', () => {
    const { view } = openDrip({ kind: 'start' }, [], true);
    expect(view.getByTestId('anesthesia-drip-rate-value').props.children).toBe('_');
    expect(view.getByText('No drug chosen')).toBeTruthy();
    for (const unit of ['ml/h', 'mg/h', 'mcg/min', 'mcg/kg/min']) expect(selected(view, `Unit of the rate: ${unit}`)).toBe(false);
    for (const route of ['IV', 'IM']) expect(selected(view, `Route: ${route}`)).toBe(false);
    // No placeholder carries a number.
    for (const label of ['Or type a drug', 'Strength', 'Unit of the rate: type a unit']) {
      expect(/\d/.test(String(view.getByLabelText(label).props.placeholder))).toBe(false);
    }
  });

  it('picking a drug brings its name only: still no rate, no unit, no route', () => {
    const { view } = openDrip({ kind: 'start' }, [], false);
    const chip = view.getAllByLabelText(/^Drug: /)[0]!;
    fireEvent.press(chip);
    expect(chip.props.accessibilityState?.selected).toBe(true);
    expect(view.queryByText('No drug chosen')).toBeNull();
    expect(view.getByTestId('anesthesia-drip-rate-value').props.children).toBe('_');
    for (const unit of ['ml/h', 'mg/h', 'mcg/kg/min']) expect(selected(view, `Unit of the rate: ${unit}`)).toBe(false);
    for (const route of ['IV', 'IM', 'Spinal']) expect(selected(view, `Route: ${route}`)).toBe(false);
  });

  it('saves one entry with the rate and the unit as entered', async () => {
    const { view, onSave } = openDrip({ kind: 'start' }, [], false);
    fireEvent.changeText(view.getByLabelText('Or type a drug'), 'Test drug');
    keys(view, '0.0125');
    expect(view.getByTestId('anesthesia-drip-rate-value').props.children).toBe('0.0125');
    fireEvent.press(view.getByLabelText('Unit of the rate: mcg/kg/min'));
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-start'));
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      { step: 'start', drug: 'Test drug', drugKey: null, strength: null, route: null, rate: 0.0125, rateUnit: 'mcg/kg/min' },
      now,
    );
  });

  it('a typed unit is kept as typed; without a rate or a unit nothing is saved', async () => {
    const { view, onSave } = openDrip({ kind: 'start' }, [], false);
    fireEvent.changeText(view.getByLabelText('Or type a drug'), 'Test drug');
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-start'));
    });
    expect(onSave).not.toHaveBeenCalled();
    expect(view.getByText('Type the rate.')).toBeTruthy();
    keys(view, '7');
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-start'));
    });
    expect(onSave).not.toHaveBeenCalled();
    expect(view.getByText("Choose the rate's unit, or type one.")).toBeTruthy();
    fireEvent.changeText(view.getByLabelText('Unit of the rate: type a unit'), 'drops/min');
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-start'));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ rate: 7, rateUnit: 'drops/min' }), now);
  });

  it('the dose form offers the way to it, and not while it replaces a struck dose', () => {
    const onDrip = jest.fn();
    const base = { template: spinal, record: record(), facts, nowMs: now, onClose: jest.fn(), onSave: saved() };
    const view = render(<DosePanel {...base} onDrip={onDrip} />);
    fireEvent.press(view.getByTestId('anesthesia-dose-open-drip'));
    expect(onDrip).toHaveBeenCalledTimes(1);
    // The dose form itself is as it was: still one button that saves.
    expect(view.getByTestId('anesthesia-save-dose')).toBeTruthy();
    expect(render(<DosePanel {...base} />).queryByTestId('anesthesia-dose-open-drip')).toBeNull();
    const wrong = dose('Ketamine', 3, 'mg', '14:05', { id: 'dose-wrong', drugKey: 'ketamine' });
    expect(render(<DosePanel {...base} record={record({ doses: [wrong] })} replacesId="dose-wrong" onDrip={onDrip} />).queryByTestId('anesthesia-dose-open-drip')).toBeNull();
  });
});

describe('a change of rate', () => {
  it('the number is empty and typed; the unit is the one the drip is in', async () => {
    const { view, onSave } = openDrip({ kind: 'rate', infusionId: 'd1' }, [started(12, 'ml/h')], true);
    expect(view.getByTestId('anesthesia-drip-now').props.children).toBe('Test drug · 12 ml/h · running 30 min');
    expect(view.getByTestId('anesthesia-drip-rate-value').props.children).toBe('_');
    expect(selected(view, 'Unit of the rate: ml/h')).toBe(true);
    keys(view, '6');
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-rate'));
    });
    expect(onSave).toHaveBeenCalledWith(
      { step: 'rate', infusionId: 'd1', drug: 'Test drug', drugKey: null, strength: null, route: null, rate: 6, rateUnit: 'ml/h' },
      now,
    );
  });
});

describe('stopping a drip, with the mission’s setting off', () => {
  it('lists each rate and how long it ran, and has no figure anywhere in what it draws', () => {
    const steps = [started(12, 'ml/h'), infusionStep('rate', 'Test drug', '14:50', { infusionId: 'd1', rate: 6, rateUnit: 'ml/h' })];
    const { view } = openDrip({ kind: 'stop', infusionId: 'd1' }, steps, false);
    expect(view.getByText('12 ml/h for 10 min')).toBeTruthy();
    expect(view.getByText('6 ml/h for 20 min')).toBeTruthy();
    expect(view.getByTestId('anesthesia-drip-no-figure').props.children).toBe(NO_FIGURE_HERE);
    expect(view.queryByTestId('anesthesia-drip-figure')).toBeNull();
    expect(view.queryByTestId('anesthesia-drip-figure-none')).toBeNull();
    expect(view.queryByTestId('anesthesia-drip-take-figure')).toBeNull();
    // By hand the rates above add up to 2 + 2 = 4 ml. That number is nowhere.
    const all = drawn(view);
    expect(all).not.toContain('Worked out:');
    expect(all).not.toContain('Use this');
    expect(all).not.toContain('4 ml');
    expect(view.getByTestId('anesthesia-drip-total-value').props.children).toBe('_');
  });

  it('a stop with nothing typed saves no total; a typed total is saved as typed', async () => {
    const first = openDrip({ kind: 'stop', infusionId: 'd1' }, [started()], false);
    await act(async () => {
      fireEvent.press(first.view.getByTestId('anesthesia-drip-save-stop'));
    });
    expect(first.onSave).toHaveBeenCalledWith(expect.objectContaining({ step: 'stop', infusionId: 'd1', total: null }), now);

    const second = openDrip({ kind: 'stop', infusionId: 'd1' }, [started()], false);
    keys(second.view, '40');
    fireEvent.press(second.view.getByLabelText('Unit of the total: mg'));
    await act(async () => {
      fireEvent.press(second.view.getByTestId('anesthesia-drip-save-stop'));
    });
    // A unit other than the rate's amount: kept as typed, nothing compared.
    expect(second.onSave).toHaveBeenCalledWith(expect.objectContaining({ total: { amount: 40, unit: 'mg', source: 'typed' } }), now);
  });
});

describe('stopping a drip, with the mission’s setting on', () => {
  // By hand: 12 ml/h from 14:40 to 15:10 is 12 × 0.5 = 6 ml.
  it('shows the figure and its working beside an empty total; nothing is in the field until it is taken', () => {
    const { view } = openDrip({ kind: 'stop', infusionId: 'd1' }, [started(12, 'ml/h')], true);
    expect(view.getByTestId('anesthesia-drip-figure-text').props.children).toBe('Worked out: 6 ml');
    expect(view.getByTestId('anesthesia-drip-figure-working').props.children).toBe('12 ml/h × 30 min');
    expect(view.getByTestId('anesthesia-drip-total-value').props.children).toBe('_');
    expect(selected(view, 'Unit of the total: ml')).toBe(false);
    expect(view.queryByTestId('anesthesia-drip-total-taken')).toBeNull();
  });

  it('shown but not taken, it is not saved', async () => {
    const { view, onSave } = openDrip({ kind: 'stop', infusionId: 'd1' }, [started(12, 'ml/h')], true);
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-stop'));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ step: 'stop', total: null }), now);
  });

  it('one tap takes it: the entry says taken and carries the moment it was worked out for', async () => {
    const { view, onSave } = openDrip({ kind: 'stop', infusionId: 'd1' }, [started(12, 'ml/h')], true);
    fireEvent.press(view.getByTestId('anesthesia-drip-take-figure'));
    expect(view.getByTestId('anesthesia-drip-total-value').props.children).toBe('6');
    expect(selected(view, 'Unit of the total: ml')).toBe(true);
    expect(view.getByTestId('anesthesia-drip-total-taken')).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-stop'));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ total: { amount: 6, unit: 'ml', source: 'taken' } }), now);
  });

  it('a key pressed after taking it makes the total a typed one', async () => {
    const { view, onSave } = openDrip({ kind: 'stop', infusionId: 'd1' }, [started(12, 'ml/h')], true);
    fireEvent.press(view.getByTestId('anesthesia-drip-take-figure'));
    keys(view, '5');
    expect(view.getByTestId('anesthesia-drip-total-value').props.children).toBe('65');
    expect(view.queryByTestId('anesthesia-drip-total-taken')).toBeNull();
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-drip-save-stop'));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ total: { amount: 65, unit: 'ml', source: 'typed' } }), now);
  });

  it('a rate per kg has no figure and no button, and one sentence says so', () => {
    const { view } = openDrip({ kind: 'stop', infusionId: 'd1' }, [started(3, 'mcg/kg/min')], true);
    expect(view.getByTestId('anesthesia-drip-figure-none').props.children).toBe(FIGURE_NOT_PLAIN);
    expect(view.getByText('3 mcg/kg/min for 30 min')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-drip-figure')).toBeNull();
    expect(view.queryByTestId('anesthesia-drip-take-figure')).toBeNull();
    expect(drawn(view)).not.toContain('Worked out:');
  });
});

describe('a drip that is no longer running', () => {
  it('stopped on another phone meanwhile: the form says so and has nothing to save', () => {
    const steps = [started(), infusionStep('stop', 'Test drug', '15:00', { infusionId: 'd1' })];
    const { view } = openDrip({ kind: 'stop', infusionId: 'd1' }, steps, true);
    expect(view.getByTestId('anesthesia-drip-gone-panel')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-drip-save-stop')).toBeNull();
    expect(view.queryByTestId('anesthesia-keypad')).toBeNull();
  });
});

describe('the lines of running drips', () => {
  const steps = [
    started(12, 'ml/h'),
    infusionStep('start', 'Other test drug', '15:00', { id: 'd2', rate: 3, rateUnit: 'mcg/kg/min' }),
    infusionStep('start', 'Stopped test drug', '14:00', { id: 'd3', rate: 1, rateUnit: 'ml/h' }),
    infusionStep('stop', 'Stopped test drug', '14:30', { infusionId: 'd3' }),
  ];

  it('one line of text for each drip with no stop, and the two ways on from it', () => {
    const onNewRate = jest.fn();
    const onStop = jest.fn();
    const view = render(<RunningDrips steps={steps} nowMs={now} canChart onNewRate={onNewRate} onStop={onStop} />);
    expect(view.getByTestId('anesthesia-drip-line-d1').props.children).toBe('Test drug · 12 ml/h · running 30 min');
    expect(view.getByTestId('anesthesia-drip-line-d2').props.children).toBe('Other test drug · 3 mcg/kg/min · running 10 min');
    expect(view.queryByTestId('anesthesia-drip-line-d3')).toBeNull();
    fireEvent.press(view.getByTestId('anesthesia-drip-new-rate-d1'));
    fireEvent.press(view.getByTestId('anesthesia-drip-stop-d2'));
    expect(onNewRate).toHaveBeenCalledWith('d1');
    expect(onStop).toHaveBeenCalledWith('d2');
  });

  it('each button is read out with its drip’s drug, so two drips do not give two buttons with one name', () => {
    const view = render(<RunningDrips steps={steps} nowMs={now} canChart onNewRate={jest.fn()} onStop={jest.fn()} />);
    expect(view.getByTestId('anesthesia-drip-new-rate-d1').props.accessibilityLabel).toBe('New rate: Test drug');
    expect(view.getByTestId('anesthesia-drip-stop-d1').props.accessibilityLabel).toBe('Stop drip: Test drug');
    expect(view.getByTestId('anesthesia-drip-new-rate-d2').props.accessibilityLabel).toBe('New rate: Other test drug');
    expect(view.getByTestId('anesthesia-drip-stop-d2').props.accessibilityLabel).toBe('Stop drip: Other test drug');
  });

  it('read only: the lines, no buttons. No drip running: nothing at all', () => {
    const view = render(<RunningDrips steps={steps} nowMs={now} canChart={false} onNewRate={jest.fn()} onStop={jest.fn()} />);
    expect(view.getByTestId('anesthesia-drip-line-d1')).toBeTruthy();
    expect(view.queryByTestId('anesthesia-drip-stop-d1')).toBeNull();
    expect(render(<RunningDrips steps={[]} nowMs={now} canChart onNewRate={jest.fn()} onStop={jest.fn()} />).toJSON()).toBeNull();
  });

  it('with the count line the title says how many are still running', () => {
    const view = render(<RunningDrips steps={steps} nowMs={now} canChart countLine onNewRate={jest.fn()} onStop={jest.fn()} testID="x" />);
    expect(view.getByTestId('x-title').props.children).toBe('2 drips still running');
  });

  it('once the case is over nothing reads "running" and no minutes count; the stop is still a person\'s to chart', () => {
    const onStop = jest.fn();
    const over = (nowMs: number) => render(<RunningDrips steps={steps} nowMs={nowMs} canChart caseOver countLine onNewRate={jest.fn()} onStop={onStop} testID="x" />);
    const view = over(now);
    expect(view.getByTestId('x-title').props.children).toBe('Drips');
    expect(view.getByTestId('anesthesia-drip-line-d1').props.children).toBe('Test drug drip: no stop charted, started 14:40');
    expect(view.getByTestId('anesthesia-drip-line-d2').props.children).toBe('Other test drug drip: no stop charted, started 15:00');
    expect(JSON.stringify(view.toJSON())).not.toMatch(/running|\d+ min/);
    // A stopped drip is not listed, and nothing was stopped by opening the screen.
    expect(view.queryByTestId('anesthesia-drip-line-d3')).toBeNull();
    expect(onStop).not.toHaveBeenCalled();
    fireEvent.press(view.getByTestId('anesthesia-drip-stop-d1'));
    expect(onStop).toHaveBeenCalledWith('d1');
    view.unmount();
    // Hours later the lines are the same: nothing counts on.
    const later = over(now + 5 * 3_600_000);
    expect(later.getByTestId('anesthesia-drip-line-d1').props.children).toBe('Test drug drip: no stop charted, started 14:40');
  });
});

describe('the limit check and a drip', () => {
  // Test values: a dose of 100 mg and a drip at 1 ml/h.
  const doses = [dose('Lidocaine', 100, 'mg', '14:05', { drugKey: 'lidocaine' })];
  const drip = [infusionStep('start', 'Lidocaine', '14:10', { id: 'd1', drugKey: 'lidocaine', rate: 1, rateUnit: 'ml/h' })];
  const LINE = 'Drips are not counted by this check. 1 drip of a drug in this table is left out.';

  it('the block gains one line and no other word or number of it changes', () => {
    const texts = (view: ReturnType<typeof render>) => {
      const out: string[] = [];
      const walk = (node: unknown) => {
        if (typeof node === 'string') out.push(node);
        else if (Array.isArray(node)) node.forEach(walk);
        else if (node && typeof node === 'object') walk((node as { children?: unknown }).children);
      };
      walk(view.toJSON());
      return out;
    };
    const without = texts(render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={doses} weightKg={60} />));
    const withDrip = texts(render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={doses} weightKg={60} infusionSteps={drip} />));
    expect(without).not.toContain(LINE);
    expect(withDrip).toEqual([...without, LINE]);
  });

  it('a drip of a drug in the table with no dose charted still gets the line', () => {
    const view = render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={[]} weightKg={60} infusionSteps={drip} />);
    expect(view.getByText(LINE)).toBeTruthy();
    expect(render(<CaseLimitCheck table={null} doses={[]} weightKg={60} infusionSteps={drip} />).toJSON()).toBeNull();
  });
});

describe('where the patient went: the form', () => {
  const directory = [
    { userId: 'user-lina', name: 'Dr Lina Made-up', accountType: 'doctor' },
    { userId: 'user-noor', name: 'Nurse Noor Made-up', accountType: 'nurse' },
  ];
  const open = (props: Partial<React.ComponentProps<typeof HandoffPanel>> = {}) => {
    const onSave = saved();
    const view = render(
      <HandoffPanel destinations={builtInDestinations()} destinationsAreDraft directory={directory} nowMs={now} onClose={jest.fn()} onSave={onSave} {...props} />,
    );
    return { view, onSave };
  };

  it('opens with no place and nobody chosen, and saves nothing without a place', async () => {
    const { view, onSave } = open();
    for (const place of ['Recovery area', 'Ward', 'Home']) expect(selected(view, `Went to: ${place}`)).toBe(false);
    expect(view.getByLabelText('Who took over').props.value).toBe('');
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-handoff-save'));
    });
    expect(onSave).not.toHaveBeenCalled();
    expect(view.getByText('Say where the patient went.')).toBeTruthy();
  });

  it('a place alone is enough; a person from the directory keeps their account, with the role as typed', async () => {
    const home = open();
    fireEvent.press(home.view.getByLabelText('Went to: Home'));
    await act(async () => {
      fireEvent.press(home.view.getByTestId('anesthesia-handoff-save'));
    });
    expect(home.onSave).toHaveBeenCalledWith(
      { wentTo: 'home', wentToLabel: 'Home', wentToNote: null, receiverUserId: null, receiverName: null, receiverRole: null },
      now,
    );

    const ward = open({ leadOf: (id) => (id === 'user-lina' ? LEAD : null) });
    fireEvent.press(ward.view.getByLabelText('Went to: Ward'));
    fireEvent.changeText(ward.view.getByLabelText('Who took over'), 'Made');
    // A lead of the case's mission carries the label after the name; nobody else does.
    expect(LEAD.length).toBeGreaterThan(3);
    expect(ward.view.getByText(`Dr Lina Made-up (${LEAD})`)).toBeTruthy();
    expect(ward.view.getByText('Nurse Noor Made-up')).toBeTruthy();
    fireEvent.press(ward.view.getByText('Nurse Noor Made-up'));
    fireEvent.changeText(ward.view.getByLabelText('Role of the person who took over'), 'ward nurse');
    await act(async () => {
      fireEvent.press(ward.view.getByTestId('anesthesia-handoff-save'));
    });
    expect(ward.onSave).toHaveBeenCalledWith(
      { wentTo: 'ward', wentToLabel: 'Ward', wentToNote: null, receiverUserId: 'user-noor', receiverName: 'Nurse Noor Made-up', receiverRole: 'ward nurse' },
      now,
    );
  });

  it('the label is not saved with the name', async () => {
    const { view, onSave } = open({ leadOf: () => LEAD });
    fireEvent.press(view.getByLabelText('Went to: Ward'));
    fireEvent.changeText(view.getByLabelText('Who took over'), 'Lina');
    fireEvent.press(view.getByText(`Dr Lina Made-up (${LEAD})`));
    await act(async () => {
      fireEvent.press(view.getByTestId('anesthesia-handoff-save'));
    });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ receiverUserId: 'user-lina', receiverName: 'Dr Lina Made-up' }), now);
  });

  it('the mission’s own places are the ones offered; a replacement and a signed record say what happens', () => {
    const own = open({ destinations: [{ key: 'tent_b', label: 'Tent B' }], destinationsAreDraft: false });
    expect(own.view.getByLabelText('Went to: Tent B')).toBeTruthy();
    expect(own.view.queryByLabelText('Went to: Ward')).toBeNull();
    const replacing = open({ replacesText: 'Went to Ward. Nobody is named as taking over.' });
    expect(replacing.view.getByTestId('anesthesia-handoff-replaces').props.children).toBe(
      'This replaces the entry you are striking: Went to Ward. Nobody is named as taking over. Both stay on the record.',
    );
    const signed = open({ signed: true, replacesText: 'Went to Ward. Nobody is named as taking over.' });
    expect(signed.view.getByTestId('anesthesia-handoff-signed').props.children).toBe(HANDOFF_SIGNED_HINT);
    expect(signed.view.queryByTestId('anesthesia-handoff-replaces')).toBeNull();
  });
});

describe('the After tab', () => {
  const ended = record({ events: [event('anesthesia_start', '14:00'), event('anesthesia_end', '14:50')], readings: [reading('14:45')] });
  const phoneCase: PhoneCase = {
    ...anesCase(),
    status: 'running',
    encounterId: null,
    missionId: 'mission-1',
    hospital: null,
    chartingUserId: 'user-1',
    chartingUserName: 'Dr Test',
    chartingDeviceId: 'device-1',
    chartingSince: null,
    createdById: 'user-1',
    receivedAt: null,
  };
  const open = (props: Partial<React.ComponentProps<typeof AfterView>> = {}) => {
    mockBetaFeatures = ['anesthesia_record'];
    return render(
      <AfterView anesCase={phoneCase} record={ended} afterNotes={[]} nowMs={now} canChart onRound={jest.fn()} onSaveNote={saved()} onOpenSummary={jest.fn()} {...props} />,
    );
  };

  it('asks where the patient went while nothing is charted', () => {
    const onHandoff = jest.fn();
    const view = open({ handoffs: [], onHandoff });
    expect(view.getByText(HANDOFF_NOT_CHARTED)).toBeTruthy();
    fireEvent.press(view.getByTestId('anesthesia-after-open-handoff'));
    expect(onHandoff).toHaveBeenCalledWith(null);
    // Read only: the line, no button.
    expect(open({ handoffs: [], onHandoff, canChart: false }).queryByTestId('anesthesia-after-open-handoff')).toBeNull();
  });

  it('shows the one in force, and replaces it by striking it', () => {
    const onHandoff = jest.fn();
    const wrong = handoff('Ward', '15:00', { id: 'ho-struck', status: 'entered_in_error' });
    const right = handoff('Recovery area', '15:05', { id: 'ho-right', receiverName: 'Nurse Noor Made-up', receiverRole: 'recovery nurse' });
    const view = open({ handoffs: [wrong, right], onHandoff });
    expect(view.getByText('15:05  Went to Recovery area. Taken over by Nurse Noor Made-up, recovery nurse. (Dr Test)')).toBeTruthy();
    expect(view.queryByText(/Went to Ward/)).toBeNull();
    fireEvent.press(view.getByTestId('anesthesia-after-fix-handoff'));
    expect(onHandoff).toHaveBeenCalledWith('ho-right');
  });

  it('on a signed record nothing is struck: a new entry is a late entry', () => {
    const onHandoff = jest.fn();
    const view = open({ anesCase: { ...phoneCase, status: 'signed' }, handoffs: [handoff('Ward', '15:00', { id: 'ho-1' })], onHandoff });
    expect(view.queryByTestId('anesthesia-after-fix-handoff')).toBeNull();
    fireEvent.press(view.getByText('Add a late entry'));
    expect(onHandoff).toHaveBeenCalledWith(null);
  });

  it('says a drip has no stop after anesthesia end, with the way to stop it, and reads it in the handover', () => {
    const onDripStop = jest.fn();
    const view = open({ infusionSteps: [started(12, 'ml/h')], onDripRate: jest.fn(), onDripStop });
    // The case is over: the drip is not read as running and no minutes count (twice: the handover line and the block).
    expect(view.getByTestId('anesthesia-after-drips-title').props.children).toBe('Drips');
    expect(view.getAllByText('Test drug drip: no stop charted, started 14:40')).toHaveLength(2);
    expect(view.queryByText(/running/)).toBeNull();
    fireEvent.press(view.getByTestId('anesthesia-drip-stop-d1'));
    expect(onDripStop).toHaveBeenCalledWith('d1');
  });

  it('the round timer counts with the mission’s minutes and says whose number it is', () => {
    // Anesthesia end 14:50, no round since, now 15:10.
    expect(open().getByTestId('anesthesia-after-next-round').props.children).toBe('Round due 5 min ago');
    const mission = open({ recoveryRoundMinutes: 30, recoveryRoundIsMissions: true });
    expect(mission.getByTestId('anesthesia-after-next-round').props.children).toBe('Next round in 10 min');
    expect(mission.getByText(/A round every 30 minutes\. Your mission's setting\./)).toBeTruthy();
  });
});
