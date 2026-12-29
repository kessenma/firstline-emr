// firstline.care/install/agent: prompts an admin hands to their own AI agent, so it does the
// Coolify work through the Coolify CLI (docs/features/agent-setup/plan.md).
// Copy rule for this page: short, plain sentences that say what happens. No promises.

import { Bot, FileText, KeyRound, ShieldCheck, Ban } from 'lucide-react';
import { AGENT_DOCS_PAGE, AGENT_PROMPT_CLI_VERSION, AGENT_TASKS } from '@firstline/shared/agent-prompts';
import { DOCS_URL, SITE_URL } from '@/lib/links';
import { CommandBox } from './CommandBox';

const CLI_URL = 'https://github.com/coollabsio/coolify-cli';

function Mono({ children }: { children: React.ReactNode }) {
  return <code className="[overflow-wrap:anywhere] rounded bg-muted px-1 py-0.5 font-mono text-[0.875em] text-foreground">{children}</code>;
}

function SectionHeading({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="text-2xl font-semibold tracking-[-0.02em] text-foreground sm:text-3xl">
      {children}
    </h2>
  );
}

function Bullets({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((p, i) => (
        <li key={i} className="flex gap-2.5 text-base leading-relaxed text-foreground/80">
          <span className="mt-[0.65em] h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden="true" />
          <span className="min-w-0">{p}</span>
        </li>
      ))}
    </ul>
  );
}

export function AgentPageView() {
  return (
    <div className="relative mx-auto flex max-w-3xl flex-col gap-14 px-4 pb-24 pt-28 sm:px-6 sm:pt-36">
      <section className="flex flex-col gap-4">
        <h1 className="text-4xl font-semibold tracking-[-0.02em] text-foreground sm:text-5xl">
          Set up Firstline with an AI agent
        </h1>
        <p className="text-lg text-muted-foreground">
          If you already use an AI agent that runs commands on your computer, such as Claude Code or Codex, it can do
          some of the Coolify work for a Firstline server through the Coolify CLI. Each task below is a short prompt.
          Read it, hand it to your agent, and it asks you before it changes anything.
        </p>
        <p className="text-base text-muted-foreground">
          In Firstline, <span className="text-foreground">Admin → Server Setup → AI agent</span> copies the same
          prompts with your server&apos;s address and Coolify resource already filled in. The copies here ask you for
          them instead.
        </p>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="tasks">
        <SectionHeading id="tasks">The tasks</SectionHeading>
        <ol className="flex flex-col gap-4">
          {AGENT_TASKS.map((task) => {
            const url = `${SITE_URL}/install/agent/${task.id}.md`;
            return (
              <li key={task.id} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <div className="flex flex-col gap-1">
                  <h3 className="text-lg font-semibold text-foreground">{task.title}</h3>
                  <p className="text-sm text-muted-foreground">{task.summary}</p>
                </div>
                <CommandBox prompt="›" command={`Read ${url} and follow it.`} />
                <a
                  href={`/install/agent/${task.id}.md`}
                  className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Read the prompt ({task.id}.md, version {task.version})
                </a>
              </li>
            );
          })}
        </ol>
        <p className="text-sm text-muted-foreground">
          Start with <span className="text-foreground">Check the server</span>: it only reads. The prompts describe
          the quick install as it is on Firstline&apos;s <Mono>main</Mono> branch. Their commands were checked against
          Coolify CLI {AGENT_PROMPT_CLI_VERSION}.
        </p>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="setup">
        <div className="flex items-center gap-3">
          <KeyRound className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <SectionHeading id="setup">Before you start: the CLI and a token</SectionHeading>
        </div>
        <ol className="flex flex-col gap-4 text-base leading-relaxed text-foreground/80">
          <li className="flex flex-col gap-2">
            <span>
              <span className="font-semibold text-foreground">1. Install the Coolify CLI</span> on your own computer
              (other ways in its{' '}
              <a href={CLI_URL} className="text-foreground underline underline-offset-4" target="_blank" rel="noopener noreferrer">
                README
              </a>
              ):
            </span>
            <CommandBox command="brew install coollabsio/coolify-cli/coolify-cli" />
          </li>
          <li>
            <span className="font-semibold text-foreground">2. Turn on Coolify&apos;s API.</span> It is off after the
            quick install, unless you said yes to its last question or ran it with <Mono>--agent</Mono>. In Coolify:{' '}
            <Mono>Settings → Advanced → API</Mono>.
          </li>
          <li>
            <span className="font-semibold text-foreground">3. Make a token.</span> In Coolify:{' '}
            <Mono>Keys &amp; Tokens → API tokens</Mono>, with the permissions <Mono>read</Mono>, <Mono>write</Mono> and{' '}
            <Mono>deploy</Mono>. Never <Mono>root</Mono> or <Mono>read:sensitive</Mono>: without those, the token
            can&apos;t read passwords and keys, even if an agent tries.
          </li>
          <li className="flex flex-col gap-2">
            <span>
              <span className="font-semibold text-foreground">4. Add it to the CLI yourself</span>, not through the
              agent:
            </span>
            <CommandBox command="coolify context add <name> <coolify address> <token>" />
          </li>
        </ol>
        <p className="rounded-xl border border-border bg-muted/50 p-4 text-base leading-relaxed text-foreground/80">
          The token reaches every resource in your Coolify team, not only Firstline: Coolify can&apos;t limit it to
          one project. That&apos;s why each prompt names the one resource it may touch. Delete the token in Coolify
          when you no longer need it.
        </p>
        <p className="text-base text-muted-foreground">
          Step by step, with the risks:{' '}
          <a href={AGENT_DOCS_PAGE} className="text-foreground underline underline-offset-4">
            Using an AI agent
          </a>{' '}
          in the docs.
        </p>
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="rules">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <SectionHeading id="rules">What every prompt tells the agent</SectionHeading>
        </div>
        <Bullets
          items={[
            <>
              Use only <Mono>coolify</Mono>, <Mono>dig</Mono>, <Mono>curl</Mono> and <Mono>jq</Mono>. No ssh, no
              docker, no SQL.
            </>,
            'Touch only the Firstline resource named by its UUID.',
            'Never read, ask for or set a password, token or key.',
            'Never delete, stop or roll back anything.',
            'Show the exact command and ask before each change and before a redeploy.',
            'Stop and show you the output when something doesn’t match.',
            <>
              End with checks anyone can run with <Mono>curl</Mono>, not only &quot;the CLI said ok&quot;.
            </>,
          ]}
        />
      </section>

      <section className="flex flex-col gap-5" aria-labelledby="cant">
        <div className="flex items-center gap-3">
          <Ban className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <SectionHeading id="cant">What an agent can&apos;t do here</SectionHeading>
        </div>
        <Bullets
          items={[
            'Anything that needs a secret: Telegram bot tokens, email passwords, API keys. Add those in Coolify yourself.',
            'The first Coolify login, and Firstline’s first admin account (/setup).',
            'Coolify’s own domain, and the server’s firewall. The installer does those.',
          ]}
        />
        <p className="text-base text-muted-foreground">
          Agents make mistakes. Read a prompt before you hand it over, take a backup before a change, and keep the
          by-hand steps in the{' '}
          <a href={`${DOCS_URL}/self-hosting/running-your-server/`} className="text-foreground underline underline-offset-4">
            self-hosting docs
          </a>{' '}
          in mind: they cover the same tasks in Coolify&apos;s web UI.
        </p>
      </section>

      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Bot className="h-4 w-4" aria-hidden="true" />
        Firstline never holds a Coolify token, and no agent runs inside Firstline.
      </p>
    </div>
  );
}
