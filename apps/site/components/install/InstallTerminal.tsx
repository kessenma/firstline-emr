'use client';

// Replays the installer's output (transcript.ts) like a terminal: lines appear
// at a calm pace, answers are typed, long waits are shortened with a note.
// Starts when scrolled into view, pauses when off-screen or in a background
// tab, and shows the whole run at once for prefers-reduced-motion.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FastForward, RotateCcw } from 'lucide-react';
import { TRANSCRIPT, transcriptText, type TranscriptLine } from './transcript';

type Phase = 'pending' | 'shown' | 'typing' | 'answered';

interface Cursor {
  /** Line being played; lines before it are complete. */
  i: number;
  phase: Phase;
  /** Characters typed so far (command and question lines). */
  chars: number;
  /** 0..1 for progress lines. */
  pct: number;
}

const START: Cursor = { i: 0, phase: 'shown', chars: 0, pct: 0 };
const END: Cursor = { i: TRANSCRIPT.length, phase: 'pending', chars: 0, pct: 0 };

/** Pause before a line appears, in ms. The whole run takes about half a minute. */
function delayBefore(line: TranscriptLine, index: number): number {
  switch (line.kind) {
    case 'heading':
      return index <= 2 ? 300 : 480;
    case 'blank':
      return 60;
    case 'warn':
      return 300;
    case 'summary':
    case 'alert':
      return 600;
    case 'question':
      return 200;
    case 'progress':
      return 220;
    case 'ok':
      return 240;
    default:
      return 160;
  }
}

/** Small, repeatable variation so typing doesn't look mechanical. */
function typingDelay(chars: number, base: number): number {
  return base + ((chars * 37) % 41);
}

function typedLength(line: TranscriptLine): number {
  if (line.kind === 'command') return line.text.length;
  if (line.kind === 'question') return line.answer.length;
  return 0;
}

/** The next cursor and how long to wait before showing it; null when the run is over. */
function step(c: Cursor, lines: TranscriptLine[]): [Cursor, number] | null {
  const line = lines[c.i];
  if (!line) return null;
  const next = (delay: number): [Cursor, number] => [{ i: c.i + 1, phase: 'pending', chars: 0, pct: 0 }, delay];

  switch (c.phase) {
    case 'pending':
      return [{ ...c, phase: 'shown' }, delayBefore(line, c.i)];

    case 'shown':
      if (line.kind === 'command') return [{ ...c, phase: 'typing', chars: 1 }, 600];
      if (line.kind === 'question') {
        if (!line.answer) return [{ ...c, phase: 'answered' }, 450]; // Enter: take the default
        if (line.secret) return [{ ...c, phase: 'answered', chars: line.answer.length }, 800]; // pasted
        return [{ ...c, phase: 'typing', chars: 1 }, 420];
      }
      if (line.kind === 'progress') return [{ ...c, phase: 'typing', pct: 0.02 }, 200];
      return next(0);

    case 'typing': {
      if (line.kind === 'progress') {
        return c.pct >= 1 ? next(200) : [{ ...c, pct: Math.min(1, c.pct + 0.03) }, 60];
      }
      const total = typedLength(line);
      if (c.chars < total) {
        return [{ ...c, chars: c.chars + 1 }, typingDelay(c.chars, line.kind === 'command' ? 16 : 38)];
      }
      return [{ ...c, phase: 'answered' }, 0];
    }

    case 'answered':
      return next(line.kind === 'command' ? 500 : 160);
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

function Caret() {
  return <span className="ml-px inline-block h-[1.05em] w-[0.55em] translate-y-[0.2em] animate-pulse bg-neutral-300" />;
}

function Mark({ children, className }: { children: React.ReactNode; className: string }) {
  return <span className={`w-5 shrink-0 select-none ${className}`}>{children}</span>;
}

function ProgressBar({ pct, note }: { pct: number; note: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      <span className="inline-block h-1.5 w-24 overflow-hidden rounded-full bg-neutral-800 sm:w-32">
        <span className="block h-full rounded-full bg-emerald-400/80" style={{ width: `${Math.round(pct * 100)}%` }} />
      </span>
      <span className="text-neutral-500">({note}, shortened here)</span>
    </span>
  );
}

/** One transcript line. `cursor` is set only for the line being played. */
function Line({ line, cursor, caret }: { line: TranscriptLine; cursor?: Cursor; caret: boolean }) {
  const chars = cursor ? cursor.chars : typedLength(line);

  switch (line.kind) {
    case 'blank':
      return <div className="h-6" />;

    case 'command':
      return (
        <div className="flex">
          <Mark className="text-neutral-500">$</Mark>
          <span className="min-w-0 [overflow-wrap:anywhere] text-neutral-50">
            {line.text.slice(0, chars)}
            {caret && <Caret />}
          </span>
        </div>
      );

    case 'heading':
      return (
        <div className="font-semibold text-neutral-50">
          {line.text}
          {line.dim && <span className="ml-2 font-normal text-neutral-500">{line.dim}</span>}
        </div>
      );

    case 'ok':
    case 'info':
    case 'warn': {
      const mark =
        line.kind === 'ok' ? (
          <Mark className="text-emerald-400">✓</Mark>
        ) : line.kind === 'warn' ? (
          <Mark className="text-amber-300">!</Mark>
        ) : (
          <Mark className="text-neutral-500">·</Mark>
        );
      return (
        <div className="flex pl-4">
          {mark}
          <span className={`min-w-0 ${line.kind === 'info' ? 'text-neutral-300' : 'text-neutral-100'}`}>{line.text}</span>
        </div>
      );
    }

    case 'question': {
      const shown = line.secret ? '•'.repeat(Math.min(chars, 20)) : line.answer.slice(0, chars);
      return (
        <div className="flex pl-4">
          <Mark className="text-cyan-300">?</Mark>
          <span className="min-w-0 text-neutral-100">
            {line.text}
            {line.hint && <span className="text-neutral-500"> {line.hint}</span>}{' '}
            <span className="[overflow-wrap:anywhere] text-neutral-50">{shown}</span>
            {caret && <Caret />}
          </span>
        </div>
      );
    }

    case 'progress':
      return (
        <div className="flex pl-4">
          <Mark className="text-neutral-500">·</Mark>
          <span className="flex min-w-0 flex-wrap items-center gap-x-3 text-neutral-300">
            {line.text}
            <ProgressBar pct={cursor ? cursor.pct : 1} note={line.note} />
          </span>
        </div>
      );

    case 'alert':
      return (
        <div className="my-1 flex flex-col gap-3 rounded-lg border-2 border-red-500/80 bg-red-950/40 px-4 py-3">
          <div className="font-bold text-red-400">{line.title}</div>
          <div className="flex flex-col text-neutral-100">
            {line.lines.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2">
            {line.rows.map((r) => (
              <div key={r.label} className="contents">
                <dt className="text-neutral-400">{r.label}</dt>
                <dd className="[overflow-wrap:anywhere] font-semibold text-neutral-50">
                  {r.value}
                  {r.note && <span className="ml-2 font-normal text-neutral-400">({r.note})</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      );

    case 'summary':
      return (
        <div className="my-1 flex flex-col gap-3 rounded-lg border border-neutral-700/80 bg-neutral-900/60 px-4 py-3">
          <div className="font-semibold text-emerald-400">{line.title}</div>
          {line.rows.map((group, gi) => (
            <dl key={gi} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2">
              {group.map((r) => (
                <div key={r.label} className="contents">
                  <dt className="text-neutral-400">{r.label}</dt>
                  <dd className={`[overflow-wrap:anywhere] ${r.strong ? 'font-semibold text-neutral-50' : 'text-neutral-200'}`}>{r.value}</dd>
                </div>
              ))}
            </dl>
          ))}
          <div className="flex flex-col">
            {line.notes.map((n) => (
              <div key={n} className="flex">
                <Mark className="text-neutral-500">·</Mark>
                <span className="min-w-0 text-neutral-300">{n}</span>
              </div>
            ))}
          </div>
        </div>
      );
  }
}

export function InstallTerminal({ lines = TRANSCRIPT }: { lines?: TranscriptLine[] }) {
  const reduced = usePrefersReducedMotion();
  const [cursor, setCursor] = useState<Cursor>(START);
  const [started, setStarted] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  /** When the last step was due (performance.now()), so render time doesn't add up over ~280 steps. */
  const dueAt = useRef<number | null>(null);
  const scheduled = useRef<{ from: Cursor; at: number } | null>(null);

  const done = cursor.i >= lines.length;
  const playing = started && inView && tabVisible && !done && !reduced;

  // Start the first time the terminal is on screen; pause whenever it isn't.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
        if (entry.isIntersecting) setStarted(true);
      },
      { threshold: 0.25 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const update = () => setTabVisible(document.visibilityState === 'visible');
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  useEffect(() => {
    if (!playing) {
      dueAt.current = null;
      scheduled.current = null;
    }
  }, [playing]);

  useEffect(() => {
    if (!playing) return;
    const s = step(cursor, lines);
    if (!s) return;
    const [nextCursor, delay] = s;
    const now = performance.now();
    // Keep to the schedule, but never rush to catch up after a stall. Re-running
    // the effect for the same cursor (Strict Mode) keeps the same due time.
    const target =
      scheduled.current?.from === cursor
        ? scheduled.current.at
        : Math.max((dueAt.current ?? now) + delay, now - 50);
    scheduled.current = { from: cursor, at: target };
    const t = setTimeout(() => {
      dueAt.current = target;
      setCursor(nextCursor);
    }, Math.max(0, target - now));
    return () => clearTimeout(t);
  }, [cursor, playing, lines]);

  // Follow the output, unless the reader has scrolled up to look at something.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body && stickToBottom.current && !reduced) body.scrollTop = body.scrollHeight;
  }, [cursor, reduced]);

  const onScroll = useCallback(() => {
    const body = bodyRef.current;
    if (body) stickToBottom.current = body.scrollHeight - body.scrollTop - body.clientHeight < 48;
  }, []);

  const replay = () => {
    stickToBottom.current = true;
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    dueAt.current = null;
    scheduled.current = null;
    setCursor(START);
    setStarted(true);
  };

  const skip = () => {
    stickToBottom.current = true;
    setCursor(END);
  };

  const shown = reduced ? END : cursor;
  const visible = lines.slice(0, Math.min(shown.i + 1, lines.length));
  const isFinished = reduced || done;

  return (
    <div ref={rootRef} className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950 shadow-[0_20px_50px_rgb(0,0,0,0.18)]">
      <div className="flex items-center justify-between gap-3 border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-neutral-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-neutral-700" />
            <span className="h-2.5 w-2.5 rounded-full bg-neutral-700" />
          </div>
          <span className="font-mono text-xs text-neutral-500">root@server</span>
        </div>
        {!reduced && (
          <div className="flex items-center gap-1">
            {!done && started && (
              <button
                type="button"
                onClick={skip}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
              >
                <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                Skip to end
              </button>
            )}
            <button
              type="button"
              onClick={replay}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Replay
            </button>
          </div>
        )}
      </div>

      {/* The animation is decoration for sighted readers; screen readers get the full text below. */}
      <div
        ref={bodyRef}
        onScroll={onScroll}
        aria-hidden="true"
        className="h-[26rem] overflow-y-auto px-4 py-4 font-mono text-[12.5px] leading-6 [scrollbar-color:#404040_transparent] [scrollbar-width:thin] sm:h-[30rem] sm:px-5 sm:text-[13px]"
      >
        {visible.map((line, idx) => {
          const current = !isFinished && idx === shown.i;
          if (current && shown.phase === 'pending') return null;
          const typing =
            current && (line.kind === 'command' || (line.kind === 'question' && shown.phase !== 'answered'));
          return <Line key={idx} line={line} cursor={current ? shown : undefined} caret={typing} />;
        })}
        {isFinished && (
          <div className="flex">
            <Mark className="text-neutral-500">$</Mark>
            {!reduced && <Caret />}
          </div>
        )}
      </div>
      <pre className="sr-only">{transcriptText(lines)}</pre>
    </div>
  );
}
