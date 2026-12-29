// firstline.care/install: how to run Firstline on your own server.
// Copy rule for this page: short, plain sentences that say what happens.

import { BellOff, BookOpen, Bot, FileCode2 } from 'lucide-react';
import { DOCS_URL, GITHUB_URL } from '@/lib/links';
import { CommandBox } from './CommandBox';
import { InstallTerminal } from './InstallTerminal';
import { SettingsExplorer } from './SettingsExplorer';
import { INSTALL_COMMAND } from './transcript';

const SCRIPT_SOURCE_URL = `${GITHUB_URL}/blob/main/scripts/install/install.sh`;
const SELF_HOSTING_DOCS_URL = `${DOCS_URL}/self-hosting/getting-started/`;

const STEPS: { title: string; points: React.ReactNode[] }[] = [
  {
    title: 'What you need',
    points: [
      <>
        A server the internet can reach, with 4 GB of memory or more: a cloud server from Hetzner, AWS,
        DigitalOcean or similar. A computer on a home internet connection usually won&apos;t work. Ubuntu LTS is
        tested.
      </>,
      <>
        A domain with two A records pointing at the server&apos;s IP address, e.g. <Mono>emr.example.org</Mono>{' '}
        and <Mono>storage.emr.example.org</Mono>. Not sure of the IP? Run the command with{' '}
        <Mono>--check-only</Mono> first: it shows the IP and the records to add.
      </>,
      <>
        An active Telegram account and a new bot from <Mono>@BotFather</Mono> for patients. A second bot for
        staff is recommended.
      </>,
      'About 15 minutes. Most of it is the first build.',
    ],
  },
  {
    title: 'Run the command',
    points: [
      'SSH in and run it as root.',
      'It asks for your domain and your patient Telegram bot, then offers a staff bot and email.',
      'Already running Coolify? It uses it and only adds a Firstline project. Nothing else changes.',
      'No Coolify yet? It installs it, then stops until you log in to Coolify and choose your own password.',
    ],
  },
  {
    title: 'Open /setup',
    points: [
      <>
        Go to <Mono>https://your-domain/setup</Mono>.
      </>,
      <>
        Enter the setup code the installer printed. It is also saved in <Mono>/root/firstline-install.txt</Mono>.
      </>,
      'Create the first admin account. A checklist of the steps that are left opens with it.',
    ],
  },
];

function Mono({ children }: { children: React.ReactNode }) {
  return <code className="[overflow-wrap:anywhere] rounded bg-muted px-1 py-0.5 font-mono text-[0.875em] text-foreground">{children}</code>;
}

function SectionHeading({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2
      id={id}
      className="bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text text-3xl font-semibold tracking-[-0.02em] text-transparent sm:text-4xl"
    >
      {children}
    </h2>
  );
}

function TextLink({ href, children, external }: { href: string; children: React.ReactNode; external?: boolean }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {children}
    </a>
  );
}

export function InstallPageView() {
  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[720px] -translate-x-1/2 rounded-full bg-primary/5 blur-[100px]" />

      {/* Hero */}
      <section className="relative mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 pb-12 pt-28 text-center sm:px-6 sm:pt-36">
        <div className="flex flex-col gap-4">
          <h1 className="bg-gradient-to-r from-foreground to-foreground/70 bg-clip-text text-4xl font-semibold tracking-[-0.02em] text-transparent sm:text-5xl sm:tracking-tight md:text-6xl">
            Run Firstline on your own server
          </h1>
          <p className="text-lg text-muted-foreground sm:text-xl">
            One command on a server with Coolify, or a fresh Ubuntu server.
          </p>
        </div>

        <CommandBox command={INSTALL_COMMAND} className="w-full max-w-2xl" />

        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <TextLink href={SCRIPT_SOURCE_URL} external>
            <FileCode2 className="h-4 w-4" aria-hidden="true" />
            Read the script first
          </TextLink>
          <TextLink href={SELF_HOSTING_DOCS_URL}>
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Self-hosting docs
          </TextLink>
        </div>

        <details className="group w-full max-w-2xl text-left">
          <summary className="cursor-pointer list-none text-center text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            Prefer to download it and read it before running?
          </summary>
          <div className="mt-3 flex flex-col gap-2">
            <CommandBox command="curl -fsSLO https://firstline.care/install.sh" />
            <CommandBox command="less install.sh" />
            <CommandBox command="sudo bash install.sh" />
            <p className="text-center text-xs text-muted-foreground">
              Checksum: <a href="/install.sh.sha256" className="text-xs text-muted-foreground underline underline-offset-4">install.sh.sha256</a>
            </p>
          </div>
        </details>
      </section>

      {/* What it looks like */}
      <section className="relative mx-auto flex max-w-3xl flex-col gap-3 px-4 pb-20 sm:px-6" aria-label="Example installer run">
        <InstallTerminal />
        <p className="text-center text-sm text-muted-foreground">
          What the installer prints on a fresh 4 GB server. The waits are shortened.
        </p>
      </section>

      {/* Steps */}
      <section className="relative mx-auto flex max-w-5xl flex-col gap-8 px-4 pb-16 sm:px-6">
        <SectionHeading>Three steps</SectionHeading>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                  {i + 1}
                </span>
                <h3 className="text-xl font-bold text-foreground">{step.title}</h3>
              </div>
              <ul className="flex flex-col gap-2.5">
                {step.points.map((p, j) => (
                  <li key={j} className="flex gap-2.5 text-sm leading-relaxed text-foreground/80">
                    <span className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden="true" />
                    <span className="min-w-0">{p}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>

        <div className="flex max-w-xl gap-3 rounded-xl border border-border bg-muted/50 p-4 sm:p-5">
          <BellOff className="mt-1 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <p className="text-base leading-relaxed text-foreground/80">
            Apple accepts pushes to the App Store app only when they are signed with the publisher&apos;s key, which
            stays on Firstline&apos;s own servers, so your server can&apos;t push to it. On your own server, staff
            get their notices through a staff Telegram bot instead. The installer offers to set one up.
          </p>
        </div>

        <div className="flex max-w-xl flex-col gap-2">
          <h3 className="text-xl font-bold text-foreground">Set it up with an AI agent</h3>
          <p className="text-base leading-relaxed text-foreground/80">
            After the install, the AI agent you already use can check the server, turn on offline sync or update
            Firstline through the Coolify CLI. Each task is a short prompt that asks before it changes anything.
          </p>
          <TextLink href="/install/agent/">
            <Bot className="h-4 w-4" aria-hidden="true" />
            Prompts for an AI agent
          </TextLink>
        </div>

        <p className="max-w-xl text-base text-muted-foreground">
          Firstline is pre-production software and hasn&apos;t had an independent security audit. Read{' '}
          <a href={`${DOCS_URL}/leadership/status-and-limits/`} className="text-foreground underline underline-offset-4">
            Status and limits
          </a>{' '}
          before you use it with real patient data.
        </p>
      </section>

      {/* Settings */}
      <section className="relative mx-auto flex max-w-5xl flex-col gap-6 px-4 pb-24 sm:px-6" aria-labelledby="settings">
        <div className="flex flex-col gap-4">
          <SectionHeading id="settings">Every setting, and who fills it in</SectionHeading>
          <ul className="flex max-w-xl flex-col gap-2 text-base text-foreground/80">
            <li>
              <span className="font-semibold text-foreground">Required:</span> the installer fills in all of it, except
              the patient Telegram bot. You create that bot in Telegram and paste its token.
            </li>
            <li>
              <span className="font-semibold text-foreground">Recommended:</span> the staff Telegram bot and email. The
              installer asks for both.
            </li>
            <li>
              <span className="font-semibold text-foreground">Optional:</span> add them in Coolify when you need them.
            </li>
            <li>
              After install, Admin → Server setup in Firstline shows what is set and what is missing. Change server
              settings in Coolify and redeploy; day-to-day settings are in the admin dashboard.
            </li>
          </ul>
          <p className="max-w-xl text-base text-muted-foreground">
            This list is read from the same file as Firstline&apos;s Server setup page, so it matches the code.
          </p>
        </div>
        <SettingsExplorer />
        <p className="max-w-xl text-base text-muted-foreground">
          Rather set it up by hand? The{' '}
          <a href={SELF_HOSTING_DOCS_URL} className="text-foreground underline underline-offset-4">
            self-hosting docs
          </a>{' '}
          cover each step without the installer.
        </p>
      </section>
    </div>
  );
}
