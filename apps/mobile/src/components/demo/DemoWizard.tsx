// apps/mobile/src/components/demo/DemoWizard.tsx
//
// The demo's entry on the sign-in screen's demo panel (docs/features/specialties-and-demo-entry,
// "The demo entry" and "Screens: phone"): the first visit (S0), two questions one at a time
// (S1 admin rights, S2 triage or clinician, with field and specialty in a sheet), the fast
// path with the same choices on one screen, and "Welcome back" for a phone the server knows
// (R). Drawn only for a server whose profile has `demo.entry`; every other demo keeps the two
// buttons (LoginScreen). A server that offers `demo.setups` asks "Surgical missions or
// telehealth?" first (org-modules D14), and the fast path gets one more line for it.
//
// Words, what may be offered and what is sent are in utils/demoWizard.ts, a checked copy of
// the web's file. Nothing here is selected for the visitor: Next and Enter work once the step
// is answered. Every choice is a radio button with its explanation in its name, so VoiceOver
// and TalkBack read the question, each choice and "Beta" as a word.
//
// It sits on the sign-in screen's fixed dark background, so its text is light in both themes;
// the two sheets follow the theme.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ChevronRight, Info, X } from 'lucide-react-native';
import type { DemoEntryInfo, DemoInfo } from '@firstline/shared/demo';
import { Button, buttonContentColor } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { darkColors, palette } from '../../utils/colors';
import { signInGround as ground } from '../../theme/signInGround';
import type { ButtonVariant } from '../../utils/buttonColors';
import {
  BIG_TEXT_SCALE,
  NO_ANSWERS,
  RESUME_BODY,
  WIZARD_TEXT as T,
  accountWords,
  agoWords,
  answersWords,
  canEnter,
  choiceBody,
  chosenKind,
  entryGroups,
  fieldChoices,
  fieldChoiceWords,
  groupNote,
  kindAnswered,
  kindName,
  kindSpecialties,
  pickGroup,
  pickKind,
  pickRights,
  pickSetup,
  pickSpecialty,
  rememberChoice,
  rememberedAnswers,
  rightsAnswered,
  setupAnswered,
  setupAsked,
  wizardQuestions,
  trailBack,
  trailForward,
  trailScreen,
  trailStart,
  type ChoiceStore,
  type DemoEntryRequest,
  type EntryGroup,
  type KnownDemoVisitor,
  type WizardAnswers,
  type WizardScreen,
  type WizardTrail,
} from '../../utils/demoWizard';
import type { DemoVisitorCheck } from '../../services/demoWizardCalls';
import { typeStyles, fontForWeight } from '../../theme/typography';

/** How an entry ended, as the sign-in screen tells the wizard. */
export type DemoEnterOutcome =
  /** Signed in: the sign-in screen is leaving. */
  | { ok: true }
  /** Not signed in. `sentence` is shown under the button; none when another screen says it. */
  | { ok: false; sentence: string | null; gone?: boolean };

/** Which button is at work, so it alone reads "Opening the demo". */
type Busy = 'enter' | 'resume' | 'same' | 'fresh' | null;

/** A screen to show from the first paint: for the tests, which render one screen at a time. */
export interface WizardInitial {
  screen?: WizardScreen;
  answers?: WizardAnswers;
  known?: KnownDemoVisitor | null;
  remembered?: WizardAnswers | null;
  problem?: string | null;
  note?: string | null;
  infoOpen?: boolean;
  now?: Date;
}

export interface DemoWizardProps {
  demo: DemoInfo & { entry: DemoEntryInfo };
  /**
   * No way in may work (the server has not been updated for this app, and the sign-in screen
   * says so above): every button and choice is drawn disabled, and nothing is asked.
   */
  blocked: boolean;
  /** Enter with these fields, and finish the sign-in. Never throws. */
  enter: (request: DemoEntryRequest) => Promise<DemoEnterOutcome>;
  /** Does the server know the visitor id this phone keeps? */
  askVisitor: () => Promise<DemoVisitorCheck>;
  /** "Start fresh": let the account go, as "Leave the demo" does. */
  startFresh: () => Promise<void>;
  /** Where "Same as last time" is kept. */
  store: ChoiceStore | null;
  /**
   * The wizard moved to another of its screens (not called for the first one). The sign-in
   * screen scrolls the new screen's start into view: on a small phone a question with its
   * choices is taller than what is left under the logo.
   */
  onScreen?: (screen: WizardScreen) => void;
  initial?: WizardInitial;
}

const WHITE = ground.text;
const SOFT = 'rgba(255,255,255,0.75)';
const FAINT = 'rgba(255,255,255,0.5)';

export const DemoWizard: React.FC<DemoWizardProps> = ({
  demo,
  blocked,
  enter,
  askVisitor,
  startFresh,
  store,
  onScreen,
  initial,
}) => {
  const entry = demo.entry;
  // "Surgical missions or telehealth?" first, when this server asks it (org-modules D14).
  const asked = setupAsked(demo);
  const questions = wizardQuestions(demo);
  const firstQuestion: WizardScreen = asked ? 'setup' : 'rights';
  const n = (question: number) => (asked ? question + 1 : question);
  const colors = useThemeColors();
  // At the large accessibility text sizes two buttons side by side break their labels inside
  // a word ("Enter the dem-o"): they stand one above the other then, each the full width.
  const bigText = useWindowDimensions().fontScale >= BIG_TEXT_SCALE;
  const [checking, setChecking] = useState(!initial && !blocked);
  const [trail, setTrail] = useState<WizardTrail>(() =>
    initial?.screen && initial.screen !== 'checking'
      ? trailForward(trailStart(!!initial.known), initial.screen)
      : trailStart(!!initial?.known),
  );
  const [answers, setAnswers] = useState<WizardAnswers>(initial?.answers ?? NO_ANSWERS);
  const [known, setKnown] = useState<KnownDemoVisitor | null>(initial?.known ?? null);
  const [remembered, setRemembered] = useState<WizardAnswers | null>(initial?.remembered ?? null);
  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<string | null>(initial?.problem ?? null);
  const [note, setNote] = useState<string | null>(initial?.note ?? null);
  const [infoOpen, setInfoOpen] = useState(initial?.infoOpen ?? false);
  /** The sheet for field and specialty: closed, the fields, or the names of the field picked. */
  const [fieldSheet, setFieldSheet] = useState<'fields' | 'names' | null>(null);

  // One entry at a time: a second tap finds the lock taken before the state has changed.
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  // Does the server know this phone?
  useEffect(() => {
    if (initial || blocked) return;
    let gone = false;
    askVisitor().then((check) => {
      if (gone) return;
      const visitor = check.known ? check.visitor : null;
      setKnown(visitor);
      setRemembered(visitor ? null : rememberedAnswers(store, entry));
      setTrail(trailStart(!!visitor));
      setChecking(false);
    });
    return () => {
      gone = true;
    };
    // Asked once, when the panel appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const screen: WizardScreen = checking ? 'checking' : trailScreen(trail);
  const working = busy !== null;
  const off = working || blocked;

  const shownScreen = useRef(screen);
  useEffect(() => {
    if (shownScreen.current === screen) return;
    const first = shownScreen.current === 'checking';
    shownScreen.current = screen;
    if (!first) onScreen?.(screen);
    // Told once per move; the caller's function may be a new one on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  const goTo = useCallback((next: WizardScreen) => {
    setProblem(null);
    setTrail((now) => trailForward(now, next));
  }, []);

  /** One step back. False when there is none: Back then belongs to the app, not the wizard. */
  const goBack = useCallback((): boolean => {
    if (lock.current) return true;
    const back = trailBack(trail);
    if (!back) return false;
    setProblem(null);
    setTrail(back);
    return true;
  }, [trail]);

  // Android's Back goes one step back inside the wizard. (A sheet is a Modal: Back closes it.)
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  }, [goBack]);

  const change = (next: WizardAnswers) => {
    setProblem(null);
    setAnswers(next);
  };

  /** Enter with the fields given. On success the sign-in screen leaves; the lock stays taken. */
  const run = async (request: DemoEntryRequest | null, which: Exclude<Busy, 'fresh' | null>, toRemember?: WizardAnswers) => {
    if (!request || lock.current || blocked) return;
    lock.current = true;
    setBusy(which);
    setProblem(null);
    setNote(null);
    let outcome: DemoEnterOutcome;
    try {
      outcome = await enter(request);
    } catch {
      outcome = { ok: false, sentence: T.problem };
    }
    if (outcome.ok) {
      if (toRemember) rememberChoice(store, entry, toRemember);
      return;
    }
    if (!mounted.current) return;
    if (which === 'resume' && outcome.gone) {
      // An account that is gone: the questions again, with the server's one sentence.
      setKnown(null);
      setRemembered(rememberedAnswers(store, entry));
      setTrail(trailStart(false));
      setNote(outcome.sentence);
    } else {
      setProblem(outcome.sentence);
    }
    lock.current = false;
    setBusy(null);
  };

  /** "Start fresh": the account and its patients are let go, then the questions. */
  const fresh = async () => {
    if (lock.current || blocked) return;
    lock.current = true;
    setBusy('fresh');
    setProblem(null);
    try {
      await startFresh();
    } catch {
      // Letting go never stops a visitor from starting over.
    }
    lock.current = false;
    if (!mounted.current) return;
    setBusy(null);
    setKnown(null);
    setAnswers(NO_ANSWERS);
    setRemembered(rememberedAnswers(store, entry));
    // The questions again; Back from the first of them is the first visit's screen.
    setTrail(trailForward(trailStart(false), firstQuestion));
  };

  // As offered after the setup answer: a telehealth clinician picks a Medicine specialty.
  const groups = entryGroups(entry, answers.setup);
  const group = groups.find((g) => g.label === answers.label) ?? null;
  const kind = chosenKind(entry, answers);
  const comeInAs = answersWords(entry, answers);
  const rememberedWords = !known && remembered ? answersWords(entry, remembered) : null;
  const needsField = fieldChoices(entry, answers.label, answers.setup) !== null;
  const fieldWords = fieldChoiceWords(entry, answers);

  // ─── Pieces ──────────────────────────────────────────────────────────────────────────────

  const title = (text: string, extra?: React.ReactNode) => (
    <View style={styles.titleRow}>
      <Text style={styles.title} accessibilityRole="header">
        {text}
      </Text>
      {extra}
    </View>
  );

  const infoButton = (
    <TouchableOpacity
      onPress={() => setInfoOpen(true)}
      accessibilityRole="button"
      accessibilityLabel={T.infoTitle}
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      style={styles.infoButton}
      testID="demo-info"
    >
      <Info size={20} color={SOFT} />
    </TouchableOpacity>
  );

  const problemLine = problem ? (
    <Text style={styles.problem} accessibilityRole="alert" accessibilityLiveRegion="polite" testID="demo-problem">
      {problem}
    </Text>
  ) : null;

  /** A button that fills the row. Its label wraps at large text sizes instead of being cut. */
  const wide = (
    text: string,
    onPress: () => void,
    options: { variant?: ButtonVariant; disabled?: boolean; busy?: boolean; busyText?: string; testID?: string } = {},
  ) => {
    const variant = options.variant ?? 'primary';
    const disabled = off || !!options.disabled;
    const label = options.busy ? (options.busyText ?? text) : text;
    // The wizard sits on the sign-in screen's fixed dark ground: dark roles in both modes.
    const color = buttonContentColor(variant, darkColors, disabled);
    return (
      <Button
        variant={variant}
        surface="dark"
        onPress={onPress}
        disabled={disabled}
        style={bigText ? styles.wideButtonBigText : styles.wideButton}
        testID={options.testID}
        accessibilityLabel={label}
      >
        <View style={styles.buttonContent}>
          {options.busy ? <ActivityIndicator color={color} style={styles.spinner} /> : null}
          <Text style={[styles.buttonText, { color }]}>{label}</Text>
        </View>
      </Button>
    );
  };

  const link = (text: string, onPress: () => void, testID?: string) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={off}
      accessibilityRole="link"
      accessibilityState={{ disabled: off }}
      style={styles.link}
      testID={testID}
    >
      <Text style={[styles.linkText, off && styles.linkTextOff]}>{text}</Text>
    </TouchableOpacity>
  );

  const backAnd = (second: React.ReactNode) => {
    const back = wide(T.back, () => void goBack(), { variant: 'outline', testID: 'demo-back' });
    return bigText ? (
      <View style={styles.buttonColumn} testID="demo-buttons">
        {second}
        {back}
      </View>
    ) : (
      <View style={styles.buttonRow} testID="demo-buttons">
        <View style={styles.buttonCell}>{back}</View>
        <View style={styles.buttonCell}>{second}</View>
      </View>
    );
  };

  const sameAsLastTime =
    rememberedWords && remembered
      ? wide(T.sameAsLastTime(rememberedWords), () => void run(choiceBody(entry, remembered), 'same', remembered), {
          variant: 'outline',
          busy: busy === 'same',
          busyText: T.entering,
          testID: 'demo-same',
        })
      : null;

  /** The row that opens the sheet for field and specialty: "choose" until it is answered. */
  const fieldRow = needsField ? (
    <Pressable
      onPress={() => setFieldSheet(group && group.kinds.length > 1 ? 'fields' : 'names')}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      accessibilityLabel={`${T.fastField} ${fieldWords ?? T.fastChoose}`}
      style={[styles.fieldRow, off && styles.dim]}
      testID="demo-field-row"
    >
      <View style={styles.fieldRowText}>
        <Text style={styles.fieldRowLabel}>{T.fastField}</Text>
        <Text style={[styles.fieldRowValue, !fieldWords && styles.fieldRowChoose]}>{fieldWords ?? T.fastChoose}</Text>
      </View>
      {bigText ? null : <ChevronRight size={18} color={SOFT} />}
    </Pressable>
  ) : null;

  const betaNote =
    needsField && group?.kinds.some((k) => k.beta) ? (
      <Text style={styles.small} testID="demo-beta-note">
        {T.betaNote}
      </Text>
    ) : null;

  // ─── The screens ─────────────────────────────────────────────────────────────────────────

  let body: React.ReactNode;
  if (screen === 'checking') {
    body = (
      <>
        {title(T.startTitle)}
        <Text style={styles.notice}>{demo.notice}</Text>
        <ActivityIndicator color={SOFT} style={styles.checking} accessibilityLabel={T.entering} />
      </>
    );
  } else if (screen === 'welcome' && known) {
    const ago = agoWords(known.lastUsed, initial?.now);
    body = (
      <>
        {title(T.welcomeTitle)}
        <Text style={styles.body} testID="demo-welcome">
          {T.welcomeBody} <Text style={styles.strong}>{accountWords(known)}</Text>
          {ago ? `, ${T.lastUsed(ago)}.` : '.'}
        </Text>
        {wide(T.resume, () => void run(RESUME_BODY, 'resume'), { busy: busy === 'resume', busyText: T.entering, testID: 'demo-resume' })}
        {wide(T.startFresh, () => void fresh(), { variant: 'outline', busy: busy === 'fresh', testID: 'demo-fresh' })}
        <Text style={styles.small}>{T.startFreshNote}</Text>
        {problemLine}
      </>
    );
  } else if (screen === 'setup') {
    body = (
      <>
        <Text style={styles.step}>{T.question(1, questions)}</Text>
        {title(T.setupTitle)}
        <View accessibilityRole="radiogroup" accessibilityLabel={T.setupTitle} style={styles.group}>
          <Choice
            checked={answers.setup === 'surgical'}
            disabled={off}
            onPick={() => change(pickSetup(answers, 'surgical', entry))}
            title={T.setupSurgical}
            note={T.setupSurgicalNote}
            testID="demo-setup-surgical"
          />
          <Choice
            checked={answers.setup === 'telehealth'}
            disabled={off}
            onPick={() => change(pickSetup(answers, 'telehealth', entry))}
            title={T.setupTelehealth}
            note={T.setupTelehealthNote}
            testID="demo-setup-telehealth"
          />
        </View>
        <Text style={styles.small}>{T.setupLater}</Text>
        {backAnd(wide(T.next, () => goTo('rights'), { disabled: !setupAnswered(asked, answers), testID: 'demo-next' }))}
      </>
    );
  } else if (screen === 'rights') {
    body = (
      <>
        <Text style={styles.step}>{T.question(n(1), questions)}</Text>
        {title(T.rightsTitle, infoButton)}
        <View accessibilityRole="radiogroup" accessibilityLabel={T.rightsTitle} style={styles.group}>
          <Choice
            checked={answers.adminRights === true}
            disabled={off}
            onPick={() => change(pickRights(answers, true))}
            title={T.rightsWith}
            note={T.rightsWithNote}
            testID="demo-rights-with"
          />
          <Choice
            checked={answers.adminRights === false}
            disabled={off}
            onPick={() => change(pickRights(answers, false))}
            title={T.rightsWithout}
            note={T.rightsWithoutNote}
            testID="demo-rights-without"
          />
        </View>
        <Text style={styles.small}>{T.rightsLater}</Text>
        {backAnd(wide(T.next, () => goTo('kind'), { disabled: !rightsAnswered(answers), testID: 'demo-next' }))}
      </>
    );
  } else if (screen === 'kind') {
    const ready = kindAnswered(entry, answers) && rightsAnswered(answers) && setupAnswered(asked, answers);
    body = (
      <>
        <Text style={styles.step}>{T.question(n(2), questions)}</Text>
        {title(T.kindTitle)}
        <View accessibilityRole="radiogroup" accessibilityLabel={T.kindTitle} style={styles.group}>
          {groups.map((g) => (
            <Choice
              key={g.label}
              checked={answers.label === g.label}
              disabled={off}
              onPick={() => change(pickGroup(entry, answers, g.label))}
              title={g.label}
              note={groupNote(g, answers.setup)}
              testID={`demo-kind-${g.label}`}
            />
          ))}
        </View>
        {fieldRow}
        {betaNote}
        {comeInAs ? (
          <Text style={styles.body} testID="demo-come-in-as">
            {T.comeInAs} <Text style={styles.strong}>{comeInAs}</Text>.
          </Text>
        ) : null}
        {backAnd(
          wide(T.enter, () => void run(choiceBody(entry, answers), 'enter', answers), {
            disabled: !ready,
            busy: busy === 'enter',
            busyText: T.entering,
            testID: 'demo-enter',
          }),
        )}
        {problemLine}
      </>
    );
  } else if (screen === 'fast') {
    body = (
      <>
        {title(T.fastTitle)}
        {sameAsLastTime}
        {asked ? (
          <View style={styles.fastLine}>
            <Text style={styles.fastLabel}>{T.fastSetup}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={T.setupTitle} style={styles.segments}>
              <Segment checked={answers.setup === 'surgical'} disabled={off} onPick={() => change(pickSetup(answers, 'surgical', entry))} text={T.setupSurgical} testID="demo-fast-setup-surgical" />
              <Segment checked={answers.setup === 'telehealth'} disabled={off} onPick={() => change(pickSetup(answers, 'telehealth', entry))} text={T.setupTelehealth} testID="demo-fast-setup-telehealth" />
            </View>
          </View>
        ) : null}
        <View style={styles.fastLine}>
          <View style={styles.fastLabelRow}>
            <Text style={styles.fastLabel}>{T.fastRights}</Text>
            {infoButton}
          </View>
          <View accessibilityRole="radiogroup" accessibilityLabel={T.fastRights} style={styles.segments}>
            <Segment checked={answers.adminRights === true} disabled={off} onPick={() => change(pickRights(answers, true))} text={T.fastWith} testID="demo-fast-with" />
            <Segment checked={answers.adminRights === false} disabled={off} onPick={() => change(pickRights(answers, false))} text={T.fastWithout} testID="demo-fast-without" />
          </View>
        </View>
        <View style={styles.fastLine}>
          <Text style={styles.fastLabel}>{T.fastIAm}</Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={T.fastIAm} style={styles.segments}>
            {groups.map((g) => (
              <Segment
                key={g.label}
                checked={answers.label === g.label}
                disabled={off}
                onPick={() => change(pickGroup(entry, answers, g.label))}
                text={g.label}
                testID={`demo-fast-kind-${g.label}`}
              />
            ))}
          </View>
        </View>
        {fieldRow}
        {betaNote}
        {wide(T.enter, () => void run(choiceBody(entry, answers), 'enter', answers), {
          disabled: !canEnter(entry, answers) || !setupAnswered(asked, answers),
          busy: busy === 'enter',
          busyText: T.entering,
          testID: 'demo-enter',
        })}
        {problemLine}
        {link(T.stepByStep, () => goTo(firstQuestion), 'demo-step-by-step')}
      </>
    );
  } else {
    // S0. Also what "Welcome back" falls back to when its account is gone.
    body = (
      <>
        {title(T.startTitle)}
        <Text style={styles.notice}>{demo.notice}</Text>
        {note ? (
          <Text style={styles.note} accessibilityLiveRegion="polite" testID="demo-note">
            {note}
          </Text>
        ) : null}
        <Text style={styles.body}>{T.startBody(questions)}</Text>
        {sameAsLastTime}
        {wide(T.start, () => goTo(firstQuestion), { testID: 'demo-start' })}
        {problemLine}
        {link(T.fast, () => goTo('fast'), 'demo-fast')}
      </>
    );
  }

  return (
    <View style={styles.wizard} testID={`demo-wizard-${screen}`}>
      {body}

      <DemoSheet visible={infoOpen} title={T.infoTitle} onClose={() => setInfoOpen(false)} testID="demo-info-sheet">
        {T.infoPoints.map((point) => (
          <View key={point} style={styles.bullet}>
            <Text style={[styles.bulletDot, { color: colors.textSecondary }]}>{'\u2022'}</Text>
            <Text style={[styles.sheetText, { color: colors.text }]}>{point}</Text>
          </View>
        ))}
        <Text style={[styles.sheetText, styles.sheetAfter, { color: colors.textSecondary }]}>{T.infoDemo}</Text>
      </DemoSheet>

      <FieldSheet
        step={off ? null : fieldSheet}
        group={group}
        answers={answers}
        onPickField={(role) => {
          const next = pickKind(entry, answers, role);
          change(next);
          setFieldSheet(kindSpecialties(chosenKind(entry, next)) ? 'names' : null);
        }}
        onPickName={(name) => {
          change(pickSpecialty(entry, answers, name));
          setFieldSheet(null);
        }}
        onBack={() => setFieldSheet('fields')}
        onClose={() => setFieldSheet(null)}
        kind={kind}
      />
    </View>
  );
};

/**
 * One choice of a question: a radio button with its name and, under it, what it means. A
 * screen reader reads the name, "Beta" as a word for a beta field, then the explanation.
 */
const Choice: React.FC<{
  checked: boolean;
  disabled: boolean;
  onPick: () => void;
  title: string;
  note?: string | null;
  testID?: string;
}> = ({ checked, disabled, onPick, title, note, testID }) => (
  <Pressable
    onPress={onPick}
    disabled={disabled}
    accessibilityRole="radio"
    accessibilityState={{ checked, disabled }}
    accessibilityLabel={note ? `${title}. ${note}` : title}
    style={[styles.choice, checked && styles.choiceOn, disabled && styles.dim]}
    testID={testID}
  >
    <View style={[styles.radio, checked && styles.radioOn]}>{checked ? <View style={styles.radioDot} /> : null}</View>
    <View style={styles.choiceText}>
      <Text style={styles.choiceTitle}>{title}</Text>
      {note ? <Text style={styles.choiceNote}>{note}</Text> : null}
    </View>
  </Pressable>
);

/** One choice of the fast path: a radio button drawn as a button. */
const Segment: React.FC<{ checked: boolean; disabled: boolean; onPick: () => void; text: string; testID?: string }> = ({
  checked,
  disabled,
  onPick,
  text,
  testID,
}) => (
  <Pressable
    onPress={onPick}
    disabled={disabled}
    accessibilityRole="radio"
    accessibilityState={{ checked, disabled }}
    accessibilityLabel={text}
    style={[styles.segment, checked && styles.segmentOn, disabled && styles.dim]}
    testID={testID}
  >
    <Text style={[styles.segmentText, checked && styles.segmentTextOn]}>{text}</Text>
  </Pressable>
);

/**
 * A sheet from the bottom of the screen, in the theme's colors. It is a Modal, so Android's
 * Back closes it (onRequestClose) and a screen reader stays inside it while it is open.
 */
const DemoSheet: React.FC<{
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Shown left of the title: one step back inside the sheet. */
  onBack?: (() => void) | null;
  testID?: string;
  children: React.ReactNode;
}> = ({ visible, title, onClose, onBack, testID, children }) => {
  const colors = useThemeColors();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onBack ?? onClose}>
      {/* A Modal is its own window: without a provider of its own it gets no safe-area insets. */}
      <SafeAreaProvider>
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityElementsHidden importantForAccessibility="no" />
          <SafeAreaView
            edges={['bottom']}
            style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}
            testID={testID}
            accessibilityViewIsModal
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: colors.text }]} accessibilityRole="header">
                {title}
              </Text>
              <TouchableOpacity
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={T.close}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                testID="demo-sheet-close"
              >
                <X size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.sheetContent}>
              {onBack ? (
                <TouchableOpacity onPress={onBack} accessibilityRole="button" style={styles.sheetBack} testID="demo-sheet-back">
                  <Text style={[styles.sheetBackText, { color: colors.text }]}>{T.back}</Text>
                </TouchableOpacity>
              ) : null}
              {children}
            </ScrollView>
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
};

/**
 * Field and specialty, as a sheet: the fields of the account type first, then the names of the
 * field picked. With one field the sheet says it and shows its names at once. Nothing is
 * ticked until the visitor picks.
 */
const FieldSheet: React.FC<{
  step: 'fields' | 'names' | null;
  group: EntryGroup | null;
  kind: ReturnType<typeof chosenKind>;
  answers: WizardAnswers;
  onPickField: (role: string) => void;
  onPickName: (name: string) => void;
  onBack: () => void;
  onClose: () => void;
}> = ({ step, group, kind, answers, onPickField, onPickName, onBack, onClose }) => {
  const colors = useThemeColors();
  if (!group) return null;
  const several = group.kinds.length > 1;
  const names = kindSpecialties(kind);
  const showNames = step === 'names' && !!kind && !!names;
  return (
    <DemoSheet
      visible={step !== null}
      title={showNames ? T.specialty : T.field}
      onClose={onClose}
      onBack={showNames && several ? onBack : null}
      testID={showNames ? 'demo-names-sheet' : 'demo-fields-sheet'}
    >
      {showNames && kind && names ? (
        <>
          <Text style={[styles.sheetText, styles.sheetBefore, { color: colors.textSecondary }]} testID="demo-sheet-field">
            {T.field} · {kindName(kind)}
            {kind.beta ? ` (${T.beta})` : ''}
          </Text>
          <View accessibilityRole="radiogroup" accessibilityLabel={T.specialty}>
            {names.map((name) => (
              <SheetChoice key={name} checked={answers.specialty === name} onPick={() => onPickName(name)} title={name} testID={`demo-name-${name}`} />
            ))}
          </View>
        </>
      ) : (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel={T.field}>
            {group.kinds.map((k) => (
              <SheetChoice
                key={k.role}
                checked={answers.role === k.role}
                onPick={() => onPickField(k.role)}
                title={kindName(k)}
                beta={!!k.beta}
                testID={`demo-field-${k.role}`}
              />
            ))}
          </View>
          {group.kinds.some((k) => k.beta) ? (
            <Text style={[styles.sheetText, styles.sheetAfter, { color: colors.textSecondary }]}>{T.betaNote}</Text>
          ) : null}
        </>
      )}
    </DemoSheet>
  );
};

/** One line of a sheet's list: a radio button in the theme's colors, "Beta" as a word. */
const SheetChoice: React.FC<{ checked: boolean; onPick: () => void; title: string; beta?: boolean; testID?: string }> = ({
  checked,
  onPick,
  title,
  beta,
  testID,
}) => {
  const colors = useThemeColors();
  return (
    <Pressable
      onPress={onPick}
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      accessibilityLabel={beta ? `${title}, ${T.beta}` : title}
      style={[styles.sheetChoice, { borderColor: checked ? colors.primary : colors.border }]}
      testID={testID}
    >
      <View style={[styles.radio, { borderColor: checked ? colors.primary : colors.textSecondary }]}>
        {checked ? <View style={[styles.radioDot, { backgroundColor: colors.primary }]} /> : null}
      </View>
      <Text style={[styles.sheetChoiceText, { color: colors.text }]}>{title}</Text>
      {beta ? (
        <Text style={[styles.betaMark, { color: colors.textSecondary, borderColor: colors.border }]}>{T.beta}</Text>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wizard: {
    gap: 12,
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    ...typeStyles.sectionTitle,
    flexShrink: 1,
    color: WHITE,
  },
  infoButton: {
    padding: 4,
  },
  step: {
    ...typeStyles.label,
    color: SOFT,
  },
  notice: {
    ...typeStyles.body,
    color: SOFT,
  },
  body: {
    ...typeStyles.body,
    color: 'rgba(255,255,255,0.9)',
  },
  strong: {
    ...fontForWeight('sans', 700),
    color: WHITE,
  },
  small: {
    ...typeStyles.caption,
    color: SOFT,
  },
  note: {
    ...typeStyles.bodyStrong,
    color: WHITE,
  },
  problem: {
    ...typeStyles.body,
    color: palette.orange[300],
  },
  checking: {
    alignSelf: 'flex-start',
    marginVertical: 8,
  },
  group: {
    gap: 8,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  choiceOn: {
    borderColor: ground.accent,
    backgroundColor: ground.accentWash,
  },
  dim: {
    opacity: 0.55,
  },
  radio: {
    width: 20,
    height: 20,
    marginTop: 1,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: ground.accent,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: ground.accent,
  },
  choiceText: {
    flex: 1,
    gap: 2,
  },
  choiceTitle: {
    ...typeStyles.cardTitle,
    color: WHITE,
  },
  choiceNote: {
    ...typeStyles.caption,
    color: SOFT,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  buttonCell: {
    flex: 1,
  },
  buttonColumn: {
    gap: 8,
  },
  wideButton: {
    // The shared button has a fixed height: a label that wraps at a large text size needs room.
    height: 'auto',
    minHeight: 48,
    paddingVertical: 10,
    alignSelf: 'stretch',
  },
  wideButtonBigText: {
    height: 'auto',
    minHeight: 48,
    paddingVertical: 10,
    // A long word ("Orthopedics") needs the width at the largest text sizes.
    paddingHorizontal: 4,
    alignSelf: 'stretch',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 1,
  },
  spinner: {
    marginRight: 8,
  },
  buttonText: {
    ...typeStyles.buttonMd,
    flexShrink: 1,
    textAlign: 'center',
  },
  link: {
    alignSelf: 'center',
    paddingVertical: 8,
  },
  linkText: {
    ...typeStyles.body,
    color: SOFT,
    textDecorationLine: 'underline',
    textAlign: 'center',
  },
  linkTextOff: {
    color: FAINT,
    textDecorationLine: 'none',
  },
  fastLine: {
    gap: 6,
  },
  fastLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fastLabel: {
    ...typeStyles.bodyStrong,
    color: 'rgba(255,255,255,0.9)',
  },
  segments: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  segment: {
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.06)',
    justifyContent: 'center',
  },
  segmentOn: {
    borderColor: ground.accent,
    backgroundColor: 'rgba(250, 250, 250, 0.2)',
  },
  segmentText: {
    ...typeStyles.body,
    color: 'rgba(255,255,255,0.9)',
  },
  segmentTextOn: {
    ...fontForWeight('sans', 700),
    color: WHITE,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  fieldRowText: {
    flex: 1,
    gap: 2,
  },
  fieldRowLabel: {
    ...typeStyles.label,
    color: SOFT,
  },
  fieldRowValue: {
    ...typeStyles.bodyStrong,
    color: WHITE,
  },
  fieldRowChoose: {
    ...fontForWeight('sans', 400),
    textDecorationLine: 'underline',
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 8,
  },
  sheetTitle: {
    ...typeStyles.sectionTitle,
    flex: 1,
  },
  sheetContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  sheetBack: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    marginBottom: 4,
  },
  sheetBackText: {
    ...typeStyles.bodyStrong,
    textDecorationLine: 'underline',
  },
  sheetText: {
    ...typeStyles.body,
    flex: 1,
  },
  sheetBefore: {
    flex: 0,
    marginBottom: 10,
  },
  sheetAfter: {
    flex: 0,
    marginTop: 12,
  },
  bullet: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  bulletDot: {
    ...typeStyles.body,
  },
  sheetChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  sheetChoiceText: {
    ...typeStyles.reading,
    flex: 1,
  },
  betaMark: {
    ...typeStyles.label,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    overflow: 'hidden',
  },
});
