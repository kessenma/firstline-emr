# Phase 12: experiment, a spoken note on a short case

Branch `spike/anes2-voice` off `origin/main`, after Phase 10. Phone worktree. Read D18 and F23.

**Starts:** after Phase 10. **Pushes alone:** no. **Phone build:** only if the written result says
to build. **Migration, sync rule, access:** none.

Kyle, Q59: voice notes like the patient notes on the phone would be good, but that was "shaky at
best" and hard to test. The first plan lists "Voice entry with read-back, built on the hands-free
dictation" as an experiment. This is that experiment, kept small.

## What is tried

- On the short case's screen, the note field gets **Speak**. The words appear on screen; the
  person reads them and taps **Save**. Nothing is saved without that tap.
- Text only. No dose, rate, reading or step is taken from speech.
- It uses the speech module that exists (`apps/mobile/src/native/NativeSpeechRecognition.ts`), so
  it is tried on an iPhone. Android has no engine behind that module yet.

## What the experiment has to answer

1. Why did dictation feel shaky? Ask Kyle first, then try the three existing ways on a real
   iPhone and write down what goes wrong, with the steps.
2. Does it work with no connection on the phones a mission would carry?
3. How many words come out right for a short clinical note, read by the worker from a made-up
   script, in a quiet room and with noise?
4. Can any of it be tested without a phone and a voice? (A recorded sample fed to the module, a
   fake engine behind the hook.) If nothing can, say so.
5. Is it faster than typing for a note of two sentences?

## The result

A written result in `docs/features/anesthesia/round-2/voice-result.md` (new): what was tried, the
numbers, what broke, and one of three answers: build it as tried, build something smaller, or
leave it. Nothing ships to testers before Kyle has read it.

## Done when

The result file is pushed and its answer is one of the three.
