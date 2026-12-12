// The installer run that the /install page replays (InstallTerminal.tsx).
//
// Copied from the output of scripts/install/install.sh on a fresh Ubuntu
// server with 4 GB of memory. To update it, run the installer, paste its
// output here line by line, and keep the example values below: example.org
// domains, a documentation IP (203.0.113.0/24) and a made-up setup code.
// Never paste a real token, key or setup code.

export type TranscriptLine =
  /** What the admin types at the shell prompt. */
  | { kind: 'command'; text: string }
  /** Bold step heading, e.g. "Checking this server". `dim` is shown greyed after it. */
  | { kind: 'heading'; text: string; dim?: string }
  /** "✓" line. */
  | { kind: 'ok'; text: string }
  /** "·" line. */
  | { kind: 'info'; text: string }
  /** "!" line. */
  | { kind: 'warn'; text: string }
  /**
   * "?" line and the admin's answer. `hint` is the greyed default or [Y/n].
   * An empty answer means the admin pressed Enter. `secret` answers are
   * shown as dots (the real installer shows nothing while you paste).
   */
  | { kind: 'question'; text: string; hint?: string; answer: string; secret?: boolean }
  /** A long wait, replayed in a couple of seconds with a note saying how long it really takes. */
  | { kind: 'progress'; text: string; note: string }
  | { kind: 'blank' }
  /** The closing box: a title, label/value rows and the lines after them. */
  | {
      kind: 'summary';
      title: string;
      rows: { label: string; value: string; strong?: boolean }[][];
      notes: string[];
    };

export const INSTALL_COMMAND = 'curl -fsSL https://firstline.care/install.sh | sudo bash';

export const TRANSCRIPT: TranscriptLine[] = [
  { kind: 'command', text: INSTALL_COMMAND },
  { kind: 'blank' },
  { kind: 'heading', text: 'Firstline installer', dim: '0.1.0' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Checking this server' },
  { kind: 'ok', text: 'ubuntu 24.04, aarch64' },
  { kind: 'info', text: '2 CPU, 4 GB memory, 0 GB swap, 34 GB free disk' },
  { kind: 'warn', text: 'Under 8 GB of memory and no swap: building the web app can run out of memory.' },
  { kind: 'question', text: 'Add a 4 GB swap file?', hint: '[Y/n]', answer: 'y' },
  { kind: 'ok', text: '4 GB swap added' },
  { kind: 'info', text: 'installing jq' },
  { kind: 'ok', text: 'No Coolify yet: it will be installed first' },
  { kind: 'blank' },
  { kind: 'heading', text: 'A few questions' },
  { kind: 'question', text: 'Address for Firstline (e.g. emr.example.org):', answer: 'emr.example.org' },
  { kind: 'question', text: 'Address for file storage:', hint: '[storage.emr.example.org]', answer: '' },
  { kind: 'question', text: 'Your email (for the Coolify admin account):', answer: 'it@example.org' },
  { kind: 'blank' },
  { kind: 'info', text: 'Notifications. iPhone push only works on servers Firstline runs: Apple accepts' },
  { kind: 'info', text: "push only from the app's publisher. On your own server, staff get their notices" },
  { kind: 'info', text: 'through a staff Telegram bot instead (recommended).' },
  { kind: 'question', text: 'Set up the staff Telegram bot?', hint: '[Y/n]', answer: 'y' },
  { kind: 'info', text: 'In Telegram, message @BotFather, send /newbot, and paste the token here.' },
  { kind: 'question', text: 'Staff bot token (Enter to add it later):', answer: '0000000000:EXAMPLE-not-a-real-token', secret: true },
  { kind: 'question', text: 'Will patients or families message you through Telegram?', hint: '[y/N]', answer: '' },
  { kind: 'question', text: 'Send email (sign-up confirmations, password resets) through Resend?', hint: '[Y/n]', answer: 'y' },
  { kind: 'info', text: 'Get an API key at resend.com and verify your sending domain there.' },
  { kind: 'question', text: 'Resend API key (Enter to add it later):', answer: 're_EXAMPLE_not_real', secret: true },
  { kind: 'question', text: 'Send emails from:', hint: '[Firstline <no-reply@example.org>]', answer: '' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Checking DNS' },
  { kind: 'info', text: 'this server: 203.0.113.10' },
  { kind: 'ok', text: 'emr.example.org and storage.emr.example.org point here' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Installing Coolify' },
  { kind: 'progress', text: 'this takes a few minutes', note: 'about 3 minutes' },
  { kind: 'ok', text: 'Coolify installed (log: /root/coolify-install.log)' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Connecting to Coolify' },
  { kind: 'ok', text: 'Coolify API ready' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Creating Firstline in Coolify' },
  { kind: 'ok', text: "project 'Firstline'" },
  { kind: 'ok', text: "resource 'firstline' (web, database, storage, notifications)" },
  { kind: 'blank' },
  { kind: 'heading', text: 'Building and starting Firstline' },
  { kind: 'info', text: 'the first build takes 5-15 minutes' },
  { kind: 'info', text: 'queued' },
  { kind: 'progress', text: 'in_progress', note: 'about 10 minutes' },
  { kind: 'info', text: 'finished' },
  { kind: 'ok', text: 'built and started in 10 min' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Waiting for https://emr.example.org' },
  { kind: 'ok', text: 'online, with a certificate' },
  { kind: 'blank' },
  {
    kind: 'summary',
    title: 'Firstline is ready.',
    rows: [
      [
        { label: 'Open', value: 'https://emr.example.org/setup', strong: true },
        { label: 'Setup code', value: 'EXAMPLEcode4t9Kq', strong: true },
      ],
      [
        { label: 'Staff bot', value: 'on' },
        { label: 'Email', value: 'on' },
        { label: 'Patient bot', value: 'off' },
      ],
    ],
    notes: [
      'Saved to /root/firstline-install.txt (only root can read it).',
      "After signing in: Admin → Server setup shows every setting and what's missing.",
      'Coolify: http://203.0.113.10:8000. Give it a domain in Settings, then close port 8000.',
    ],
  },
];

/** Plain text of the whole run, for screen readers and reduced-motion users. */
export function transcriptText(lines: TranscriptLine[] = TRANSCRIPT): string {
  return lines
    .map((l) => {
      switch (l.kind) {
        case 'command':
          return `$ ${l.text}`;
        case 'heading':
          return l.dim ? `${l.text} ${l.dim}` : l.text;
        case 'ok':
          return `  ✓ ${l.text}`;
        case 'info':
          return `  · ${l.text}`;
        case 'warn':
          return `  ! ${l.text}`;
        case 'question':
          return `  ? ${l.text}${l.hint ? ` ${l.hint}` : ''} ${l.secret ? '(hidden)' : l.answer}`.trimEnd();
        case 'progress':
          return `  · ${l.text} (${l.note})`;
        case 'blank':
          return '';
        case 'summary':
          return [
            `  ${l.title}`,
            ...l.rows.flat().map((r) => `  ${r.label.padEnd(12)}${r.value}`),
            ...l.notes.map((n) => `  · ${n}`),
          ].join('\n');
      }
    })
    .join('\n');
}
