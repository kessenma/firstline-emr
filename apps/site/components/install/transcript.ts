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
  /** The red "log in to Coolify now" box: a title, text lines and label/value rows. */
  | { kind: 'alert'; title: string; lines: string[]; rows: { label: string; value: string; note?: string }[] }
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
  { kind: 'heading', text: 'Firstline installer', dim: '0.2.0' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Checking this server' },
  { kind: 'ok', text: 'ubuntu 24.04, aarch64' },
  { kind: 'info', text: '2 CPU, 4 GB memory, 0 GB swap, 34 GB free disk' },
  { kind: 'warn', text: 'Under 8 GB of memory and no swap: building the web app can run out of memory.' },
  { kind: 'question', text: 'Add a 4 GB swap file?', hint: '[Y/n]', answer: 'y' },
  { kind: 'ok', text: '4 GB swap added' },
  { kind: 'info', text: 'installing jq' },
  { kind: 'ok', text: 'public IP address: 203.0.113.10' },
  { kind: 'ok', text: "No Docker yet: the current Docker Engine from Docker's official packages will be installed" },
  { kind: 'ok', text: 'No Coolify yet: Coolify 4.7.10 will be installed (the version Firstline is tested with)' },
  { kind: 'blank' },
  { kind: 'heading', text: 'A few questions' },
  { kind: 'info', text: 'You need two addresses (domain names) with A records pointing at 203.0.113.10.' },
  { kind: 'question', text: 'Address for Firstline (e.g. emr.example.org):', answer: 'emr.example.org' },
  { kind: 'question', text: 'Address for file storage:', hint: '[storage.emr.example.org]', answer: '' },
  { kind: 'question', text: 'Your email (for the Coolify admin account):', answer: 'it@example.org' },
  { kind: 'blank' },
  { kind: 'info', text: 'Patient Telegram bot. Patients and families message your care team through it,' },
  { kind: 'info', text: 'so Firstline needs one. In Telegram, message @BotFather, send /newbot, and paste' },
  { kind: 'info', text: 'the token here. Its name is read from Telegram.' },
  { kind: 'question', text: 'Patient bot token (Enter to add it later):', answer: '0000000000:EXAMPLE-not-a-real-token', secret: true },
  { kind: 'ok', text: 'Patient bot: @ExampleClinicBot' },
  { kind: 'blank' },
  { kind: 'info', text: 'Staff notifications. Staff can get their notices two ways; each is off unless you' },
  { kind: 'info', text: 'say yes, and you can change both later in the admin dashboard:' },
  { kind: 'info', text: '  - a staff Telegram bot (recommended). Make it a second bot, not the patient bot.' },
  { kind: 'info', text: "  - iPhone push through Firstline's push gateway at push.firstline.care, which signs" },
  { kind: 'info', text: '    notices for Apple. Your server registers itself with it on first start.' },
  { kind: 'question', text: 'Set up the staff Telegram bot?', hint: '[Y/n]', answer: 'y' },
  { kind: 'question', text: 'Staff bot token (Enter to add it later):', answer: '1111111111:EXAMPLE-not-a-real-token', secret: true },
  { kind: 'ok', text: 'Staff bot: @ExampleClinicStaffBot' },
  { kind: 'info', text: "With iPhone push on, this leaves your server for each notice: the phone's device" },
  { kind: 'info', text: "token, the notice text at your privacy level (by default only what happened, no" },
  { kind: 'info', text: "patient name or message text) and, for calls, the caller's name. It goes to" },
  { kind: 'info', text: "Firstline's push gateway, then to Apple. The gateway keeps no copy of it." },
  { kind: 'question', text: 'Turn on iPhone push?', hint: '[y/N]', answer: 'y' },
  { kind: 'blank' },
  { kind: 'question', text: 'Send email (sign-up confirmations, password resets) through Resend?', hint: '[Y/n]', answer: 'y' },
  { kind: 'info', text: 'Get an API key at resend.com and verify your sending domain there.' },
  { kind: 'question', text: 'Resend API key (Enter to add it later):', answer: 're_EXAMPLE_not_real', secret: true },
  { kind: 'question', text: 'Send emails from:', hint: '[Firstline <no-reply@example.org>]', answer: '' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Checking DNS' },
  { kind: 'info', text: 'this server: 203.0.113.10' },
  { kind: 'ok', text: 'emr.example.org and storage.emr.example.org point here' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Installing Docker' },
  { kind: 'info', text: "from Docker's official packages" },
  { kind: 'ok', text: 'Docker Engine 29.10.2, Compose 5.8.1' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Installing Coolify 4.7.10' },
  { kind: 'progress', text: 'this takes a few minutes', note: 'about 2 minutes' },
  { kind: 'ok', text: 'Coolify 4.7.10 installed (log: /root/coolify-install.log)' },
  { kind: 'info', text: 'Coolify updates itself every night by default; change that in Coolify → Settings → Update.' },
  {
    kind: 'alert',
    title: 'STOP. LOG IN TO COOLIFY NOW, BEFORE ANYTHING ELSE.',
    lines: [
      'Coolify controls this whole server: Firstline, its database and every',
      'patient record. Right now its only password is the one on this screen,',
      'and its login page is open to the internet over plain HTTP.',
      'Log in now and choose your own password. Do not skip this.',
    ],
    rows: [
      { label: 'Open', value: 'http://203.0.113.10:8000' },
      { label: 'Email', value: 'it@example.org' },
      { label: 'Password', value: 'EXAMPLEpw7Qz-Fl9', note: 'works once: Coolify makes you choose a new one' },
    ],
  },
  { kind: 'progress', text: "Waiting until you've logged in and set your own password", note: 'until you do' },
  { kind: 'ok', text: 'Logged in to Coolify, with your own password. Thank you.' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Connecting to Coolify' },
  { kind: 'ok', text: 'Coolify API ready' },
  { kind: 'blank' },
  { kind: 'heading', text: 'Creating Firstline in Coolify' },
  { kind: 'ok', text: "project 'Firstline'" },
  { kind: 'ok', text: "resource 'firstline' (web, database, storage, telegram-bots)" },
  { kind: 'blank' },
  { kind: 'heading', text: 'Building and starting Firstline' },
  { kind: 'info', text: 'the first build takes 5-15 minutes' },
  { kind: 'info', text: 'queued' },
  { kind: 'progress', text: 'in_progress', note: 'about 3 minutes' },
  { kind: 'info', text: 'finished' },
  { kind: 'ok', text: 'built and started in 3 min' },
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
        { label: 'Patient bot', value: 'on (@ExampleClinicBot)' },
        { label: 'Staff bot', value: 'on (@ExampleClinicStaffBot)' },
        { label: 'iPhone push', value: 'on (registers with push.firstline.care on first start)' },
        { label: 'Email', value: 'on' },
      ],
    ],
    notes: [
      'Saved to /root/firstline-install.txt (only root can read it).',
      "Changing settings later: Admin → Server setup in Firstline lists every setting, what's set and what's missing.",
      'Day-to-day settings (staff accounts, sign-in rules, the staff bot) are in the admin dashboard.',
      'Server settings live in Coolify: Firstline → firstline → Environment Variables. Change a value, then Redeploy.',
      'Coolify: http://203.0.113.10:8000. Next: give it a domain in Settings, then close port 8000.',
      'Next: after you sign in, the admin dashboard opens with a checklist of the steps that are left.',
      'If something goes wrong later, run the same command with --doctor.',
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
        case 'alert':
          return [
            `  ${l.title}`,
            ...l.lines.map((t) => `  ${t}`),
            ...l.rows.map((r) => `    ${r.label.padEnd(10)}${r.value}${r.note ? `   (${r.note})` : ''}`),
          ].join('\n');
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
