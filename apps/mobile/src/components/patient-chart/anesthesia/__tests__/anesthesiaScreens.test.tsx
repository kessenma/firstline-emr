import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { contrastRatio } from '@firstline/shared/org';
import { lightColors, darkColors } from '../../../../utils/colors';
import { DRUG_LIST, templateByKey } from '@firstline/shared/anesthesia';
import { CHECKLIST_CREDIT } from '@firstline/shared/anesthesia';
import { at, anesCase, dose, event, monitors, reading, record } from '@firstline/shared/anesthesia/testing';
import { BETA_LINE } from '../../../../utils/anesthesia/feature';
import { AnesthesiaChartEntry } from '../AnesthesiaChartEntry';
import { ChecklistPanel } from '../ChecklistPanel';
import { DosePanel } from '../DosePanel';
import { NowView } from '../NowView';
import { BetaLine, ChoiceChips } from '../parts';
import { RoundPanel } from '../RoundPanel';
import { CaseLimitCheck } from '../LimitCheck';
import { LimitsView } from '../LimitsView';
import {
  CHECK_NOT_ADVICE,
  DEFAULT_LIMIT_SETTINGS,
  LIMIT_CHOICE_UNCHANGED,
  LIMITS_DIFFER,
  LOAD_CALC_TABLE,
  OWN_TABLE_NEEDS_A_ROW,
  OWN_TABLE_SOURCE_LINE,
  STATPEARLS_TABLE,
  emptyOwnRow,
  type LimitSettings,
} from '@firstline/shared/anesthesia';
import { WatcherView } from '../WatcherView';

let mockColors: Record<string, string> = lightColors;
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
  useIsDarkMode: () => false,
}));

// The gate reads the organization's profile; the chart entry's own count comes from a query.
let mockBetaFeatures: string[] | undefined;
const mockCount = jest.fn((..._args: unknown[]) => 2);
jest.mock('../../../../hooks/useOrgProfile', () => ({
  useOrgProfile: () => ({ profile: mockBetaFeatures === undefined ? { displayName: 'Clinic' } : { displayName: 'Clinic', betaFeatures: mockBetaFeatures } }),
}));
jest.mock('../../../../hooks/useAnesthesiaCase', () => ({
  usePatientCaseCount: (...args: unknown[]) => mockCount(...args),
}));
// The info sheet is the app's BottomSheet; here it only needs to show its children when open.
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));
// The app's Dialog is a native Modal; here it only needs to show its children when open.
jest.mock('../../../ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? children : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => children,
}));

const spinal = templateByKey('spinal')!;
const facts = { initials: 'M.Q.', weight: { kg: 62, measuredAt: null }, allergies: 'Allergy: Penicillin' };
const now = at('14:20');

afterEach(() => {
  mockColors = lightColors;
  mockBetaFeatures = undefined;
  mockCount.mockClear();
});

describe('the gate', () => {
  const entry = (
    <AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />
  );

  it('off (a server that sends no list): the chart shows nothing of the record and runs no query', () => {
    const { toJSON } = render(entry);
    expect(toJSON()).toBeNull();
    expect(mockCount).not.toHaveBeenCalled();
  });

  it('off (the list names other features only): still nothing, still no query', () => {
    mockBetaFeatures = ['something_else'];
    const { toJSON } = render(entry);
    expect(toJSON()).toBeNull();
    expect(mockCount).not.toHaveBeenCalled();
  });

  it('on: the chart offers Start a case and this patient’s cases', () => {
    mockBetaFeatures = ['anesthesia_record'];
    const { getByText, getByTestId } = render(entry);
    expect(getByText('Start a case')).toBeTruthy();
    expect(getByText('Cases (2)')).toBeTruthy();
    expect(getByText('Anesthesia record')).toBeTruthy();
    // The small badge beside the name.
    expect(getByTestId('anesthesia-chart-entry-beta').props.children).toBe('In review');
    expect(mockCount).toHaveBeenCalledWith('patient-1', true);
  });
});

describe('the Beta line and chips', () => {
  it('says what every screen of the record must say', () => {
    const { getByText } = render(<BetaLine />);
    expect(BETA_LINE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
    expect(getByText(BETA_LINE)).toBeTruthy();
  });

  for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
    it(`${name}: the Beta line and chips are readable`, () => {
      mockColors = colors;
      const banner = render(<BetaLine />);
      const bannerStyle = StyleSheet.flatten(banner.getByText(BETA_LINE).props.style);
      expect(contrastRatio(bannerStyle.color, colors.surfaceTertiary)).toBeGreaterThanOrEqual(4.5);

      const chips = render(
        <ChoiceChips options={[{ value: 'a', label: 'Picked' }, { value: 'b', label: 'Other' }]} value="a" onChange={jest.fn()} />,
      );
      const picked = StyleSheet.flatten(chips.getByText('Picked').props.style);
      const other = StyleSheet.flatten(chips.getByText('Other').props.style);
      expect(contrastRatio(picked.color, colors.text)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(other.color, colors.background)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('the round', () => {
  const setup = (onSave = jest.fn(async () => {})) => {
    const theCase = anesCase({ monitors: monitors('pulse_oximeter', 'bp_cuff'), staffingMode: 'surgeon_led' });
    const r = record({ readings: [reading('14:15', { pulse: 76, systolic: 118, diastolic: 72, spo2: 98 })] });
    const view = render(<RoundPanel anesCase={theCase} record={r} nowMs={now} onClose={jest.fn()} onSave={onSave} />);
    return { ...view, onSave };
  };

  it('starts empty: the last reading is a hint beside the field, never a value in it', () => {
    const { getByTestId, getByText, queryByText } = setup();
    expect(getByTestId('anesthesia-round-pulse').props.children).toBe('_');
    expect(getByTestId('anesthesia-round-systolic').props.children).toBe('');
    expect(getByTestId('anesthesia-round-spo2').props.children).toBe('');
    expect(getByText('last 76')).toBeTruthy();
    expect(getByText('last 118')).toBeTruthy();
    expect(queryByText(/same as last/i)).toBeNull();
  });

  it('types on the pad, notes a value outside the usual range, and still saves it', async () => {
    const { getByLabelText, getByTestId, getByText, onSave } = setup();
    for (const key of ['3', '0', '0']) fireEvent.press(getByLabelText(`Key ${key}`));
    expect(getByTestId('anesthesia-round-pulse').props.children).toBe('300');
    expect(getByText('Check this value: Pulse 300 /min is outside the usual range (20–250).')).toBeTruthy();
    expect(getByText('The round saves as typed.')).toBeTruthy();
    fireEvent.press(getByLabelText('Responds to voice: Yes'));
    fireEvent.press(getByText('Save round'));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ pulse: 300, systolic: null, spo2: null, respondsToVoice: 'yes' }),
      now,
    );
  });

  it('an empty round is not saved', () => {
    const { getByText, onSave } = setup();
    fireEvent.press(getByText('Save round'));
    expect(getByText('Enter at least one reading.')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('the dose', () => {
  const doses = [dose('Ketamine', 7, 'mg', '14:05', { drugKey: 'ketamine' })];
  const setup = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) => {
    const onSave = jest.fn(async () => {});
    const view = render(
      <DosePanel
        template={templateByKey('ketamine')!}
        record={record({ doses })}
        facts={facts}
        nowMs={now}
        onClose={jest.fn()}
        onSave={onSave}
        {...props}
      />,
    );
    return { ...view, onSave };
  };

  it('never starts with a number: picking a drug sets unit and route only', () => {
    const { getByTestId, getByLabelText, getByText } = setup();
    expect(getByTestId('anesthesia-dose-value').props.children).toBe('_');
    fireEvent.press(getByLabelText('Drug: Ketamine'));
    expect(getByTestId('anesthesia-dose-value').props.children).toBe('_');
    expect(getByText('Total so far: 7 mg')).toBeTruthy();
    fireEvent.press(getByText('Save dose'));
    expect(getByText('Enter the dose.')).toBeTruthy();
  });

  it('shows the running total and the typed dose per kg, and saves what was typed', async () => {
    const { getByLabelText, getByText, onSave } = setup();
    fireEvent.press(getByLabelText('Drug: Ketamine'));
    for (const key of ['3', '1']) fireEvent.press(getByLabelText(`Key ${key}`));
    expect(getByText('This dose: 0.5 mg per kg (chart weight 62 kg)')).toBeTruthy();
    fireEvent.press(getByText('Save dose'));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith(
      { drug: 'Ketamine', drugKey: 'ketamine', strength: null, dose: 31, unit: 'mg', route: 'IV' },
      now,
    );
  });

  it('without a weight it says so and shows no per kg', () => {
    const { getByLabelText, getByText, queryByText } = setup({ facts: { ...facts, weight: null } });
    fireEvent.press(getByLabelText('Drug: Ketamine'));
    fireEvent.press(getByLabelText('Key 5'));
    expect(getByText('No weight on the chart: per kg is not shown.')).toBeTruthy();
    expect(queryByText(/per kg \(/)).toBeNull();
  });

  it('the watcher reads the dose back before it is saved', async () => {
    const { getByLabelText, getByText, getByTestId, onSave } = setup({ readBack: true, calledOutBy: 'Dr Surgeon', initialDrugKey: 'ketamine' });
    fireEvent.press(getByLabelText('Key 9'));
    fireEvent.press(getByText('Next: read it back'));
    expect(onSave).not.toHaveBeenCalled();
    expect(getByTestId('anesthesia-read-back-text').props.children).toBe('Ketamine 9 mg IV');
    expect(getByText('Read it back')).toBeTruthy();
    fireEvent.press(getByText('Confirm'));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ drug: 'Ketamine', dose: 9, calledOutBy: 'Dr Surgeon', readBack: true }),
      now,
    );
  });
});

describe('the now view and the watcher’s screen', () => {
  const started = record({
    events: [event('anesthesia_start', '14:00')],
    readings: [reading('14:05')],
  });

  it('shows the chart facts, the timers, quiet reminders and the NEXT step', () => {
    const onStep = jest.fn();
    const { getByText, getByTestId } = render(
      <NowView
        anesCase={anesCase()}
        template={spinal}
        record={started}
        facts={facts}
        nowMs={now}
        readOnly={false}
        drugs={DRUG_LIST}
        onOpenPanel={jest.fn()}
        onStep={onStep}
        onSkip={jest.fn()}
      />,
    );
    expect(getByText('M.Q. · 62 kg (date not recorded)')).toBeTruthy();
    expect(getByText('Allergy: Penicillin')).toBeTruthy();
    expect(getByText('Spinal · 20:00 since start')).toBeTruthy();
    expect(getByTestId('anesthesia-last-reading').props.children).toBe('last 118/72 · pulse 76 · SpO2 98 (14:05, 15:00 ago)');
    expect(getByText('Round overdue by 10:00')).toBeTruthy();
    expect(getByText('Antibiotic not charted yet')).toBeTruthy();
    fireEvent.press(getByText('NEXT: Checklist pause 1'));
    expect(onStep).toHaveBeenCalledWith('checklist_1', now);
  });

  it('a signed case offers nothing to chart', () => {
    const { queryByText } = render(
      <NowView
        anesCase={anesCase({ status: 'signed' })}
        template={spinal}
        record={started}
        facts={facts}
        nowMs={now}
        readOnly
        drugs={DRUG_LIST}
        onOpenPanel={jest.fn()}
        onStep={jest.fn()}
        onSkip={jest.fn()}
      />,
    );
    expect(queryByText('Round')).toBeNull();
    expect(queryByText(/^NEXT:/)).toBeNull();
  });

  it('the watcher gets a Round button, the planned drugs by name only, and Call for help', () => {
    const onDose = jest.fn();
    const onHelp = jest.fn();
    const { getByText, getAllByText, queryByText } = render(
      <WatcherView
        anesCase={anesCase({ staffingMode: 'surgeon_led', noSeparateWatcher: true })}
        template={templateByKey('ketamine')!}
        record={record({ events: [...started.events, event('help_called', '14:10')] })}
        facts={facts}
        nowMs={now}
        readOnly={false}
        onRound={jest.fn()}
        onDose={onDose}
        onCallForHelp={onHelp}
      />,
    );
    expect(getByText('No separate person watching')).toBeTruthy();
    expect(getAllByText('Round').length).toBeGreaterThan(0);
    fireEvent.press(getByText('Ketamine'));
    expect(onDose).toHaveBeenCalledWith('ketamine');
    // Planned drugs are names: no number sits on any button.
    for (const name of ['Ketamine', 'Midazolam', 'Diazepam', 'Atropine', 'Morphine', 'Antibiotic']) {
      expect(getByText(name)).toBeTruthy();
    }
    expect(queryByText(/\d+\s?(mg|mcg|ml)\b/)).toBeNull();
    fireEvent.press(getByText('Call for help'));
    expect(onHelp).toHaveBeenCalledTimes(1);
    expect(getByText(/^Logged at 14:10\./)).toBeTruthy();
  });
});

describe('a checklist pause', () => {
  it('opens its items as ticks, and the info sheet carries WHO’s credit line exactly', async () => {
    const onSave = jest.fn(async () => {});
    const { getByText, getByLabelText, queryByText } = render(
      <ChecklistPanel pauseKey="checklist_1" nowMs={now} onClose={jest.fn()} onSave={onSave} />,
    );
    expect(getByText('Before induction of anaesthesia')).toBeTruthy();
    expect(getByText('Save pause (0 of 7 ticked)')).toBeTruthy();
    fireEvent.press(getByLabelText('Is the pulse oximeter on the patient and functioning?'));
    fireEvent.press(getByLabelText('Does the patient have a known allergy?: Yes'));
    expect(getByText('Save pause (2 of 7 ticked)')).toBeTruthy();

    expect(queryByText(CHECKLIST_CREDIT)).toBeNull();
    fireEvent.press(getByLabelText('About the checklist'));
    expect(getByText(CHECKLIST_CREDIT)).toBeTruthy();

    fireEvent.press(getByText('Save pause (2 of 7 ticked)'));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith({ oximeter: 'done', allergy: 'Yes' }, now);
  });
});

describe('the local anesthetic limit check', () => {
  const block = templateByKey('block_local')!;
  const light = { initials: 'M.Q.', weight: { kg: 60, measuredAt: null }, allergies: 'No known allergies' };
  const given = [dose('Lidocaine', 100, 'mg', '14:05', { drugKey: 'lidocaine', route: 'Local' })];
  const setup = (props: Partial<React.ComponentProps<typeof DosePanel>> = {}) => {
    const onSave = jest.fn(async () => {});
    const view = render(
      <DosePanel
        template={block}
        record={record({ doses: given })}
        facts={light}
        nowMs={now}
        limitTable={LOAD_CALC_TABLE}
        onClose={jest.fn()}
        onSave={onSave}
        {...props}
      />,
    );
    return { ...view, onSave };
  };

  it('off: the dose form asks nothing about epinephrine and shows no limit', () => {
    const { getByLabelText, queryByText, queryByTestId } = setup({ limitTable: null });
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    expect(queryByText('With epinephrine')).toBeNull();
    expect(queryByText('Volume and strength')).toBeNull();
    expect(queryByTestId('anesthesia-dose-limit-check')).toBeNull();
  });

  it('a drug that is not in the table gets no check and no message', () => {
    const { getByLabelText, queryByText, queryByTestId } = setup();
    fireEvent.press(getByLabelText('Drug: Midazolam'));
    fireEvent.press(getByLabelText('Key 9'));
    expect(queryByText('With epinephrine')).toBeNull();
    expect(queryByTestId('anesthesia-dose-limit-check')).toBeNull();
  });

  it('a drug in the table shows mg, mg per kg, the limit and the percent, and still starts empty', () => {
    const { getByLabelText, getByText, getByTestId } = setup();
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    expect(getByTestId('anesthesia-dose-value').props.children).toBe('_');
    expect(getByText('Table: LoAD Calc (Geneva)')).toBeTruthy();
    expect(getByText('Limit: 180 mg (3 mg per kg × 60 kg)')).toBeTruthy();
    for (const key of ['5', '0']) fireEvent.press(getByLabelText(`Key ${key}`));
    expect(getByText('Lidocaine: 150 mg with this dose (2.5 mg per kg)')).toBeTruthy();
    expect(getByText('83% of the limit')).toBeTruthy();
    fireEvent.press(getByLabelText('Epinephrine: With epinephrine'));
    expect(getByText("Limit with epinephrine: 400 mg (the table's maximum)")).toBeTruthy();
  });

  it('volume and strength: shows the working and saves the milligrams', async () => {
    const { getByLabelText, getByText, getByTestId, onSave } = setup();
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    fireEvent.press(getByLabelText('Enter as: Volume and strength'));
    expect(getByTestId('anesthesia-dose-working').props.children).toBe('Type the volume and the strength. 1% is 10 mg/mL.');
    fireEvent.press(getByLabelText('Key 5'));
    fireEvent.press(getByLabelText('Strength field'));
    fireEvent.press(getByLabelText('Key 1'));
    expect(getByTestId('anesthesia-dose-working').props.children).toBe('5 mL × 1% (10 mg/mL) = 50 mg');
    expect(getByTestId('anesthesia-dose-value').props.children).toBe('50');
    fireEvent.press(getByText('Save dose'));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith(
      { drug: 'Lidocaine', drugKey: 'lidocaine', strength: '1%', dose: 50, unit: 'mg', route: 'Local', withEpinephrine: false, volumeMl: 5, mgPerMl: 10 },
      now,
    );
  });

  it('past the limit it asks once, and saves on "Save anyway"', async () => {
    const { getByLabelText, getByText, getByTestId, queryByTestId, onSave } = setup();
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    for (const key of ['9', '4']) fireEvent.press(getByLabelText(`Key ${key}`));
    expect(getByText('108% of the limit')).toBeTruthy();
    expect(getByText('Over the limit in your table')).toBeTruthy();
    fireEvent.press(getByText('Save dose'));
    expect(onSave).not.toHaveBeenCalled();
    expect(getByTestId('anesthesia-over-limit-question').props.children).toBe(
      'This takes lidocaine to 108% of the limit in your table. Save anyway?',
    );
    fireEvent.press(getByText('Go back'));
    expect(queryByTestId('anesthesia-over-limit-question')).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.press(getByText('Save dose'));
    fireEvent.press(getByText('Save anyway'));
    await Promise.resolve();
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ drug: 'Lidocaine', dose: 94, unit: 'mg' }), now);
  });

  it('no weight: says only the maximum in mg is checked', () => {
    const { getByLabelText, getByText } = setup({ facts: { ...light, weight: null } });
    fireEvent.press(getByLabelText('Drug: Lidocaine'));
    expect(getByText("No weight: only the table's maximum in mg is checked")).toBeTruthy();
    expect(getByText("Limit: 300 mg (the table's maximum)")).toBeTruthy();
  });

  it('on the now view: each drug, and "Together" when there are two', () => {
    const doses = [
      dose('Lidocaine', 135, 'mg', '14:05', { drugKey: 'lidocaine' }),
      dose('Bupivacaine', 50, 'mg', '14:20', { drugKey: 'bupivacaine' }),
    ];
    const { getByText, getByLabelText, queryByText, toJSON } = render(
      <CaseLimitCheck table={STATPEARLS_TABLE} doses={doses} weightKg={60} />,
    );
    expect(getByText('Lidocaine: 135 mg given (2.25 mg per kg)')).toBeTruthy();
    expect(getByText('50% of the limit')).toBeTruthy();
    expect(getByText('33% of the limit')).toBeTruthy();
    expect(getByText('Together: 83% (percentages added)')).toBeTruthy();
    expect(queryByText('Over the limit in your table')).toBeNull();
    fireEvent.press(getByLabelText('About the limit check'));
    expect(getByText(CHECK_NOT_ADVICE)).toBeTruthy();
    expect(getByText('It does not adjust for age, pregnancy, or heart, liver or kidney disease.')).toBeTruthy();
    expect(getByText(STATPEARLS_TABLE.sourceUrl!)).toBeTruthy();
    expect(toJSON()).not.toBeNull();
  });

  it('on the now view: nothing while the check is off or no table drug is charted', () => {
    expect(render(<CaseLimitCheck table={null} doses={given} weightKg={60} />).toJSON()).toBeNull();
    const ketamine = [dose('Ketamine', 7, 'mg', '14:05', { drugKey: 'ketamine' })];
    expect(render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={ketamine} weightKg={60} />).toJSON()).toBeNull();
  });

  for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
    it(`${name}: the over-limit text is readable and carries one accent`, () => {
      mockColors = colors;
      const over = [dose('Lidocaine', 200, 'mg', '14:05', { drugKey: 'lidocaine' })];
      const { getByText, getByTestId } = render(<CaseLimitCheck table={LOAD_CALC_TABLE} doses={over} weightKg={60} />);
      const text = StyleSheet.flatten(getByText('Over the limit in your table').props.style);
      expect(contrastRatio(text.color, colors.surface)).toBeGreaterThanOrEqual(4.5);
      const blockStyle = StyleSheet.flatten(getByTestId('anesthesia-limit-check').props.style);
      expect(blockStyle.borderLeftColor).toBe(colors.warning);
      expect(blockStyle.backgroundColor).toBe(colors.surface);
    });
  }

  it('the setting: off by default, both published tables with their sources, and the reminder that they differ', () => {
    const onChange = jest.fn();
    const { getByText, getByLabelText } = render(
      <LimitsView settings={DEFAULT_LIMIT_SETTINGS} onChange={onChange} onClose={jest.fn()} />,
    );
    expect(getByText(LIMITS_DIFFER)).toBeTruthy();
    expect(getByLabelText('Table: Off: no limit check').props.accessibilityState).toEqual({ selected: true });
    expect(getByText('Lidocaine: 3 mg per kg, at most 300 mg')).toBeTruthy();
    expect(getByText('Lidocaine: 4.5 mg per kg, at most 300 mg')).toBeTruthy();
    expect(getByText(LOAD_CALC_TABLE.sourceUrl!)).toBeTruthy();
    expect(getByText(STATPEARLS_TABLE.sourceUrl!)).toBeTruthy();
    fireEvent.press(getByLabelText('Table: StatPearls table'));
    expect(onChange).toHaveBeenCalledWith({ tableId: 'statpearls', ownRows: [] });
  });

  it('the setting: our own table takes typed rows', () => {
    const onChange = jest.fn();
    const settings = { tableId: 'own' as const, ownRows: [{ ...emptyOwnRow(), name: 'Lidocaine', mgPerKg: '4' }] };
    const { getByText, getByLabelText } = render(<LimitsView settings={settings} onChange={onChange} onClose={jest.fn()} />);
    expect(getByText('In use: Lidocaine: 4 mg per kg.')).toBeTruthy();
    fireEvent.changeText(getByLabelText('Row 1: Maximum, mg'), '280');
    expect(onChange).toHaveBeenCalledWith({ tableId: 'own', ownRows: [{ ...emptyOwnRow(), name: 'Lidocaine', mgPerKg: '4', maxMg: '280' }] });
    fireEvent.press(getByText('Add a row'));
    expect(onChange).toHaveBeenLastCalledWith({ tableId: 'own', ownRows: [settings.ownRows[0], emptyOwnRow()] });
  });

  describe('the admin’s save of the table', () => {
    const save = (settings: LimitSettings, inUse: LimitSettings = DEFAULT_LIMIT_SETTINGS, onSave = jest.fn(), onChange = jest.fn()) => ({
      onSave,
      onChange,
      ...render(<LimitsView settings={settings} inUse={inUse} onChange={onChange} onClose={jest.fn()} onSave={onSave} />),
    });
    const disabled = (button: { props: { accessibilityState?: { disabled?: boolean } } }) => button.props.accessibilityState?.disabled === true;

    it('a tap on a choice only changes the draft: nothing is saved', () => {
      const { onSave, onChange, getByLabelText } = save(DEFAULT_LIMIT_SETTINGS);
      fireEvent.press(getByLabelText('Table: Our own table'));
      fireEvent.press(getByLabelText('Table: StatPearls table'));
      expect(onChange).toHaveBeenCalledTimes(2);
      expect(onSave).not.toHaveBeenCalled();
    });

    it('nothing chosen yet: Save is off and says why, so a stray tap leaves no row', () => {
      const { onSave, getByTestId, queryByTestId } = save(DEFAULT_LIMIT_SETTINGS);
      expect(getByTestId('anesthesia-limits-problem').props.children).toBe(LIMIT_CHOICE_UNCHANGED);
      expect(disabled(getByTestId('anesthesia-limits-save'))).toBe(true);
      fireEvent.press(getByTestId('anesthesia-limits-save'));
      expect(queryByTestId('anesthesia-limits-confirm')).toBeNull();
      expect(onSave).not.toHaveBeenCalled();
    });

    it('the table already in use is not saved again', () => {
      const inUse = { tableId: 'statpearls' as const, ownRows: [] };
      const { onSave, getByTestId } = save(inUse, inUse);
      expect(disabled(getByTestId('anesthesia-limits-save'))).toBe(true);
      fireEvent.press(getByTestId('anesthesia-limits-save'));
      expect(onSave).not.toHaveBeenCalled();
    });

    it('our own table with no complete row: nothing can be saved, and the screen says what is missing', () => {
      const cases: [LimitSettings['ownRows'], string][] = [
        [[], OWN_TABLE_NEEDS_A_ROW],
        [[emptyOwnRow()], 'Type the drug.'],
        [[{ ...emptyOwnRow(), name: 'Madeupcaine' }], 'Madeupcaine: type mg per kg, a maximum in mg, or both.'],
      ];
      for (const [ownRows, why] of cases) {
        const { onSave, getByTestId, queryByTestId, unmount } = save({ tableId: 'own', ownRows });
        expect(getByTestId('anesthesia-limits-problem').props.children).toBe(why);
        expect(disabled(getByTestId('anesthesia-limits-save'))).toBe(true);
        fireEvent.press(getByTestId('anesthesia-limits-save'));
        expect(queryByTestId('anesthesia-limits-confirm')).toBeNull();
        expect(onSave).not.toHaveBeenCalled();
        unmount();
      }
    });

    it('a published table saves only after a second, deliberate tap that shows its source', () => {
      const { onSave, getByTestId, getByText, queryByTestId } = save({ tableId: 'statpearls', ownRows: [] });
      expect(queryByTestId('anesthesia-limits-problem')).toBeNull();
      fireEvent.press(getByTestId('anesthesia-limits-save'));
      // The question, with the table's name, source and address in view. Still nothing saved.
      expect(getByTestId('anesthesia-limits-confirm')).toBeTruthy();
      expect(getByText('Use this table for the whole organization?')).toBeTruthy();
      expect(getByText(STATPEARLS_TABLE.name)).toBeTruthy();
      expect(getByText(`Source: ${STATPEARLS_TABLE.source}`)).toBeTruthy();
      expect(getByText(STATPEARLS_TABLE.sourceUrl!)).toBeTruthy();
      expect(getByText(CHECK_NOT_ADVICE)).toBeTruthy();
      expect(onSave).not.toHaveBeenCalled();
      // Go back: the list again, nothing saved.
      fireEvent.press(getByTestId('anesthesia-limits-confirm-back'));
      expect(queryByTestId('anesthesia-limits-confirm')).toBeNull();
      expect(onSave).not.toHaveBeenCalled();
      // Again, and yes.
      fireEvent.press(getByTestId('anesthesia-limits-save'));
      fireEvent.press(getByText('Yes, use this table'));
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('our own table with a complete row asks the same way, with the rows that would be used', () => {
      const settings = { tableId: 'own' as const, ownRows: [{ ...emptyOwnRow(), name: 'Madeupcaine', mgPerKg: '4' }] };
      const { onSave, getByTestId, getByText } = save(settings);
      fireEvent.press(getByTestId('anesthesia-limits-save'));
      expect(getByText(OWN_TABLE_SOURCE_LINE)).toBeTruthy();
      expect(getByText('Madeupcaine: 4 mg per kg')).toBeTruthy();
      expect(onSave).not.toHaveBeenCalled();
      fireEvent.press(getByTestId('anesthesia-limits-confirm-yes'));
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it('switching the check off after a table was in use asks too', () => {
      const { onSave, getByTestId, getByText } = save(DEFAULT_LIMIT_SETTINGS, { tableId: 'load_calc', ownRows: [] });
      fireEvent.press(getByTestId('anesthesia-limits-save'));
      expect(getByText('Switch the limit check off for the whole organization?')).toBeTruthy();
      expect(onSave).not.toHaveBeenCalled();
      fireEvent.press(getByText('Yes, switch the check off'));
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });
});
