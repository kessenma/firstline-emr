'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and non-https pages: fall back to a hidden textarea.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** A shell command in a box with a copy button. */
export function CommandBox({ command, prompt = '$', className = '' }: { command: string; prompt?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onCopy = async () => {
    if (!(await copyText(command))) return;
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className={`flex items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-950 py-2 pl-4 pr-2 text-left font-mono text-[13px] text-neutral-50 sm:text-sm ${className}`}
    >
      <code className="min-w-0 flex-1 py-1.5 [overflow-wrap:anywhere]">
        <span className="select-none text-neutral-500">{prompt} </span>
        {command}
      </code>
      <button
        type="button"
        onClick={onCopy}
        className="flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-700 px-2.5 py-1.5 font-sans text-xs font-medium text-neutral-200 hover:bg-neutral-800"
        aria-label={copied ? 'Copied' : 'Copy command'}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
        <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Command copied' : ''}
      </span>
    </div>
  );
}
