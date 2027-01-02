// The forms of the anesthesia record at very large text. At the largest accessibility size on a
// small phone the fixed parts around a form's scrolling body (the Beta line, the form's title,
// the footer with its number pad and buttons) grew until the body had no room: the fields of
// the round, dose and fluid forms could not be brought into sight, and "Next field" and "Save
// round", side by side, broke inside the word.
//
// Held here, as far as a test without a screen can:
// - The Beta line, a form's title, the labels of the footer's own buttons and "Hide keyboard"
//   stop growing at the largest standard size. The Beta line keeps its words.
// - Nothing that scrolls in a form's body is limited: labels, fields, chips, what was typed.
// - A footer that holds a number pad never scrolls, at any text size (a pad half out of sight
//   puts the next tap on the wrong key).
// - A footer without a pad gives way to the body at very large text and scrolls by itself; the
//   body keeps a share of the form. At a standard size the footer is the plain view it was.
// How it looks was seen on a simulator. Made-up people and numbers only.
import React from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View, type KeyboardEvent } from 'react-native';
import { act, render } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { builtInDestinations, templateByKey } from '@firstline/shared/anesthesia';
import { at, anesCase, infusionStep, monitors, record } from '@firstline/shared/anesthesia/testing';
import { BETA_LINE } from '../../../../utils/anesthesia/feature';
import { CHROME_MAX_FONT_SCALE } from '../../../../utils/textScale';

let mockFontScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: mockFontScale }),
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

import { HandoverPanel } from '../ChartingParts';
import { DosePanel } from '../DosePanel';
import { HandoffPanel } from '../HandoffPanel';
import { InfusionPanel } from '../InfusionPanel';
import { FluidPanel, NotePanel } from '../FluidNotePanels';
import { BODY_MIN_SHARE, HIDE_KEYBOARD_LABEL } from '../KeyboardForm';
import { BetaLine, BigButton, Notes, Panel } from '../parts';
import { RoundPanel } from '../RoundPanel';
import { StartCaseView } from '../StartCaseView';

// A busy machine draws these forms slowly: more room than jest's five seconds per test.
jest.setTimeout(30_000);

/** iOS's text scale at its largest accessibility size, at its first one, and its largest standard one. */
const LARGEST = 3.12;
const FIRST_ACCESSIBILITY = 1.79;
const LARGEST_STANDARD = 1.35;

const now = at('14:20');
const spinal = templateByKey('spinal')!;
const facts = { initials: 'M.Q.', weight: { kg: 62, measuredAt: null }, allergies: 'No known allergies' };
const saved = () => jest.fn(async () => {});
const running = { now: ['Technique: Spinal', 'No round yet'], reminders: [], totals: [] };

/** The forms (the first round's six and round 2's three): its name, the form, the labels of its footer's buttons, whether its footer holds a pad. */
const FORMS: { name: string; form: () => React.ReactElement; footerButtons: string[]; pad: boolean }[] = [
  {
    name: 'round',
    form: () => (
      <RoundPanel anesCase={anesCase({ monitors: monitors('pulse_oximeter', 'bp_cuff') })} record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />
    ),
    footerButtons: ['Next field', 'Save round'],
    pad: true,
  },
  {
    name: 'dose',
    form: () => <DosePanel template={spinal} record={record()} facts={facts} nowMs={now} onClose={jest.fn()} onSave={saved()} />,
    footerButtons: ['Save dose'],
    pad: true,
  },
  {
    name: 'fluid / loss',
    form: () => <FluidPanel record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />,
    footerButtons: ['Save'],
    pad: true,
  },
  {
    name: 'note',
    form: () => <NotePanel nowMs={now} onClose={jest.fn()} onSave={saved()} />,
    footerButtons: ['Save note'],
    pad: false,
  },
  {
    name: 'start a case',
    form: () => <StartCaseView facts={facts} nowMs={now} directory={[]} onCancel={jest.fn()} onStart={saved()} />,
    footerButtons: ['Start the case'],
    pad: false,
  },
  {
    name: 'hand over',
    form: () => (
      <HandoverPanel running={running} directory={[]} currentName="Dr Amira Haddad" onClose={jest.fn()} onHandOver={saved()} />
    ),
    footerButtons: ['Hand over'],
    pad: false,
  },
  // Round 2. A made-up drug at a test rate.
  {
    name: 'start a drip',
    form: () => <InfusionPanel mode={{ kind: 'start' }} steps={[]} template={spinal} figureShown={false} nowMs={now} onClose={jest.fn()} onSave={saved()} />,
    footerButtons: ['Start drip'],
    pad: true,
  },
  {
    name: 'stop a drip',
    form: () => (
      <InfusionPanel
        mode={{ kind: 'stop', infusionId: 'd1' }}
        steps={[infusionStep('start', 'Test drug', '14:00', { id: 'd1', rate: 1, rateUnit: 'ml/h' })]}
        template={spinal}
        figureShown
        nowMs={now}
        onClose={jest.fn()}
        onSave={saved()}
      />
    ),
    footerButtons: ['Stop drip'],
    pad: true,
  },
  {
    name: 'after the case',
    form: () => (
      <HandoffPanel destinations={builtInDestinations()} destinationsAreDraft directory={[]} nowMs={now} onClose={jest.fn()} onSave={saved()} />
    ),
    footerButtons: ['Save'],
    pad: false,
  },
];

function above(node: ReactTestInstance): ReactTestInstance[] {
  const out: ReactTestInstance[] = [];
  for (let p = node.parent; p; p = p.parent) out.push(p);
  return out;
}
const scrollsAbove = (node: ReactTestInstance) => above(node).filter((p) => p.type === ScrollView);
/** The text of a button's label, found by the button's accessibility label. */
function labelText(view: ReturnType<typeof render>, label: string): ReactTestInstance {
  const texts = view.getByLabelText(label).findAllByType(Text);
  expect(texts.length).toBeGreaterThan(0);
  return texts[0];
}
const capOf = (text: ReactTestInstance) => text.props.maxFontSizeMultiplier as number | undefined;
/** Every text drawn inside the element with this testID. */
const textsIn = (view: ReturnType<typeof render>, testID: string) => view.getByTestId(testID).findAllByType(Text);
const flat = (node: ReactTestInstance) => (StyleSheet.flatten(node.props.style) ?? {}) as Record<string, unknown>;
/** The form's footer as the form drew it: a plain View, or a ScrollView of its own. */
const footerOf = (view: ReturnType<typeof render>) => view.UNSAFE_getAllByProps({ testID: 'anesthesia-form-footer' })[0];

beforeEach(() => {
  mockFontScale = LARGEST;
});

describe('the Beta line', () => {
  it('says its own words at every size and stops growing at the largest standard size', () => {
    for (const scale of [1, LARGEST]) {
      mockFontScale = scale;
      const view = render(<BetaLine />);
      const line = view.getByText('Built from research. Not yet reviewed by an anesthesiologist.');
      expect(BETA_LINE).toBe('Built from research. Not yet reviewed by an anesthesiologist.');
      expect(capOf(line)).toBe(CHROME_MAX_FONT_SCALE);
      expect(CHROME_MAX_FONT_SCALE).toBe(LARGEST_STANDARD);
      // Shown whole: no line limit, no fixed height, nothing clipped.
      expect(line.props.numberOfLines).toBeUndefined();
      expect(flat(view.getByTestId('anesthesia-beta-line')).height).toBeUndefined();
      view.unmount();
    }
  });
});

describe.each(FORMS)('the $name form at the largest text', ({ form, footerButtons, pad }) => {
  it('its title and the labels of its footer’s buttons stop growing at the largest standard size', () => {
    const view = render(form());
    expect(capOf(view.getByTestId('anesthesia-panel-title'))).toBe(CHROME_MAX_FONT_SCALE);
    for (const label of footerButtons) {
      const button = view.getByLabelText(label);
      expect(above(button).some((p) => p.props.testID === 'anesthesia-form-footer')).toBe(true);
      expect(capOf(labelText(view, label))).toBe(CHROME_MAX_FONT_SCALE);
    }
  });

  it('nothing that scrolls in its body is limited', () => {
    const view = render(form());
    const inBody = textsIn(view, 'anesthesia-form-body');
    expect(inBody.length).toBeGreaterThan(2);
    expect(inBody.filter((t) => capOf(t) !== undefined).map((t) => String(t.props.children))).toEqual([]);
    // Fields typed into with the keyboard keep the person's size too.
    for (const input of view.getByTestId('anesthesia-form-body').findAll((n) => (n.type as unknown) === 'TextInput')) {
      expect(input.props.maxFontSizeMultiplier).toBeUndefined();
    }
  });

  if (pad) {
    it('its footer holds the number pad and never scrolls: every key and each button is outside anything that scrolls', () => {
      for (const scale of [1, FIRST_ACCESSIBILITY, LARGEST]) {
        mockFontScale = scale;
        const view = render(form());
        for (const label of ['Key 1', 'Key 5', 'Key 0', 'Delete', ...footerButtons]) {
          expect(scrollsAbove(view.getByLabelText(label))).toHaveLength(0);
        }
        expect(footerOf(view).type).toBe(View);
        // The body is not held to a share either: the footer could not give way to it.
        expect(flat(view.getByTestId('anesthesia-form-body')).minHeight).toBeUndefined();
        view.unmount();
      }
    });
  } else {
    it('its footer gives way to the body and scrolls by itself; the body keeps its share', () => {
      const view = render(form());
      const footer = footerOf(view);
      expect(footer.type).toBe(ScrollView);
      expect(flat(footer)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
      expect(flat(footer).height).toBeUndefined();
      expect(flat(footer).maxHeight).toBeUndefined();
      // A tap on Save with the keyboard up saves; it does not only put the keyboard away.
      expect(footer.props.keyboardShouldPersistTaps).toBe('handled');
      expect(flat(view.getByTestId('anesthesia-form-body'))).toMatchObject({ flex: 1, minHeight: BODY_MIN_SHARE });
      // The button is in the footer's own scroll view, not in the body's.
      for (const label of footerButtons) {
        const scrolls = scrollsAbove(view.getByLabelText(label));
        expect(scrolls).toHaveLength(1);
        expect(scrolls[0].props.testID).toBe('anesthesia-form-footer');
      }
    });

    it('below the accessibility sizes its footer is the plain view it was, and the body is held to nothing', () => {
      for (const scale of [1, LARGEST_STANDARD]) {
        mockFontScale = scale;
        const view = render(form());
        expect(footerOf(view).type).toBe(View);
        expect(flat(view.getByTestId('anesthesia-form-body')).minHeight).toBeUndefined();
        for (const label of footerButtons) expect(scrollsAbove(view.getByLabelText(label))).toHaveLength(0);
        view.unmount();
      }
    });
  }
});

describe('a form’s footer, whatever the form', () => {
  it('a button outside a footer is not limited; in the footer it is; a limit of its own wins', () => {
    const view = render(
      <Panel
        title="A form"
        onClose={jest.fn()}
        footer={
          <>
            <Notes lines={['Why it did not save.']} tone="error" />
            <BigButton label="Save" onPress={jest.fn()} />
            <BigButton label="Own limit" onPress={jest.fn()} maxFontSizeMultiplier={1.1} />
          </>
        }
      >
        <BigButton label="In the body" onPress={jest.fn()} />
      </Panel>,
    );
    expect(capOf(labelText(view, 'In the body'))).toBeUndefined();
    expect(capOf(labelText(view, 'Save'))).toBe(CHROME_MAX_FONT_SCALE);
    expect(capOf(labelText(view, 'Own limit'))).toBe(1.1);
    // Why a form did not save keeps the person's text size, in the footer too.
    expect(capOf(view.getByText('Why it did not save.'))).toBeUndefined();
    const alone = render(<BigButton label="Alone" onPress={jest.fn()} />);
    expect(capOf(labelText(alone, 'Alone'))).toBeUndefined();
  });

  it('the line above the footer stays on the footer’s edge while the footer scrolls under it', () => {
    const view = render(
      <Panel title="A form" onClose={jest.fn()} footer={<BigButton label="Save" onPress={jest.fn()} />}>
        <BigButton label="In the body" onPress={jest.fn()} />
      </Panel>,
    );
    const footer = footerOf(view);
    expect(footer.type).toBe(ScrollView);
    expect(flat(footer).borderTopWidth).toBe(1);
    const inside = (StyleSheet.flatten(footer.props.contentContainerStyle) ?? {}) as Record<string, unknown>;
    expect(inside.borderTopWidth).toBeUndefined();
    expect(inside.paddingHorizontal).toBeGreaterThan(0);
  });

  describe('with the system keyboard up', () => {
    type Handler = (e: KeyboardEvent) => void;
    let handlers: Record<string, Handler[]>;
    let addListener: jest.SpyInstance;
    beforeEach(() => {
      handlers = {};
      addListener = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, handler: Handler) => {
        (handlers[name] ??= []).push(handler);
        return { remove: () => (handlers[name] = handlers[name].filter((h) => h !== handler)) };
      }) as unknown as typeof Keyboard.addListener);
    });
    afterEach(() => addListener.mockRestore());
    const up = () => {
      const shown = { endCoordinates: { screenX: 0, screenY: 400, width: 375, height: 267 }, duration: 0, easing: 'keyboard' } as unknown as KeyboardEvent;
      act(() => ['keyboardWillChangeFrame', 'keyboardDidShow'].forEach((name) => (handlers[name] ?? []).forEach((h) => h(shown))));
    };

    it('“Hide keyboard” stops growing where the footer’s buttons do, and is in the footer with Save', () => {
      const view = render(<NotePanel nowMs={now} onClose={jest.fn()} onSave={saved()} />);
      up();
      expect(capOf(labelText(view, HIDE_KEYBOARD_LABEL))).toBe(CHROME_MAX_FONT_SCALE);
      const footer = view.getByTestId('anesthesia-form-footer');
      expect(footer.findAllByProps({ testID: 'anesthesia-hide-keyboard' }).length).toBeGreaterThan(0);
      expect(footer.findAllByProps({ testID: 'anesthesia-save-note' }).length).toBeGreaterThan(0);
      // What is typed keeps the person's size.
      expect(view.getByLabelText('Note').props.maxFontSizeMultiplier).toBeUndefined();
    });

    it('a pad form while a text field has the keyboard: the pad is put away and the footer is still a plain view', () => {
      const view = render(<FluidPanel record={record()} nowMs={now} onClose={jest.fn()} onSave={saved()} />);
      up();
      expect(view.queryByTestId('anesthesia-form-pad')).toBeNull();
      // Still the fluid form's own footer, which was handed a pad: it stays a plain view.
      expect(footerOf(view).type).toBe(View);
    });
  });
});
