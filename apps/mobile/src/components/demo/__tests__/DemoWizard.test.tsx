// The demo's entry wizard on the phone (docs/features/specialties-and-demo-entry, "The demo
// entry" and "Screens: phone"): what each screen shows and reads out, that nothing is chosen
// for the visitor, that only what the server lists is drawn, what an entry sends, and what
// happens when it does not work. The words themselves are held against the web's by
// utils/__tests__/demoWizard.sameAsWeb.test.ts.
import React from 'react';
import { BackHandler } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import type { DemoEntryInfo } from '@firstline/shared/demo';

jest.mock('../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../utils/colors').lightColors,
}));
jest.mock('lucide-react-native', () => ({ ChevronRight: () => null, Info: () => null, X: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaProvider: View, SafeAreaView: View };
});

import { DemoWizard, type DemoEnterOutcome, type DemoWizardProps } from '../DemoWizard';
import {
  BIG_TEXT_SCALE,
  REMEMBERED_CHOICE_KEY,
  SERVER_PROBLEM_SENTENCES,
  WIZARD_TEXT as T,
  type ChoiceStore,
  type DemoEntryRequest,
  type KnownDemoVisitor,
} from '../../../utils/demoWizard';
import type { DemoVisitorCheck } from '../../../services/demoWizardCalls';

const NAMES = ['Foot & Ankle', 'Spine', 'Hand & Upper Extremity'];
/** What a server offers today. */
const TODAY: DemoEntryInfo = {
  kinds: [
    { role: 'triage', label: 'Triage' },
    { role: 'doctor', label: 'Clinician', field: 'Orthopedics', specialties: NAMES },
  ],
  guides: {},
};
/** The day it also lists the two beta fields. */
const WITH_BETA: DemoEntryInfo = {
  kinds: [
    ...TODAY.kinds,
    { role: 'anesthesia', label: 'Clinician', field: 'Anesthesia', beta: true },
    { role: 'mental', label: 'Clinician', field: 'Mental health', beta: true },
  ],
  guides: {},
};
const NOTICE = 'Demo. Made-up patients.';
const KNOWN: KnownDemoVisitor = {
  known: true,
  label: 'Clinician',
  field: 'Orthopedics',
  specialty: 'Spine',
  adminRights: true,
  lastUsed: '2026-12-22T09:00:00Z',
};

const memoryStore = (text?: string) => {
  const kept = new Map<string, string>(text ? [[REMEMBERED_CHOICE_KEY, text]] : []);
  const store: ChoiceStore = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) };
  return { kept, store };
};

/** Every text a node shows, in order, nested texts joined as they read. */
const textOf = (node: ReactTestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');

interface Opened {
  view: ReturnType<typeof render>;
  enter: jest.Mock<Promise<DemoEnterOutcome>, [DemoEntryRequest]>;
  askVisitor: jest.Mock<Promise<DemoVisitorCheck>, []>;
  startFresh: jest.Mock<Promise<void>, []>;
  kept: Map<string, string>;
}

/** The wizard, once the server has said whether it knows this phone. */
async function open(options: {
  entry?: DemoEntryInfo;
  check?: DemoVisitorCheck;
  outcome?: DemoEnterOutcome;
  remembered?: string;
  props?: Partial<DemoWizardProps>;
} = {}): Promise<Opened> {
  const { kept, store } = memoryStore(options.remembered);
  const enter = jest.fn<Promise<DemoEnterOutcome>, [DemoEntryRequest]>(async () => options.outcome ?? { ok: true });
  const askVisitor = jest.fn<Promise<DemoVisitorCheck>, []>(async () => options.check ?? { known: false, reached: true });
  const startFresh = jest.fn<Promise<void>, []>(async () => {});
  const view = render(
    <DemoWizard
      demo={{ roles: ['admin', 'doctor'], notice: NOTICE, entry: options.entry ?? TODAY }}
      blocked={false}
      enter={enter}
      askVisitor={askVisitor}
      startFresh={startFresh}
      store={store}
      {...options.props}
    />,
  );
  await act(async () => {});
  return { view, enter, askVisitor, startFresh, kept };
}

const press = async (view: Opened['view'], testID: string) => {
  await act(async () => {
    fireEvent.press(view.getByTestId(testID));
  });
};
const isOff = (view: Opened['view'], testID: string) => view.getByTestId(testID).props.accessibilityState?.disabled === true;
const isChecked = (view: Opened['view'], testID: string) => view.getByTestId(testID).props.accessibilityState?.checked === true;
/** Every radio button on the screen (sheets included while open), with whether it is ticked. */
const radios = (view: Opened['view']) =>
  view.root
    .findAll((node) => typeof node.type === 'string' && node.props.accessibilityRole === 'radio')
    .map((node) => ({ name: node.props.accessibilityLabel as string, checked: node.props.accessibilityState?.checked === true }));
const screenOf = (view: Opened['view']) =>
  view.root.find((node) => typeof node.type === 'string' && /^demo-wizard-/.test(node.props.testID ?? '')).props.testID as string;

/** Through the two questions to the second, with the first answered. */
async function toSecondQuestion(o: Opened, rights: 'with' | 'without' = 'with') {
  await press(o.view, 'demo-start');
  await press(o.view, `demo-rights-${rights}`);
  await press(o.view, 'demo-next');
}

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe('the first visit', () => {
  it('shows the title, the notice, what is about to happen, Start and the fast path', async () => {
    const o = await open();
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    expect(o.view.getByText(T.startTitle).props.accessibilityRole).toBe('header');
    o.view.getByText(NOTICE);
    o.view.getByText(
      'No account needed. You get a demo account of your own. Two short questions decide what you see. Every kind you try shows the same made-up patients, as you left them.',
    );
    expect(textOf(o.view.getByTestId('demo-start'))).toBe('Start');
    expect(textOf(o.view.getByTestId('demo-fast'))).toBe('I know what I want');
    expect(o.view.queryByTestId('demo-same')).toBeNull();
    expect(o.askVisitor).toHaveBeenCalledTimes(1);
    expect(o.enter).not.toHaveBeenCalled();
  });

  it('while the server is asked about this phone there is nothing to choose', async () => {
    const { store } = memoryStore();
    let answer: (check: DemoVisitorCheck) => void = () => {};
    const askVisitor = jest.fn(() => new Promise<DemoVisitorCheck>((resolve) => (answer = resolve)));
    const view = render(
      <DemoWizard demo={{ roles: ['admin'], notice: NOTICE, entry: TODAY }} blocked={false} enter={jest.fn()} askVisitor={askVisitor} startFresh={jest.fn()} store={store} />,
    );
    expect(screenOf(view)).toBe('demo-wizard-checking');
    expect(view.queryByTestId('demo-start')).toBeNull();
    expect(radios(view)).toEqual([]);
    await act(async () => answer({ known: false, reached: true }));
    expect(screenOf(view)).toBe('demo-wizard-start');
  });

  it('with no connection the questions are shown all the same (asking them needs no server)', async () => {
    const o = await open({ check: { known: false, reached: false }, outcome: { ok: false, sentence: 'No connection to the server. Check your connection and try again.' } });
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-enter');
    expect(textOf(o.view.getByTestId('demo-problem'))).toBe('No connection to the server. Check your connection and try again.');
    // The answers are still there to try again with.
    expect(isChecked(o.view, 'demo-kind-Triage')).toBe(true);
    expect(isOff(o.view, 'demo-enter')).toBe(false);
  });
});

describe('question 1: admin rights', () => {
  it('reads the count, the question and each choice with its explanation; nothing is chosen', async () => {
    const o = await open();
    await press(o.view, 'demo-start');
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
    o.view.getByText('Question 1 of 2');
    expect(o.view.getByText('Do you want admin rights?').props.accessibilityRole).toBe('header');
    const group = o.view.root.find((node) => typeof node.type === 'string' && node.props.accessibilityRole === 'radiogroup');
    expect(group.props.accessibilityLabel).toBe('Do you want admin rights?');
    expect(radios(o.view)).toEqual([
      { name: 'With admin rights. You also get the admin dashboard and can open every chart.', checked: false },
      { name: 'Without admin rights. You see what a staff member sees.', checked: false },
    ]);
    o.view.getByText('You can switch this later in Profile.');
  });

  it('Next works only once it is answered', async () => {
    const o = await open();
    await press(o.view, 'demo-start');
    expect(isOff(o.view, 'demo-next')).toBe(true);
    await press(o.view, 'demo-next');
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
    await press(o.view, 'demo-rights-without');
    expect(radios(o.view).map((r) => r.checked)).toEqual([false, true]);
    expect(isOff(o.view, 'demo-next')).toBe(false);
    await press(o.view, 'demo-next');
    expect(screenOf(o.view)).toBe('demo-wizard-kind');
  });

  it('the (i) opens what an admin can do, named for a screen reader, and closes again', async () => {
    const o = await open();
    await press(o.view, 'demo-start');
    expect(o.view.getByTestId('demo-info').props.accessibilityLabel).toBe("What an admin can do that others can't");
    expect(o.view.queryByTestId('demo-info-sheet')).toBeNull();
    await press(o.view, 'demo-info');
    const sheet = o.view.getByTestId('demo-info-sheet');
    for (const point of T.infoPoints) expect(textOf(sheet)).toContain(point);
    expect(textOf(sheet)).toContain(T.infoDemo);
    expect(o.view.getByTestId('demo-sheet-close').props.accessibilityLabel).toBe('Close');
    await press(o.view, 'demo-sheet-close');
    expect(o.view.queryByTestId('demo-info-sheet')).toBeNull();
    // Reading it answered nothing.
    expect(radios(o.view).every((r) => !r.checked)).toBe(true);
  });
});

describe('question 2: triage or clinician', () => {
  it('draws the account types the server lists, each with its line, none chosen, Enter off', async () => {
    const o = await open();
    await toSecondQuestion(o);
    o.view.getByText('Question 2 of 2');
    expect(o.view.getByText('Triage or clinician?').props.accessibilityRole).toBe('header');
    expect(radios(o.view)).toEqual([
      { name: 'Triage. Registers new patients and sorts them: status, priority and specialty.', checked: false },
      { name: 'Clinician. Treats patients: notes, prescriptions and the anesthesia record.', checked: false },
    ]);
    expect(o.view.queryByTestId('demo-field-row')).toBeNull();
    expect(o.view.queryByTestId('demo-come-in-as')).toBeNull();
    expect(isOff(o.view, 'demo-enter')).toBe(true);
    await press(o.view, 'demo-enter');
    expect(o.enter).not.toHaveBeenCalled();
  });

  it('Triage needs no field: it says what you come in as and sends the role and the rights', async () => {
    const o = await open();
    await toSecondQuestion(o, 'with');
    await press(o.view, 'demo-kind-Triage');
    expect(o.view.queryByTestId('demo-field-row')).toBeNull();
    expect(textOf(o.view.getByTestId('demo-come-in-as'))).toBe('You come in as: Triage · with admin rights.');
    await press(o.view, 'demo-enter');
    expect(o.enter).toHaveBeenCalledTimes(1);
    expect(o.enter).toHaveBeenCalledWith({ role: 'triage', adminRights: true });
  });

  it('a clinician with one field: the row reads "choose", the sheet names the field and lists its names unticked', async () => {
    const o = await open();
    await toSecondQuestion(o, 'without');
    await press(o.view, 'demo-kind-Clinician');
    const row = o.view.getByTestId('demo-field-row');
    expect(row.props.accessibilityLabel).toBe('Field and specialty: choose');
    expect(isOff(o.view, 'demo-enter')).toBe(true);
    expect(o.view.queryByTestId('demo-names-sheet')).toBeNull();

    await press(o.view, 'demo-field-row');
    expect(textOf(o.view.getByTestId('demo-sheet-field'))).toBe('Field · Orthopedics');
    expect(radios(o.view).filter((r) => NAMES.includes(r.name))).toEqual(NAMES.map((name) => ({ name, checked: false })));
    // One field: no step back to a list of fields.
    expect(o.view.queryByTestId('demo-sheet-back')).toBeNull();

    await press(o.view, 'demo-name-Spine');
    expect(o.view.queryByTestId('demo-names-sheet')).toBeNull();
    expect(o.view.getByTestId('demo-field-row').props.accessibilityLabel).toBe('Field and specialty: Orthopedics · Spine');
    expect(textOf(o.view.getByTestId('demo-come-in-as'))).toBe('You come in as: Clinician · Orthopedics · Spine · without admin rights.');
    await press(o.view, 'demo-enter');
    expect(o.enter).toHaveBeenCalledWith({ role: 'doctor', adminRights: false, specialty: 'Spine' });
    expect(Object.keys(o.enter.mock.calls[0][0]).sort()).toEqual(['adminRights', 'role', 'specialty']);
  });

  it("today's server shows no Anesthesia and no Mental health anywhere", async () => {
    const o = await open();
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Clinician');
    await press(o.view, 'demo-field-row');
    const all = textOf(o.view.root);
    expect(all).not.toMatch(/Anesthesia|Mental health|Beta/);
    expect(o.view.queryByTestId('demo-beta-note')).toBeNull();
  });

  it('a server that lists the beta fields: fields first, "Beta" as a word, then the names of a field that has them', async () => {
    const o = await open({ entry: WITH_BETA });
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Clinician');
    expect(textOf(o.view.getByTestId('demo-beta-note'))).toBe('Beta: no practitioner of this field has reviewed it yet.');
    await press(o.view, 'demo-field-row');
    o.view.getByTestId('demo-fields-sheet');
    expect(radios(o.view).filter((r) => !r.name.includes('.'))).toEqual([
      { name: 'Orthopedics', checked: false },
      { name: 'Anesthesia, Beta', checked: false },
      { name: 'Mental health, Beta', checked: false },
    ]);

    // A field with names: the names next, with a way back to the fields.
    await press(o.view, 'demo-field-doctor');
    o.view.getByTestId('demo-names-sheet');
    expect(isOff(o.view, 'demo-enter')).toBe(true);
    await press(o.view, 'demo-sheet-back');
    o.view.getByTestId('demo-fields-sheet');
    expect(isChecked(o.view, 'demo-field-doctor')).toBe(true);

    // A field without names is the whole answer.
    await press(o.view, 'demo-field-anesthesia');
    expect(o.view.queryByTestId('demo-fields-sheet')).toBeNull();
    expect(o.view.getByTestId('demo-field-row').props.accessibilityLabel).toBe('Field and specialty: Anesthesia (Beta)');
    expect(textOf(o.view.getByTestId('demo-come-in-as'))).toBe('You come in as: Clinician · Anesthesia · with admin rights.');
    await press(o.view, 'demo-enter');
    expect(o.enter).toHaveBeenCalledWith({ role: 'anesthesia', adminRights: true });
  });

  it('changing the account type forgets the field and the specialty', async () => {
    const o = await open();
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Clinician');
    await press(o.view, 'demo-field-row');
    await press(o.view, 'demo-name-Spine');
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-kind-Clinician');
    expect(o.view.getByTestId('demo-field-row').props.accessibilityLabel).toBe('Field and specialty: choose');
    expect(isOff(o.view, 'demo-enter')).toBe(true);
  });
});

describe('the fast path', () => {
  it('is one screen with the same choices, nothing chosen, Enter off until all is answered', async () => {
    const o = await open();
    await press(o.view, 'demo-fast');
    expect(screenOf(o.view)).toBe('demo-wizard-fast');
    expect(o.view.getAllByText('Enter the demo')[0].props.accessibilityRole).toBe('header');
    expect(radios(o.view)).toEqual([
      { name: 'With', checked: false },
      { name: 'Without', checked: false },
      { name: 'Triage', checked: false },
      { name: 'Clinician', checked: false },
    ]);
    const groups = o.view.root.findAll((node) => typeof node.type === 'string' && node.props.accessibilityRole === 'radiogroup');
    expect(groups.map((g) => g.props.accessibilityLabel)).toEqual(['Admin rights', 'I am:']);
    expect(isOff(o.view, 'demo-enter')).toBe(true);

    await press(o.view, 'demo-fast-kind-Clinician');
    expect(isOff(o.view, 'demo-enter')).toBe(true);
    await press(o.view, 'demo-field-row');
    await press(o.view, 'demo-name-Foot & Ankle');
    expect(isOff(o.view, 'demo-enter')).toBe(true);
    await press(o.view, 'demo-fast-without');
    expect(isOff(o.view, 'demo-enter')).toBe(false);
    await press(o.view, 'demo-enter');
    expect(o.enter).toHaveBeenCalledWith({ role: 'doctor', adminRights: false, specialty: 'Foot & Ankle' });
  });

  it('"Ask me step by step" goes to the first question and keeps what was answered', async () => {
    const o = await open();
    await press(o.view, 'demo-fast');
    await press(o.view, 'demo-fast-with');
    await press(o.view, 'demo-step-by-step');
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
    expect(isChecked(o.view, 'demo-rights-with')).toBe(true);
  });
});

describe('Back', () => {
  it('the button goes one step back, down to the first screen', async () => {
    const o = await open();
    await toSecondQuestion(o);
    await press(o.view, 'demo-back');
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
    // The answer given is still there.
    expect(isChecked(o.view, 'demo-rights-with')).toBe(true);
    await press(o.view, 'demo-back');
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    expect(o.view.queryByTestId('demo-back')).toBeNull();
  });

  it("Android's Back does the same, and at the first screen it is not the wizard's", async () => {
    const handlers: Array<() => boolean | null | undefined> = [];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      handlers.push(handler);
      return { remove: () => void handlers.splice(handlers.indexOf(handler), 1) };
    });
    const o = await open();
    const back = () => {
      let handled: boolean | null | undefined;
      act(() => {
        handled = handlers[handlers.length - 1]();
      });
      return handled;
    };
    expect(back()).toBe(false);
    await toSecondQuestion(o);
    expect(back()).toBe(true);
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
    expect(back()).toBe(true);
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    expect(back()).toBe(false);
    o.view.unmount();
    expect(handlers).toEqual([]);
  });
});

describe('large text', () => {
  const atScale = (fontScale: number) =>
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 375, height: 667, scale: 2, fontScale });

  it('at the usual sizes Back and the main button stand side by side', async () => {
    atScale(1.35);
    const o = await open();
    await press(o.view, 'demo-start');
    const row = o.view.getByTestId('demo-buttons');
    expect(row.props.style).toMatchObject({ flexDirection: 'row' });
    expect(row.findAll((n) => typeof n.type === 'string' && /^demo-(back|next)$/.test(n.props.testID ?? '')).map((n) => n.props.testID)).toEqual(['demo-back', 'demo-next']);
  });

  it('at the large accessibility sizes they stand one above the other, the main button first', async () => {
    atScale(BIG_TEXT_SCALE);
    const o = await open();
    await press(o.view, 'demo-start');
    const column = o.view.getByTestId('demo-buttons');
    expect(column.props.style.flexDirection).toBeUndefined();
    expect(column.findAll((n) => typeof n.type === 'string' && /^demo-(back|next)$/.test(n.props.testID ?? '')).map((n) => n.props.testID)).toEqual(['demo-next', 'demo-back']);
    // Both still work.
    await press(o.view, 'demo-rights-with');
    await press(o.view, 'demo-next');
    expect(screenOf(o.view)).toBe('demo-wizard-kind');
    await press(o.view, 'demo-back');
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
  });
});

describe('telling the sign-in screen which screen is shown', () => {
  it('says each move once, and not the first screen', async () => {
    const onScreen = jest.fn();
    const o = await open({ props: { onScreen } });
    expect(onScreen).not.toHaveBeenCalled();
    await press(o.view, 'demo-start');
    await press(o.view, 'demo-rights-with');
    await press(o.view, 'demo-next');
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-back');
    await press(o.view, 'demo-back');
    expect(onScreen.mock.calls.map(([screen]) => screen)).toEqual(['rights', 'kind', 'rights', 'start']);
  });
});

describe('entering', () => {
  it('a second tap while the first runs sends nothing, and the button says what is happening', async () => {
    let finish: (outcome: DemoEnterOutcome) => void = () => {};
    const o = await open();
    o.enter.mockImplementation(() => new Promise<DemoEnterOutcome>((resolve) => (finish = resolve)));
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Triage');
    await act(async () => {
      fireEvent.press(o.view.getByTestId('demo-enter'));
      fireEvent.press(o.view.getByTestId('demo-enter'));
    });
    await press(o.view, 'demo-enter');
    expect(o.enter).toHaveBeenCalledTimes(1);
    expect(textOf(o.view.getByTestId('demo-enter'))).toBe('Opening the demo');
    // Nothing else can be pressed meanwhile, Back included.
    expect(isOff(o.view, 'demo-back')).toBe(true);
    expect(isOff(o.view, 'demo-kind-Clinician')).toBe(true);
    await act(async () => finish({ ok: false, sentence: SERVER_PROBLEM_SENTENCES[2] }));
    expect(textOf(o.view.getByTestId('demo-enter'))).toBe('Enter the demo');
    await press(o.view, 'demo-enter');
    expect(o.enter).toHaveBeenCalledTimes(2);
  });

  it.each([...SERVER_PROBLEM_SENTENCES])('shows the server\'s sentence under the button: "%s"', async (sentence) => {
    const o = await open({ outcome: { ok: false, sentence } });
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-enter');
    const line = o.view.getByTestId('demo-problem');
    expect(textOf(line)).toBe(sentence);
    expect(line.props.accessibilityRole).toBe('alert');
    expect(o.view.queryAllByTestId('demo-problem')).toHaveLength(1);
    // The choices stay, to try again.
    expect(isChecked(o.view, 'demo-kind-Triage')).toBe(true);
  });

  it('a problem line goes when an answer changes', async () => {
    const o = await open({ outcome: { ok: false, sentence: SERVER_PROBLEM_SENTENCES[0] } });
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-enter');
    o.view.getByTestId('demo-problem');
    await press(o.view, 'demo-kind-Clinician');
    expect(o.view.queryByTestId('demo-problem')).toBeNull();
  });

  it('a failure another screen speaks for shows no line here', async () => {
    const o = await open({ outcome: { ok: false, sentence: null } });
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-enter');
    expect(o.view.queryByTestId('demo-problem')).toBeNull();
    expect(isOff(o.view, 'demo-enter')).toBe(false);
  });

  it('after coming in, the three plain choices are kept for "same as last time", and nothing else', async () => {
    const o = await open();
    await toSecondQuestion(o, 'without');
    await press(o.view, 'demo-kind-Clinician');
    await press(o.view, 'demo-field-row');
    await press(o.view, 'demo-name-Spine');
    expect(o.kept.size).toBe(0);
    await press(o.view, 'demo-enter');
    expect([...o.kept.keys()]).toEqual([REMEMBERED_CHOICE_KEY]);
    expect(JSON.parse(o.kept.get(REMEMBERED_CHOICE_KEY) as string)).toEqual({ adminRights: false, role: 'doctor', specialty: 'Spine' });
  });

  it('an entry that did not work keeps nothing', async () => {
    const o = await open({ outcome: { ok: false, sentence: SERVER_PROBLEM_SENTENCES[4] } });
    await toSecondQuestion(o);
    await press(o.view, 'demo-kind-Triage');
    await press(o.view, 'demo-enter');
    expect(o.kept.size).toBe(0);
  });
});

describe('same as last time', () => {
  const LAST = JSON.stringify({ adminRights: true, role: 'doctor', specialty: 'Spine' });

  it('is offered on the first screen and on the fast path, and enters with exactly those choices', async () => {
    const o = await open({ remembered: LAST });
    expect(textOf(o.view.getByTestId('demo-same'))).toBe('Same as last time: Clinician · Orthopedics · Spine · with admin rights');
    // Offered, not chosen: the questions still start empty.
    await press(o.view, 'demo-fast');
    o.view.getByTestId('demo-same');
    expect(radios(o.view).every((r) => !r.checked)).toBe(true);
    await press(o.view, 'demo-same');
    expect(o.enter).toHaveBeenCalledTimes(1);
    expect(o.enter).toHaveBeenCalledWith({ role: 'doctor', adminRights: true, specialty: 'Spine' });
  });

  it('is not offered when the server no longer offers those choices, or knows this phone', async () => {
    const gone = await open({ remembered: JSON.stringify({ adminRights: true, role: 'anesthesia', specialty: null }) });
    expect(gone.view.queryByTestId('demo-same')).toBeNull();
    const renamed = await open({ remembered: JSON.stringify({ adminRights: true, role: 'doctor', specialty: 'Pediatrics' }) });
    expect(renamed.view.queryByTestId('demo-same')).toBeNull();
    const known = await open({ remembered: LAST, check: { known: true, visitor: KNOWN } });
    expect(known.view.queryByTestId('demo-same')).toBeNull();
  });
});

describe('a phone the server knows', () => {
  const NOW = new Date('2026-12-22T12:00:00Z');
  const welcome = (extra: Partial<DemoWizardProps> = {}) =>
    open({ props: { initial: { known: KNOWN, now: NOW }, ...extra } });

  it('asks the server and shows "Welcome back" with the account in words', async () => {
    const o = await open({ check: { known: true, visitor: KNOWN } });
    expect(screenOf(o.view)).toBe('demo-wizard-welcome');
    expect(o.view.getByText('Welcome back').props.accessibilityRole).toBe('header');
    expect(textOf(o.view.getByTestId('demo-welcome'))).toMatch(
      /^This phone already has a demo account: Clinician · Orthopedics · Spine · with admin rights, last used .+\.$/,
    );
    expect(textOf(o.view.getByTestId('demo-resume'))).toBe('Pick up where I left off');
    expect(textOf(o.view.getByTestId('demo-fresh'))).toBe('Start fresh');
    o.view.getByText('Starting fresh lets that account and its made-up patients go and asks the questions again.');
  });

  it('says when it was last used', async () => {
    const o = await welcome();
    expect(textOf(o.view.getByTestId('demo-welcome'))).toBe(
      'This phone already has a demo account: Clinician · Orthopedics · Spine · with admin rights, last used 3 hours ago.',
    );
  });

  it('"Pick up where I left off" sends resume and nothing else', async () => {
    const o = await welcome();
    await press(o.view, 'demo-resume');
    expect(o.enter).toHaveBeenCalledTimes(1);
    expect(o.enter).toHaveBeenCalledWith({ resume: true });
    // Picking up is not a choice to remember.
    expect(o.kept.size).toBe(0);
  });

  it('an account that is gone falls back to the first screen with the one sentence', async () => {
    const o = await welcome();
    o.enter.mockResolvedValue({ ok: false, gone: true, sentence: 'That demo account is gone. Choose again.' });
    await press(o.view, 'demo-resume');
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    expect(textOf(o.view.getByTestId('demo-note'))).toBe('That demo account is gone. Choose again.');
    expect(o.view.queryByTestId('demo-problem')).toBeNull();
    expect(isOff(o.view, 'demo-start')).toBe(false);
    // Back from the questions now ends at the first screen, not at "Welcome back".
    await press(o.view, 'demo-start');
    await press(o.view, 'demo-back');
    expect(screenOf(o.view)).toBe('demo-wizard-start');
  });

  it('any other failure stays on "Welcome back" with its sentence', async () => {
    const o = await welcome();
    o.enter.mockResolvedValue({ ok: false, sentence: SERVER_PROBLEM_SENTENCES[2] });
    await press(o.view, 'demo-resume');
    expect(screenOf(o.view)).toBe('demo-wizard-welcome');
    expect(textOf(o.view.getByTestId('demo-problem'))).toBe(SERVER_PROBLEM_SENTENCES[2]);
  });

  it('"Start fresh" lets the account go once, then asks the questions from nothing', async () => {
    const o = await welcome();
    await act(async () => {
      fireEvent.press(o.view.getByTestId('demo-fresh'));
      fireEvent.press(o.view.getByTestId('demo-fresh'));
    });
    expect(o.startFresh).toHaveBeenCalledTimes(1);
    expect(o.enter).not.toHaveBeenCalled();
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
    expect(radios(o.view).every((r) => !r.checked)).toBe(true);
    await press(o.view, 'demo-back');
    expect(screenOf(o.view)).toBe('demo-wizard-start');
  });

  it('"Start fresh" goes on to the questions even when letting go could not reach the server', async () => {
    const o = await welcome();
    o.startFresh.mockRejectedValue(new Error('offline'));
    await press(o.view, 'demo-fresh');
    expect(screenOf(o.view)).toBe('demo-wizard-rights');
  });
});

describe('a server this app is ahead of ("This server has not been updated yet.")', () => {
  it('draws every way in disabled, asks the server nothing and enters nothing', async () => {
    const o = await open({ props: { blocked: true }, remembered: JSON.stringify({ adminRights: true, role: 'triage', specialty: null }) });
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    expect(o.askVisitor).not.toHaveBeenCalled();
    expect(isOff(o.view, 'demo-start')).toBe(true);
    expect(isOff(o.view, 'demo-fast')).toBe(true);
    await press(o.view, 'demo-start');
    await press(o.view, 'demo-fast');
    expect(screenOf(o.view)).toBe('demo-wizard-start');
    expect(o.enter).not.toHaveBeenCalled();
  });

  it.each(['welcome', 'rights', 'kind', 'fast'] as const)('on the screen "%s" every button, choice and link is disabled', async (screen) => {
    const o = await open({
      props: {
        blocked: true,
        initial: { screen, known: screen === 'welcome' ? KNOWN : null, answers: { adminRights: true, label: 'Triage', role: 'triage', specialty: null } },
      },
    });
    const pressable = o.view.root.findAll(
      (node) =>
        typeof node.type === 'string' &&
        ['button', 'radio', 'link'].includes(node.props.accessibilityRole) &&
        node.props.testID !== 'demo-info',
    );
    expect(pressable.length).toBeGreaterThan(1);
    expect(pressable.filter((node) => node.props.accessibilityState?.disabled !== true).map((node) => node.props.testID)).toEqual([]);
    for (const node of pressable) {
      await act(async () => {
        fireEvent.press(node);
      });
    }
    expect(o.enter).not.toHaveBeenCalled();
    expect(o.startFresh).not.toHaveBeenCalled();
  });

  it('a disabled label is drawn in the muted colour of a disabled button, not white', async () => {
    const { darkColors } = require('../../../utils/colors');
    const { buttonContentColor } = require('../../ui/Button');
    const o = await open({ props: { blocked: true } });
    const label = o.view.getByText('Start');
    const color = ([] as Array<{ color?: string }>).concat(label.props.style).reduce<string | undefined>((found, s) => s?.color ?? found, undefined);
    // The wizard sits on the sign-in screen's fixed dark ground, so it reads the dark roles.
    expect(color).toBe(buttonContentColor('primary', darkColors, true));
    expect(color?.toLowerCase()).not.toBe('#ffffff');
  });
});
