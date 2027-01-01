// apps/web/components/demo/EntryWizard.tsx
"use client";

// The demo's entry wizard on the sign-in page (docs/features/specialties-and-demo-entry, "The
// demo entry"): the first visit (S0), three questions (S1 admin rights, S2 triage or clinician
// with field and specialty, S3 "Start here" first?), the fast path with the same choices on one
// screen, and "Welcome back" for a browser the server knows (R). A server that offers
// `demo.setups` asks "Surgical missions or telehealth?" first (org-modules D14): four questions.
//
// The words, what may be offered and what is sent are in ./demoEntry.ts. This file draws
// them. Nothing is selected for the visitor; "Next" and "Enter the demo" work once the step is
// answered. Every choice is a radio button, a list or a tick box, so the keyboard does every
// step, and each question is a group a screen reader announces with its choices.
//
// The third answer is not sent to the server: it decides whether this browser shows the
// "Start here" card on the first page (components/start-here), and is kept in the browser.
//
// The browser's Back button goes one screen back: each screen forward is one history entry
// on the same address.

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { signIn } from "next-auth/react";
import type { DemoEntryInfo, DemoInfo, DemoVisitorAnswer } from "@firstline/shared/demo";
import { Info, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { rememberCardAnswer } from "@/components/start-here/startHere";
import { askVisitor, startFresh } from "./demoCalls";
import {
  DEMO_LANDING_PATH,
  NO_ANSWERS,
  RESUME_FIELDS,
  WIZARD_TEXT as T,
  accountWords,
  agoWords,
  allAnswered,
  answersWords,
  canEnter,
  choiceFields,
  chosenKind,
  entryGroups,
  entryProblem,
  fieldChoiceIndex,
  fieldChoices,
  firstScreen,
  groupNote,
  isWizardScreen,
  kindAnswered,
  kindName,
  kindSpecialties,
  pickFieldChoice,
  pickGroup,
  pickKind,
  pickRights,
  pickSpecialty,
  pickSetup,
  pickStartHere,
  rememberChoice,
  rememberedAnswers,
  rightsAnswered,
  setupAnswered,
  setupAsked,
  wizardQuestions,
  type WizardAnswers,
  type WizardScreen,
} from "./demoEntry";

type KnownVisitor = Extract<DemoVisitorAnswer, { known: true }>;
/** Which button is at work, so it alone reads "Opening the demo". */
type Busy = "enter" | "resume" | "same" | "fresh" | null;

/** A screen to show from the first paint: for the tests, which render one screen at a time. */
export interface WizardInitial {
  screen?: WizardScreen;
  answers?: WizardAnswers;
  known?: KnownVisitor | null;
  remembered?: WizardAnswers | null;
  problem?: string | null;
  note?: string | null;
  busy?: Busy;
  infoOpen?: boolean;
  now?: Date;
}

const HISTORY_KEY = "flDemoScreen";
/** Which life of the page an entry belongs to: after a reload the answers are gone, so an
 *  entry from before it shows the first screen, not a question without its answers. */
const HISTORY_RUN = "flDemoRun";

function browserStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function EntryWizard({
  demo,
  onEntering,
  initial,
}: {
  demo: DemoInfo & { entry: DemoEntryInfo };
  /** Called just before a sign-in starts (the page then lands on the patient dashboard). */
  onEntering?: () => void;
  initial?: WizardInitial;
}) {
  const entry = demo.entry;
  // "Surgical missions or telehealth?" first, when this server asks it (org-modules D14).
  const asked = setupAsked(demo);
  const questions = wizardQuestions(demo);
  const firstQuestion: WizardScreen = asked ? "setup" : "rights";
  const n = (question: number) => (asked ? question + 1 : question);
  const [screen, setScreen] = useState<WizardScreen>(initial?.screen ?? "checking");
  const [answers, setAnswers] = useState<WizardAnswers>(initial?.answers ?? NO_ANSWERS);
  const [known, setKnown] = useState<KnownVisitor | null>(initial?.known ?? null);
  const [remembered, setRemembered] = useState<WizardAnswers | null>(initial?.remembered ?? null);
  const [busy, setBusy] = useState<Busy>(initial?.busy ?? null);
  const [problem, setProblem] = useState<string | null>(initial?.problem ?? null);
  const [note, setNote] = useState<string | null>(initial?.note ?? null);
  const [infoOpen, setInfoOpen] = useState(initial?.infoOpen ?? false);

  // One entry at a time: a second click finds the lock taken before the state has changed.
  const lock = useRef(false);
  const knownRef = useRef<boolean>(!!initial?.known);
  const heading = useRef<HTMLHeadingElement>(null);
  const infoOpener = useRef<HTMLButtonElement | null>(null);
  const run = useRef("");
  if (run.current === "") run.current = Math.random().toString(36).slice(2);
  // Set when the visitor moved to another screen, so its heading takes the focus (and a screen
  // reader reads the new question). Not on the first paint: the page keeps its own focus.
  const moved = useRef(false);

  // Does the server know this browser?
  useEffect(() => {
    if (initial) return;
    let gone = false;
    askVisitor().then((answer) => {
      if (gone) return;
      const visitor = answer.known ? answer : null;
      knownRef.current = !!visitor;
      setKnown(visitor);
      setRemembered(visitor ? null : rememberedAnswers(browserStorage(), entry));
      setScreen((now) => (now === "checking" ? firstScreen(!!visitor) : now));
    });
    return () => {
      gone = true;
    };
    // Asked once, when the card appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The browser's Back and Forward buttons.
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      if (lock.current) return;
      const state = event.state as Record<string, unknown> | null;
      const wanted = state?.[HISTORY_RUN] === run.current ? state?.[HISTORY_KEY] : null;
      moved.current = true;
      setProblem(null);
      setScreen((now) => {
        if (now === "checking") return now;
        const first = firstScreen(knownRef.current);
        // "Welcome back" and the first screen are only ever the first.
        return isWizardScreen(wanted) && wanted !== "checking" && wanted !== "welcome" && wanted !== "start" ? wanted : first;
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    heading.current?.focus();
  }, [screen]);

  const goTo = useCallback((next: WizardScreen) => {
    window.history.pushState({ [HISTORY_KEY]: next, [HISTORY_RUN]: run.current }, "");
    moved.current = true;
    setProblem(null);
    setScreen(next);
  }, []);
  const goBack = useCallback(() => window.history.back(), []);

  const change = (next: WizardAnswers) => {
    setProblem(null);
    setAnswers(next);
  };

  /** Sign in with the fields given. On success the page is left; the lock stays taken. */
  const enter = async (fields: Record<string, string> | null, which: Exclude<Busy, "fresh" | null>, toRemember?: WizardAnswers) => {
    if (!fields || lock.current) return;
    lock.current = true;
    setBusy(which);
    setProblem(null);
    setNote(null);
    onEntering?.();
    let sentence: string = T.problem;
    try {
      // Entering may reset the data first: this can take a few seconds.
      const result = await signIn("demo", { ...fields, redirect: false });
      if (result?.ok && !result.error) {
        if (toRemember) rememberChoice(browserStorage(), entry, toRemember);
        // An entry that answered the questions decides the card: asked for, or not. "Pick up
        // where I left off" and "Same as last time" leave it as this browser has it.
        if (which === "enter" && toRemember) rememberCardAnswer(browserStorage(), toRemember.startHere === true);
        window.location.href = DEMO_LANDING_PATH;
        return;
      }
      sentence = entryProblem(result?.error);
      if (which === "resume") {
        // An account that is gone: the questions again, with the server's sentence.
        const again = await askVisitor();
        if (!again.known) {
          knownRef.current = false;
          setKnown(null);
          setRemembered(rememberedAnswers(browserStorage(), entry));
          moved.current = true;
          setScreen("start");
          setNote(sentence);
          lock.current = false;
          setBusy(null);
          return;
        }
      }
    } catch {
      sentence = T.problem;
    }
    setProblem(sentence);
    lock.current = false;
    setBusy(null);
  };

  /** "Start fresh": the account and its patients are let go, then the questions. */
  const fresh = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy("fresh");
    setProblem(null);
    const result = await startFresh();
    lock.current = false;
    setBusy(null);
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    knownRef.current = false;
    setKnown(null);
    setAnswers(NO_ANSWERS);
    setRemembered(rememberedAnswers(browserStorage(), entry));
    goTo(firstQuestion);
  };

  const working = busy !== null;
  // As offered after the setup answer: a telehealth clinician picks a Medicine specialty.
  const groups = entryGroups(entry, answers.setup);
  const group = groups.find((g) => g.label === answers.label) ?? null;
  const kind = chosenKind(entry, answers);
  const comeInAs = answersWords(entry, answers);
  const rememberedWords = !known && remembered ? answersWords(entry, remembered) : null;
  const headingId = useId();
  const name = useId();

  const title = (text: string, extra?: ReactNode) => (
    <div className="flex items-center gap-2">
      <h2 id={headingId} ref={heading} tabIndex={-1} className="text-xl font-semibold leading-tight text-foreground outline-hidden">
        {text}
      </h2>
      {extra}
    </div>
  );
  const infoButton = (
    <Button
      type="button"
      intent="ghost"
      size="icon-sm"
      shape="round"
      onClick={(event) => {
        infoOpener.current = event.currentTarget;
        setInfoOpen(true);
      }}
      aria-label={T.infoTitle}
      aria-haspopup="dialog"
      className="shrink-0"
      data-demo-info
    >
      <Info aria-hidden="true" />
    </Button>
  );
  const problemLine = problem && (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400" data-demo-problem>
      {problem}
    </p>
  );
  const enterLabel = (which: Busy, text: string) => (
    <>
      {busy === which && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
      {busy === which ? T.entering : text}
    </>
  );
  const sameAsLastTime = rememberedWords && remembered && (
    <Button
      type="button"
      intent="outline"
      className="h-auto min-h-9 w-full whitespace-normal py-2 text-left"
      disabled={working}
      onClick={() => enter(choiceFields(entry, remembered), "same", remembered)}
      data-demo-same
    >
      {enterLabel("same", T.sameAsLastTime(rememberedWords))}
    </Button>
  );
  const betaNote = (shown: boolean) =>
    shown && (
      <p className="text-xs text-muted-foreground" data-demo-beta-note>
        {T.betaNote}
      </p>
    );

  let body: ReactNode;
  if (screen === "checking") {
    body = (
      <div className="flex flex-col gap-3" aria-busy="true">
        {title(T.startTitle)}
        <p className="text-sm text-muted-foreground">{demo.notice}</p>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  } else if (screen === "welcome" && known) {
    const ago = agoWords(known.lastUsed, initial?.now);
    body = (
      <div className="flex flex-col gap-3">
        {title(T.welcomeTitle)}
        <p className="text-sm text-foreground">
          {T.welcomeBody} <strong>{accountWords(known)}</strong>
          {ago ? `, ${T.lastUsed(ago)}.` : "."}
        </p>
        <Button intent="primary" type="button" className="w-full" disabled={working} onClick={() => enter({ ...RESUME_FIELDS }, "resume")} data-demo-resume>
          {enterLabel("resume", T.resume)}
        </Button>
        <Button type="button" intent="outline" className="w-full" disabled={working} onClick={fresh} data-demo-fresh>
          {busy === "fresh" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {T.startFresh}
        </Button>
        <p className="text-xs text-muted-foreground">{T.startFreshNote}</p>
        {problemLine}
      </div>
    );
  } else if (screen === "setup") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      if (setupAnswered(asked, answers) && !working) goTo("rights");
    };
    body = (
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate data-demo-setup>
        <p className="text-xs font-medium text-muted-foreground">{T.question(1, questions)}</p>
        {title(T.setupTitle)}
        <fieldset className="flex flex-col gap-2" aria-labelledby={headingId} disabled={working}>
          <Option
            name={`${name}-setup`}
            checked={answers.setup === "surgical"}
            onPick={() => change(pickSetup(answers, "surgical", entry))}
            title={T.setupSurgical}
            note={T.setupSurgicalNote}
          />
          <Option
            name={`${name}-setup`}
            checked={answers.setup === "telehealth"}
            onPick={() => change(pickSetup(answers, "telehealth", entry))}
            title={T.setupTelehealth}
            note={T.setupTelehealthNote}
          />
        </fieldset>
        <p className="text-xs text-muted-foreground">{T.setupLater}</p>
        <div className="flex gap-2">
          <Button type="button" intent="outline" className="flex-1" onClick={goBack} disabled={working}>
            {T.back}
          </Button>
          <Button intent="primary" type="submit" className="flex-1" disabled={!setupAnswered(asked, answers) || working} data-demo-next>
            {T.next}
          </Button>
        </div>
      </form>
    );
  } else if (screen === "rights") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      if (rightsAnswered(answers) && !working) goTo("kind");
    };
    body = (
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <p className="text-xs font-medium text-muted-foreground">{T.question(n(1), questions)}</p>
        {title(T.rightsTitle, infoButton)}
        <fieldset className="flex flex-col gap-2" aria-labelledby={headingId} disabled={working}>
          <Option
            name={`${name}-rights`}
            checked={answers.adminRights === true}
            onPick={() => change(pickRights(answers, true))}
            title={T.rightsWith}
            note={T.rightsWithNote}
          />
          <Option
            name={`${name}-rights`}
            checked={answers.adminRights === false}
            onPick={() => change(pickRights(answers, false))}
            title={T.rightsWithout}
            note={T.rightsWithoutNote}
          />
        </fieldset>
        <p className="text-xs text-muted-foreground">{T.rightsLater}</p>
        <div className="flex gap-2">
          <Button type="button" intent="outline" className="flex-1" onClick={goBack} disabled={working}>
            {T.back}
          </Button>
          <Button intent="primary" type="submit" className="flex-1" disabled={!rightsAnswered(answers) || working} data-demo-next>
            {T.next}
          </Button>
        </div>
      </form>
    );
  } else if (screen === "kind") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      if (kindAnswered(entry, answers) && !working) goTo("startHere");
    };
    const names = kindSpecialties(kind);
    body = (
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <p className="text-xs font-medium text-muted-foreground">{T.question(n(2), questions)}</p>
        {title(T.kindTitle)}
        <fieldset className="flex flex-col gap-2" aria-labelledby={headingId} disabled={working}>
          {groups.map((g) => (
            <Option
              key={g.label}
              name={`${name}-kind`}
              checked={answers.label === g.label}
              onPick={() => change(pickGroup(entry, answers, g.label))}
              title={g.label}
              note={groupNote(g, asked ? answers.setup : null)}
            />
          ))}
        </fieldset>
        {group && group.kinds.length > 1 && (
          <fieldset className="flex flex-col gap-2" disabled={working} data-demo-fields>
            <legend className="mb-1 text-sm font-semibold text-foreground">{T.field}</legend>
            <div className="flex flex-wrap gap-2">
              {group.kinds.map((k) => (
                <Option
                  key={k.role}
                  compact
                  name={`${name}-field`}
                  checked={answers.role === k.role}
                  onPick={() => change(pickKind(entry, answers, k.role))}
                  title={kindName(k)}
                  beta={!!k.beta}
                />
              ))}
            </div>
          </fieldset>
        )}
        {group && group.kinds.length === 1 && group.kinds[0].field && (
          // One field: said, not asked.
          <p className="text-sm text-foreground" data-demo-one-field>
            <span className="font-semibold">{T.field}</span> · {group.kinds[0].field}
            {group.kinds[0].beta && " "}
            {group.kinds[0].beta && <BetaMark />}
          </p>
        )}
        {names && (
          <fieldset className="flex flex-col gap-2" disabled={working} data-demo-specialties>
            <legend className="mb-1 text-sm font-semibold text-foreground">{T.specialty}</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {names.map((specialty) => (
                <Option
                  key={specialty}
                  compact
                  name={`${name}-specialty`}
                  checked={answers.specialty === specialty}
                  onPick={() => change(pickSpecialty(entry, answers, specialty))}
                  title={specialty}
                />
              ))}
            </div>
          </fieldset>
        )}
        {betaNote(!!group?.kinds.some((k) => k.beta))}
        <div className="flex gap-2">
          <Button type="button" intent="outline" className="flex-1" onClick={goBack} disabled={working}>
            {T.back}
          </Button>
          <Button intent="primary" type="submit" className="flex-1" disabled={!kindAnswered(entry, answers) || working} data-demo-next>
            {T.next}
          </Button>
        </div>
      </form>
    );
  } else if (screen === "startHere") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      if (allAnswered(entry, answers) && setupAnswered(asked, answers)) enter(choiceFields(entry, answers), "enter", answers);
    };
    body = (
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        <p className="text-xs font-medium text-muted-foreground">{T.question(n(3), questions)}</p>
        {title(T.startHereTitle)}
        <fieldset className="flex flex-col gap-2" aria-labelledby={headingId} disabled={working}>
          <Option
            name={`${name}-start-here`}
            checked={answers.startHere === true}
            onPick={() => change(pickStartHere(answers, true))}
            title={T.startHereYes}
            note={T.startHereYesNote}
          />
          <Option
            name={`${name}-start-here`}
            checked={answers.startHere === false}
            onPick={() => change(pickStartHere(answers, false))}
            title={T.startHereNo}
          />
        </fieldset>
        {comeInAs && (
          <p className="text-sm text-foreground" data-demo-come-in-as>
            {T.comeInAs} <strong>{comeInAs}</strong>.
          </p>
        )}
        <div className="flex gap-2">
          <Button type="button" intent="outline" className="flex-1" onClick={goBack} disabled={working}>
            {T.back}
          </Button>
          {/* Off too when an earlier question lost its answer (a reload, then Forward). */}
          <Button intent="primary" type="submit" className="flex-1" disabled={!allAnswered(entry, answers) || !setupAnswered(asked, answers) || working} data-demo-enter>
            {enterLabel("enter", T.enter)}
          </Button>
        </div>
        {problemLine}
      </form>
    );
  } else if (screen === "fast") {
    const submit = (event: FormEvent) => {
      event.preventDefault();
      if (canEnter(entry, answers) && setupAnswered(asked, answers)) enter(choiceFields(entry, answers), "enter", answers);
    };
    const choices = fieldChoices(entry, answers.label, answers.setup);
    const picked = fieldChoiceIndex(choices, answers);
    const listed: Array<{ under: string | null; at: number[] }> = [];
    (choices ?? []).forEach((choice, at) => {
      const last = listed[listed.length - 1];
      if (choice.under !== null && last?.under === choice.under) last.at.push(at);
      else listed.push({ under: choice.under, at: [at] });
    });
    body = (
      <form className="flex flex-col gap-3" onSubmit={submit} noValidate>
        {title(T.fastTitle)}
        {sameAsLastTime}
        {asked && (
          <fieldset className="flex flex-wrap items-center gap-2" disabled={working} data-demo-fast-setup>
            <legend className="sr-only">{T.setupTitle}</legend>
            <span className="text-sm font-medium text-foreground" aria-hidden="true">
              {T.fastSetup}
            </span>
            <Segment name={`${name}-fast-setup`} checked={answers.setup === "surgical"} onPick={() => change(pickSetup(answers, "surgical", entry))} text={T.setupSurgical} />
            <Segment name={`${name}-fast-setup`} checked={answers.setup === "telehealth"} onPick={() => change(pickSetup(answers, "telehealth", entry))} text={T.setupTelehealth} />
          </fieldset>
        )}
        <fieldset className="flex flex-wrap items-center gap-2" disabled={working}>
          <legend className="sr-only">{T.fastRights}</legend>
          <span className="flex items-center text-sm font-medium text-foreground">
            <span aria-hidden="true">{T.fastRights}</span>
            {infoButton}
            <span aria-hidden="true">:</span>
          </span>
          <Segment name={`${name}-fast-rights`} checked={answers.adminRights === true} onPick={() => change(pickRights(answers, true))} text={T.fastWith} />
          <Segment name={`${name}-fast-rights`} checked={answers.adminRights === false} onPick={() => change(pickRights(answers, false))} text={T.fastWithout} />
        </fieldset>
        <fieldset className="flex flex-wrap items-center gap-2" disabled={working}>
          <legend className="sr-only">{T.fastIAm}</legend>
          <span className="text-sm font-medium text-foreground" aria-hidden="true">
            {T.fastIAm}
          </span>
          {groups.map((g) => (
            <Segment
              key={g.label}
              name={`${name}-fast-kind`}
              checked={answers.label === g.label}
              onPick={() => change(pickGroup(entry, answers, g.label))}
              text={g.label}
            />
          ))}
        </fieldset>
        {choices && (
          <label className="flex flex-col gap-1 text-sm font-medium text-foreground sm:flex-row sm:items-center sm:gap-2" data-demo-field-list>
            {T.fastField}
            <select
              className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm font-normal text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:flex-1"
              value={picked < 0 ? "" : String(picked)}
              disabled={working}
              onChange={(event) => change(pickFieldChoice(answers, choices[Number(event.target.value)]))}
            >
              <option value="" disabled>
                {T.fastChoose}
              </option>
              {/* In the server's order: a field with names is a group of them, a field without is one line. */}
              {listed.map((item) =>
                item.under === null ? (
                  <option key={item.at[0]} value={item.at[0]}>
                    {choices[item.at[0]].text}
                  </option>
                ) : (
                  <optgroup key={item.under} label={item.under}>
                    {item.at.map((at) => (
                      <option key={at} value={at}>
                        {choices[at].text}
                      </option>
                    ))}
                  </optgroup>
                ),
              )}
            </select>
          </label>
        )}
        {betaNote(!!choices && !!group?.kinds.some((k) => k.beta))}
        <label className="flex cursor-pointer items-center gap-2 self-start text-sm text-foreground has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
          <input
            type="checkbox"
            checked={answers.startHere === true}
            disabled={working}
            onChange={(event) => change(pickStartHere(answers, event.target.checked))}
            className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
            data-demo-start-here
          />
          {T.fastStartHere}
        </label>
        <Button intent="primary" type="submit" className="w-full" disabled={!canEnter(entry, answers) || !setupAnswered(asked, answers) || working} data-demo-enter>
          {enterLabel("enter", T.enter)}
        </Button>
        {problemLine}
        <LinkButton onClick={() => goTo(firstQuestion)} disabled={working} text={T.stepByStep} />
      </form>
    );
  } else {
    // S0. Also what "Welcome back" falls back to when its account is gone.
    body = (
      <div className="flex flex-col gap-3">
        {title(T.startTitle)}
        <p className="text-sm text-muted-foreground">{demo.notice}</p>
        {note && (
          <p role="status" className="text-sm font-medium text-foreground" data-demo-note>
            {note}
          </p>
        )}
        <p className="text-sm text-foreground">{T.startBody(questions)}</p>
        {sameAsLastTime}
        <Button intent="primary" type="button" className="w-full" disabled={working} onClick={() => goTo(firstQuestion)} data-demo-start>
          {T.start}
        </Button>
        {problemLine}
        <LinkButton onClick={() => goTo("fast")} disabled={working} text={T.fast} />
      </div>
    );
  }

  return (
    // Narrow screens: the card starts under the page's fixed logo and menu, which it would
    // otherwise cover (the sign-in page lifts this card above them).
    <Card
      className="mb-8 mt-16 w-full border bg-card text-card-foreground shadow-md md:mt-0"
      borderColor="border-border"
      data-demo-wizard={screen}
    >
      <div className="p-6">{body}</div>
      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        {/* Put together here, not with DialogContent: the sign-in page lifts this card above
            the page (z 60), and the ready-made overlay (z 50) would open under it. */}
        <DialogPortal>
          <DialogOverlay className="z-[70]" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            // Closing puts the focus back on the (i) that opened the sheet.
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              infoOpener.current?.focus();
            }}
            className="fixed left-1/2 top-1/2 z-[70] max-h-[90vh] w-[90%] max-w-[500px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg border border-border bg-background p-6 text-foreground shadow-sm"
            data-demo-info-sheet
          >
            <DialogTitle className="pr-8 leading-snug">{T.infoTitle}</DialogTitle>
            <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-foreground">
              {T.infoPoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted-foreground">{T.infoDemo}</p>
            <DialogClose className="absolute right-4 top-4 rounded-sm p-1 opacity-70 hover:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{T.close}</span>
            </DialogClose>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </Card>
  );
}

/** "Beta" as a word beside a field's name. */
function BetaMark() {
  return (
    <span className="ml-1 inline-block rounded border border-border px-1.5 text-xs font-medium text-muted-foreground" data-demo-beta>
      {T.beta}
    </span>
  );
}

/**
 * One choice of a question: a radio button with its name and, under it, what it means. The
 * name is what a screen reader calls the choice, the line under it its description.
 */
function Option({
  name,
  checked,
  onPick,
  title,
  note,
  beta,
  compact,
}: {
  name: string;
  checked: boolean;
  onPick: () => void;
  title: string;
  note?: string | null;
  beta?: boolean;
  compact?: boolean;
}) {
  const id = useId();
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-md border border-border text-sm has-[:checked]:border-primary has-[:checked]:bg-muted has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${compact ? "px-3 py-2" : "p-3"}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onPick}
        aria-labelledby={`${id}-title`}
        aria-describedby={note ? `${id}-note` : undefined}
        className="mt-0.5 h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span id={`${id}-title`} className={compact ? "text-foreground" : "font-semibold text-foreground"}>
          {title}
          {beta && " "}
          {beta && <BetaMark />}
        </span>
        {note && (
          <span id={`${id}-note`} className="text-muted-foreground">
            {note}
          </span>
        )}
      </span>
    </label>
  );
}

/** One choice of the fast path: a radio button drawn as a button. */
function Segment({ name, checked, onPick, text }: { name: string; checked: boolean; onPick: () => void; text: string }) {
  return (
    <label className="inline-flex h-9 cursor-pointer items-center rounded-md border border-input bg-background px-3 text-sm text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60">
      <input type="radio" name={name} checked={checked} onChange={onPick} className="sr-only" />
      {text}
    </label>
  );
}

/** The quiet second way on a screen ("I know what I want", "Ask me step by step"). */
function LinkButton({ onClick, disabled, text }: { onClick: () => void; disabled: boolean; text: string }) {
  return (
    <Button type="button" intent="link" size="sm" onClick={onClick} disabled={disabled} className="self-center">
      {text}
    </Button>
  );
}
