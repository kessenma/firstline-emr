// The phone's form for the assessment before anesthesia (AssessmentFormView.tsx). Held here:
// - its items are the shared list's, in the shared order, in the web's words: a new item on the
//   web fails this file until the phone has it;
// - it opens with nothing picked, nothing typed and nothing taken from the chart;
// - a picked answer can be put back; every item may stay empty;
// - no colour and no order follows from an answer;
// - it is one scrolling page with Save at its end, and nothing fixed on screen;
// - a correction starts from what was written.
// Made-up people only; every value is a test value.
import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import {
  AIRWAY_ITEMS,
  ASA_CLASS_OPTIONS,
  ASA_EMERGENCY_LABEL,
  ASSESSMENT_WORDS,
  HISTORY_ITEMS,
  HISTORY_SIGNS,
  LAST_CLEAR_FLUIDS_LABEL,
  LAST_SOLIDS_LABEL,
  NOT_READY_LABEL,
  READY_LABEL,
  TECHNIQUES,
  asaChoiceLabel,
  assessmentDraftLine,
  assessmentWeightLine,
  emptyAssessmentDraft,
  historyAnswerLabel,
  type AnesthesiaAssessmentRow,
  type AssessmentDraft,
} from '@firstline/shared/anesthesia';
import { FASTING_PICK, READY_UNPICKED_NOTE } from '../../../../../utils/anesthesia/assessment';
import { AssessmentFormView, type AssessmentFormViewProps, type AssessmentSaveResult } from '../AssessmentFormView';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
  useIsDarkMode: () => false,
}));

// The phone's own picker, stood in for: the wheels are a view whose onChange a test calls as
// the picker would, and Android's dialogs are calls a test answers.
const mockAndroidOpen = jest.fn();
jest.mock('@react-native-community/datetimepicker', () => {
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => <View {...props} />,
    DateTimePickerAndroid: { open: (params: unknown) => mockAndroidOpen(params) },
  };
});

/** A person picks a time on the wheels of one fasting field (iOS) and taps Done. */
function pickOnWheels(view: ReturnType<typeof render>, testID: string, picked: Date) {
  fireEvent.press(view.getByTestId(`${testID}-pick`));
  fireEvent(view.getByTestId(`${testID}-wheels-picker`), 'change', { type: 'set' }, picked);
  fireEvent.press(view.getByTestId(`${testID}-wheels-done`));
}

const W = ASSESSMENT_WORDS;
const WEIGHT = '61.5 kg, date not recorded';
const ALLERGY = 'Allergy: test-allergen';

function open(over: Partial<AssessmentFormViewProps> = {}) {
  const saved: AssessmentDraft[] = [];
  const onSave = jest.fn(async (draft: AssessmentDraft) => {
    saved.push(draft);
    return { ok: true } as const;
  });
  const onCancel = jest.fn();
  const view = render(
    <AssessmentFormView replaces={null} weightLine={WEIGHT} allergyLine={ALLERGY} onSave={onSave} onCancel={onCancel} {...over} />,
  );
  const save = async () => {
    await act(async () => {
      fireEvent.press(view.getByTestId('assessment-save'));
    });
    return saved[saved.length - 1];
  };
  return { view, onSave, onCancel, save };
}

const madeUpAssessment = (over: Partial<AnesthesiaAssessmentRow> = {}): AnesthesiaAssessmentRow => ({
  id: 'a-1',
  patientId: 'p-1',
  caseId: null,
  happenedAt: new Date(2026, 2, 3, 9, 0).toISOString(),
  enteredAt: new Date(2026, 2, 3, 9, 0).toISOString(),
  receivedAt: new Date(2026, 2, 3, 9, 0).toISOString(),
  updatedAt: new Date(2026, 2, 3, 9, 0).toISOString(),
  authorId: null,
  authorName: 'Dr Made-up Tester',
  deviceId: 'test-phone-1',
  uploadedById: null,
  status: 'final',
  struckAt: null,
  struckById: null,
  struckByName: null,
  replaces: null,
  asaClass: 2,
  asaEmergency: true,
  airway: { mallampati: '3', expected_difficult: 'yes', note: 'test airway note' },
  lastSolidsAt: new Date(2026, 2, 2, 22, 0).toISOString(),
  lastClearFluidsAt: null,
  history: { heart: 'yes', smoker: 'no' },
  plan: 'Spinal: test plan note',
  consentNoted: true,
  ready: true,
  note: 'test note',
  ...over,
});

/** Everything in the form a person can tap that shows as picked or ticked. */
function pickedOrTicked(root: ReactTestInstance): string[] {
  return root
    .findAll((n) => typeof n.type === 'string' && (n.props.accessibilityState?.selected === true || n.props.accessibilityState?.checked === true))
    .map((n) => String(n.props.accessibilityLabel));
}

describe('the items are the shared list, in the web\'s words and order', () => {
  it('draws every class, finding, history item, technique and the two Ready choices', () => {
    const { view } = open();
    for (const o of ASA_CLASS_OPTIONS) expect(view.getByLabelText(`${W.asa}: ${asaChoiceLabel(o)}`)).toBeTruthy();
    expect(view.getByLabelText(ASA_EMERGENCY_LABEL)).toBeTruthy();
    for (const item of AIRWAY_ITEMS) {
      for (const o of item.options) expect(view.getByLabelText(`${item.label}: ${o.label}`)).toBeTruthy();
    }
    for (const item of HISTORY_ITEMS) {
      for (const h of HISTORY_SIGNS) expect(view.getByLabelText(historyAnswerLabel(item.label, h.answer))).toBeTruthy();
    }
    for (const t of TECHNIQUES) expect(view.getByLabelText(`${W.technique}: ${t}`)).toBeTruthy();
    expect(view.getByLabelText(`${W.readyQuestion}: ${READY_LABEL}`)).toBeTruthy();
    expect(view.getByLabelText(`${W.readyQuestion}: ${NOT_READY_LABEL}`)).toBeTruthy();
    for (const label of [W.airwayNote, W.historyNote, W.planNote, W.note, W.consent]) expect(view.getByLabelText(label)).toBeTruthy();
    expect(view.getByText(LAST_SOLIDS_LABEL)).toBeTruthy();
    expect(view.getByText(LAST_CLEAR_FLUIDS_LABEL)).toBeTruthy();
    expect(view.getByText(W.historyHint)).toBeTruthy();
    expect(view.getByText(W.readyKept)).toBeTruthy();
    expect(view.getByText(assessmentDraftLine())).toBeTruthy();
  });

  it('keeps the web\'s order: the groups, and the items inside them', () => {
    const { view } = open();
    const texts = view.root.findAll((n) => (n.type as unknown) === 'Text').map((n) => [n.props.children].flat().join(''));
    const at = (t: string) => {
      const i = texts.indexOf(t);
      if (i === -1) throw new Error(`not drawn: ${t}`);
      return i;
    };
    const order = [
      W.fromChart,
      W.asa,
      ...ASA_CLASS_OPTIONS.map((o) => asaChoiceLabel(o)),
      ASA_EMERGENCY_LABEL,
      W.airway,
      ...AIRWAY_ITEMS.map((i) => i.label),
      W.airwayNote,
      W.fasting,
      LAST_SOLIDS_LABEL,
      LAST_CLEAR_FLUIDS_LABEL,
      W.history,
      ...HISTORY_ITEMS.map((i) => i.label),
      W.historyNote,
      W.plan,
      W.technique,
      ...TECHNIQUES,
      W.planNote,
      W.consent,
      W.note,
      W.readyQuestion,
    ];
    const places = order.map(at);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it('every field the shared draft has can be filled on the phone: a new one on the web fails here', async () => {
    const { view, save } = open();
    // How a person fills each field of the draft on the phone. A field the shared draft gains
    // has no line here, and the last check of this test fails until the form has it.
    const fill: Record<keyof AssessmentDraft, () => void> = {
      asaClass: () => fireEvent.press(view.getByLabelText(`${W.asa}: ${asaChoiceLabel(ASA_CLASS_OPTIONS[2])}`)),
      asaEmergency: () => fireEvent.press(view.getByLabelText(ASA_EMERGENCY_LABEL)),
      airway: () => {
        for (const item of AIRWAY_ITEMS) fireEvent.press(view.getByLabelText(`${item.label}: ${item.options[item.options.length - 1].label}`));
      },
      airwayNote: () => fireEvent.changeText(view.getByTestId('assessment-airway-note'), 'test airway note'),
      lastSolidsAt: () => pickOnWheels(view, 'assessment-last-solids', new Date(2026, 2, 2, 22, 0)),
      lastClearFluidsAt: () => pickOnWheels(view, 'assessment-last-fluids', new Date(2026, 2, 3, 6, 0)),
      history: () => {
        HISTORY_ITEMS.forEach((item, i) => fireEvent.press(view.getByLabelText(historyAnswerLabel(item.label, HISTORY_SIGNS[i % 2].answer))));
      },
      historyNote: () => fireEvent.changeText(view.getByTestId('assessment-history-note'), 'test history note'),
      technique: () => fireEvent.press(view.getByLabelText(`${W.technique}: ${TECHNIQUES[1]}`)),
      planNote: () => fireEvent.changeText(view.getByTestId('assessment-plan-note'), 'test plan note'),
      consentNoted: () => fireEvent.press(view.getByLabelText(W.consent)),
      ready: () => fireEvent.press(view.getByLabelText(`${W.readyQuestion}: ${READY_LABEL}`)),
      note: () => fireEvent.changeText(view.getByTestId('assessment-note'), 'test note'),
    };
    expect(Object.keys(fill).sort()).toEqual(Object.keys(emptyAssessmentDraft()).sort());
    for (const key of Object.keys(emptyAssessmentDraft()) as (keyof AssessmentDraft)[]) fill[key]();

    const draft = await save();
    expect(draft).toEqual({
      asaClass: ASA_CLASS_OPTIONS[2].value,
      asaEmergency: true,
      airway: Object.fromEntries(AIRWAY_ITEMS.map((i) => [i.key, i.options[i.options.length - 1].value])),
      airwayNote: 'test airway note',
      lastSolidsAt: '2026-03-02T22:00',
      lastClearFluidsAt: '2026-03-03T06:00',
      history: Object.fromEntries(HISTORY_ITEMS.map((item, i) => [item.key, HISTORY_SIGNS[i % 2].answer])),
      historyNote: 'test history note',
      technique: TECHNIQUES[1],
      planNote: 'test plan note',
      consentNoted: true,
      ready: true,
      note: 'test note',
    });
    // Every field differs from the empty draft: none was left without a control.
    const empty = emptyAssessmentDraft();
    for (const key of Object.keys(empty) as (keyof AssessmentDraft)[]) expect({ key, same: JSON.stringify(draft[key]) === JSON.stringify(empty[key]) }).toEqual({ key, same: false });
  });
});

describe('nothing is proposed', () => {
  it('opens with nothing picked, nothing ticked and nothing typed', async () => {
    const { view, save } = open();
    expect(pickedOrTicked(view.root)).toEqual([]);
    for (const input of view.UNSAFE_getAllByType(require('react-native').TextInput)) expect(input.props.value).toBe('');
    expect(view.getByTestId('assessment-ready-unpicked').props.children).toBe(READY_UNPICKED_NOTE);
    // Saved untouched, it is the shared empty draft: no default found its way in.
    expect(await save()).toEqual(emptyAssessmentDraft());
  });

  it('shows the chart\'s weight and allergies and copies neither into the assessment', async () => {
    const { view, save } = open();
    expect(view.getByText(assessmentWeightLine(WEIGHT))).toBeTruthy();
    expect(view.getByText(ALLERGY)).toBeTruthy();
    expect(JSON.stringify(await save())).not.toMatch(/61\.5|test-allergen/);
  });

  it('a picked answer is put back by tapping it again', async () => {
    const { view, save } = open();
    const taps = [
      `${W.asa}: ${asaChoiceLabel(ASA_CLASS_OPTIONS[0])}`,
      ASA_EMERGENCY_LABEL,
      `${AIRWAY_ITEMS[0].label}: ${AIRWAY_ITEMS[0].options[0].label}`,
      historyAnswerLabel(HISTORY_ITEMS[0].label, HISTORY_SIGNS[0].answer),
      `${W.technique}: ${TECHNIQUES[0]}`,
      W.consent,
    ];
    for (const label of taps) fireEvent.press(view.getByLabelText(label));
    expect(pickedOrTicked(view.root).sort()).toEqual([...taps].sort());
    for (const label of taps) fireEvent.press(view.getByLabelText(label));
    expect(pickedOrTicked(view.root)).toEqual([]);
    expect(await save()).toEqual(emptyAssessmentDraft());
  });

  it('a fasting time is picked on the wheels: opening and closing them keeps nothing, for either field', async () => {
    const { view, save } = open();
    fireEvent.press(view.getByLabelText(`${LAST_SOLIDS_LABEL}: ${FASTING_PICK}`));
    // Done before a wheel was turned keeps nothing, and neither does Cancel.
    fireEvent.press(view.getByTestId('assessment-last-solids-wheels-done'));
    fireEvent.press(view.getByTestId('assessment-last-solids-wheels-cancel'));
    expect(view.queryByTestId('assessment-last-solids-read-back')).toBeNull();
    expect(view.queryByTestId('assessment-last-fluids-read-back')).toBeNull();
    expect(await save()).toEqual(emptyAssessmentDraft());
  });

  it('a picked time is read back under its own field only, is saved as picked, and can be cleared again', async () => {
    const { view, save } = open();
    pickOnWheels(view, 'assessment-last-solids', new Date(2026, 2, 2, 22, 7));
    expect(view.getByTestId('assessment-last-solids-read-back').props.children).toBe('2 Mar 2026 22:07');
    expect(view.queryByTestId('assessment-last-fluids-read-back')).toBeNull();
    expect(await save()).toEqual({ ...emptyAssessmentDraft(), lastSolidsAt: '2026-03-02T22:07' });
    fireEvent.press(view.getByLabelText(`${LAST_SOLIDS_LABEL}: Clear`));
    expect(view.queryByTestId('assessment-last-solids-read-back')).toBeNull();
    expect(await save()).toEqual(emptyAssessmentDraft());
  });

  it('no colour and no order follows from an answer', () => {
    const fill = (n: ReactTestInstance) => StyleSheet.flatten(n.props.style).backgroundColor;
    const labels = (root: ReactTestInstance) => root.findAll((n) => (n.type as unknown) === 'Text').map((n) => [n.props.children].flat().join(''));
    const before = open();
    const orderBefore = labels(before.view.root);
    const item = HISTORY_ITEMS[3];
    fireEvent.press(before.view.getByLabelText(`${item.label}: yes`));
    const yes = fill(before.view.getByLabelText(`${item.label}: yes`));
    fireEvent.press(before.view.getByLabelText(`${HISTORY_ITEMS[4].label}: no`));
    const no = fill(before.view.getByLabelText(`${HISTORY_ITEMS[4].label}: no`));
    // A picked "yes" and a picked "no" look the same; so do Ready and Not ready.
    expect(yes).toBe(no);
    fireEvent.press(before.view.getByLabelText(`${W.readyQuestion}: ${READY_LABEL}`));
    const ready = fill(before.view.getByLabelText(`${W.readyQuestion}: ${READY_LABEL}`));
    fireEvent.press(before.view.getByLabelText(`${W.readyQuestion}: ${NOT_READY_LABEL}`));
    expect(fill(before.view.getByLabelText(`${W.readyQuestion}: ${NOT_READY_LABEL}`))).toBe(ready);
    fireEvent.press(before.view.getByLabelText(`${AIRWAY_ITEMS[4].label}: ${AIRWAY_ITEMS[4].options[0].label}`));
    // The only text that went is the note under the unpicked Ready choice.
    expect(labels(before.view.root)).toEqual(orderBefore.filter((t) => t !== READY_UNPICKED_NOTE));
  });
});

describe('one scrolling page, Save at its end', () => {
  it('the whole form, Save included, is inside one scroll view with nothing fixed', () => {
    const { view } = open();
    const scroll = view.UNSAFE_getByType(ScrollView);
    expect(scroll.props.testID).toBe('assessment-form');
    expect(scroll.props.stickyHeaderIndices).toBeUndefined();
    expect(within(scroll).getByTestId('assessment-save')).toBeTruthy();
    expect(within(scroll).getByTestId('assessment-form-title')).toBeTruthy();
    const fixed = view.root.findAll((n) => typeof n.type === 'string' && ['absolute', 'fixed', 'sticky'].includes(StyleSheet.flatten(n.props.style)?.position));
    expect(fixed.map((n) => String(n.props.testID ?? n.type))).toEqual([]);
    // Save and Cancel are the last things a person can press.
    const pressable = view.root.findAll((n) => typeof n.type === 'string' && typeof n.props.accessibilityLabel === 'string' && n.props.accessibilityRole === 'button');
    expect(pressable.slice(-2).map((n) => n.props.accessibilityLabel)).toEqual([W.saveNew, W.cancel]);
  });

  it('what the reader refuses is shown, and goes once the form changes', async () => {
    const onSave = jest.fn(async (): Promise<AssessmentSaveResult> => ({ ok: false, errors: ['Test refusal.'] }));
    const { view } = open({ onSave });
    await act(async () => {
      fireEvent.press(view.getByTestId('assessment-save'));
    });
    expect(within(view.getByTestId('assessment-form-errors')).getByText('Test refusal.')).toBeTruthy();
    fireEvent.press(view.getByLabelText(W.consent));
    expect(view.queryByTestId('assessment-form-errors')).toBeNull();
  });

  it('Cancel leaves without saving', () => {
    const { view, onSave, onCancel } = open();
    fireEvent.press(view.getByTestId('assessment-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('a correction', () => {
  it('starts from what was written, says the original stays, and saves under the correction\'s name', async () => {
    const { view, save } = open({ replaces: madeUpAssessment() });
    expect(view.getByTestId('assessment-form-title').props.children).toBe(W.openCorrection);
    expect(view.getByText(W.correctionKeeps)).toBeTruthy();
    expect(view.getByTestId('assessment-save').props.accessibilityLabel).toBe(W.saveCorrection);
    expect(pickedOrTicked(view.root).sort()).toEqual(
      [
        `${W.asa}: ${asaChoiceLabel(ASA_CLASS_OPTIONS[1])}`,
        ASA_EMERGENCY_LABEL,
        `${AIRWAY_ITEMS[0].label}: ${AIRWAY_ITEMS[0].options[2].label}`,
        `${AIRWAY_ITEMS[4].label}: ${AIRWAY_ITEMS[4].options[0].label}`,
        `${HISTORY_ITEMS[0].label}: yes`,
        `${HISTORY_ITEMS.find((i) => i.key === 'smoker')!.label}: no`,
        `${W.technique}: Spinal`,
        W.consent,
        `${W.readyQuestion}: ${READY_LABEL}`,
      ].sort(),
    );
    expect(view.queryByTestId('assessment-ready-unpicked')).toBeNull();
    expect(await save()).toMatchObject({
      asaClass: 2,
      asaEmergency: true,
      airwayNote: 'test airway note',
      lastSolidsAt: '2026-03-02T22:00',
      lastClearFluidsAt: '',
      technique: 'Spinal',
      planNote: 'test plan note',
      ready: true,
      note: 'test note',
    });
  });

  it('a first assessment says nothing about a correction', () => {
    const { view } = open();
    expect(view.getByTestId('assessment-form-title').props.children).toBe(W.openNew);
    expect(view.queryByText(W.correctionKeeps)).toBeNull();
  });
});
