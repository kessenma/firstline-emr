import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { contrastRatio } from '@firstline/shared/org';
import { lightColors, darkColors } from '../../../../utils/colors';
import { PROTOTYPE_BANNER, templateByKey } from '../../../../utils/anesthesia/catalog';
import { CHECKLIST_CREDIT } from '../../../../utils/anesthesia/checklist';
import { at, anesCase, dose, event, monitors, reading, record } from '../../../../testing/anesthesiaFixtures';
import { AnesthesiaChartEntry } from '../AnesthesiaChartEntry';
import { ChecklistPanel } from '../ChecklistPanel';
import { DosePanel } from '../DosePanel';
import { NowView } from '../NowView';
import { ChoiceChips, PrototypeBanner } from '../parts';
import { RoundPanel } from '../RoundPanel';
import { WatcherView } from '../WatcherView';

let mockColors: Record<string, string> = lightColors;
jest.mock('../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => mockColors,
  useIsDarkMode: () => false,
}));

let mockEnabled = false;
const mockCount = jest.fn((..._args: unknown[]) => 2);
jest.mock('../../../../hooks/useAnesthesiaPrototype', () => ({
  useAnesthesiaPrototype: () => ({ enabled: mockEnabled, setEnabled: jest.fn() }),
}));
jest.mock('../../../../hooks/useAnesthesiaCase', () => ({
  usePatientCaseCount: (...args: unknown[]) => mockCount(...args),
}));
// The info sheet is the app's BottomSheet; here it only needs to show its children when open.
jest.mock('../../../BottomSheet', () => ({
  BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null),
}));

const spinal = templateByKey('spinal')!;
const facts = { initials: 'M.Q.', weight: { kg: 62, measuredAt: null }, allergies: 'Allergy: Penicillin' };
const now = at('14:20');

afterEach(() => {
  mockColors = lightColors;
  mockEnabled = false;
  mockCount.mockClear();
});

describe('the switch', () => {
  const entry = (
    <AnesthesiaChartEntry patientId="patient-1" onStartCase={jest.fn()} onOpenCases={jest.fn()} />
  );

  it('off: the chart shows nothing of the prototype and runs no query', () => {
    const { toJSON } = render(entry);
    expect(toJSON()).toBeNull();
    expect(mockCount).not.toHaveBeenCalled();
  });

  it('on: the chart offers Start a case and this phone’s cases', () => {
    mockEnabled = true;
    const { getByText } = render(entry);
    expect(getByText('Start a case')).toBeTruthy();
    expect(getByText('Cases on this phone (2 here)')).toBeTruthy();
    expect(getByText('Anesthesia record (prototype)')).toBeTruthy();
  });
});

describe('the prototype banner and chips', () => {
  it('says what every prototype screen must say', () => {
    const { getByText } = render(<PrototypeBanner />);
    expect(getByText(PROTOTYPE_BANNER)).toBeTruthy();
  });

  for (const [name, colors] of Object.entries({ light: lightColors, dark: darkColors })) {
    it(`${name}: banner text and chips are readable`, () => {
      mockColors = colors;
      const banner = render(<PrototypeBanner />);
      const bannerStyle = StyleSheet.flatten(banner.getByText(PROTOTYPE_BANNER).props.style);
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
