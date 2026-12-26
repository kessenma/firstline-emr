'use client';

// Every setting a Firstline server reads, grouped by feature. Rendered from
// the shared registry (@firstline/shared/server-config), the same list the
// admin dashboard's Server setup section uses, so this page stays in step
// with the code without a copy.

import { useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ChevronDown, ExternalLink, Lock, RefreshCw } from 'lucide-react';
import {
  CONFIG_FEATURES,
  CONFIG_VARS,
  type ConfigFeature,
  type ConfigLevel,
  type ConfigSource,
  type ConfigVar,
} from '@firstline/shared/server-config';
import { DOCS_URL } from '@/lib/links';

const LEVELS: { level: ConfigLevel; title: string; note: string; dot: string }[] = [
  {
    level: 'required',
    title: 'Required',
    note: 'The installer fills in almost all of these. The patient bot is the one you bring: it asks for the token and reads the name.',
    dot: 'bg-neutral-900',
  },
  {
    level: 'recommended',
    title: 'Recommended',
    note: 'The installer asks for these. Skip them if you like and add them later in Coolify.',
    dot: 'bg-amber-500',
  },
  {
    level: 'optional',
    title: 'Optional',
    note: 'Add them in Coolify when you need them.',
    dot: 'bg-neutral-400',
  },
];

const SOURCES: Record<ConfigSource, { label: string; className: string }> = {
  generated: { label: 'generated for you', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  domain: { label: 'from your domain', className: 'border-sky-200 bg-sky-50 text-sky-800' },
  fixed: { label: 'default', className: 'border-neutral-200 bg-neutral-100 text-neutral-700' },
  you: { label: 'you add it', className: 'border-amber-300 bg-amber-50 text-amber-900' },
};

const SOURCE_ORDER: ConfigSource[] = ['generated', 'domain', 'fixed', 'you'];

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function SourceBadge({ source, count }: { source: ConfigSource; count?: number }) {
  const s = SOURCES[source];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${s.className}`}>
      {s.label}
      {count !== undefined && <span className="opacity-70">{count}</span>}
    </span>
  );
}

function VarRow({ v }: { v: ConfigVar }) {
  return (
    <li className="flex flex-col gap-1.5 border-t border-border/70 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <code className="[overflow-wrap:anywhere] font-mono text-[13px] font-semibold text-foreground">{v.name}</code>
        {v.secret && (
          <span className="inline-flex items-center text-muted-foreground" title="Secret">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">Secret</span>
          </span>
        )}
        <SourceBadge source={v.source} />
        {v.need === 'optional' && <span className="text-xs text-muted-foreground">optional</span>}
      </div>
      <p className="max-w-xl text-sm text-foreground/80">{v.description}</p>
      {(v.example || v.fallback || v.buildTime) && (
        <div className="flex flex-col gap-1 text-xs text-muted-foreground">
          {v.example && (
            <span className="[overflow-wrap:anywhere]">
              Example: <code className="font-mono text-foreground/80">{v.example}</code>
            </span>
          )}
          {v.fallback && <span>If empty: {v.fallback}</span>}
          {v.buildTime && (
            <span className="inline-flex items-center gap-1">
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Needs a redeploy to change
            </span>
          )}
        </div>
      )}
    </li>
  );
}

function FeatureCard({
  feature,
  vars,
  allCount,
  open,
  onToggle,
  onlyYours,
}: {
  feature: ConfigFeature;
  vars: ConfigVar[];
  allCount: number;
  open: boolean;
  onToggle: () => void;
  onlyYours: boolean;
}) {
  const yourVars = vars.filter((v) => v.source === 'you');
  const yours = yourVars.length;
  // "can add" when every one of them is optional (e.g. the storage quota under Required).
  const youAdd = `${yours} you ${yourVars.some((v) => v.need === 'required') ? 'add' : 'can add'}`;
  const panelId = `settings-${feature.id}`;
  const counts = onlyYours
    ? youAdd
    : yours > 0
      ? `${plural(allCount, 'setting', 'settings')}, ${youAdd}`
      : plural(allCount, 'setting', 'settings');

  return (
    <div className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-start gap-3 rounded-xl p-4 text-left hover:bg-muted/40 sm:p-5"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <h4 className="text-base font-semibold text-foreground">{feature.label}</h4>
            <span className="text-xs text-muted-foreground">{counts}</span>
          </div>
          <p className="max-w-xl text-sm text-muted-foreground">{feature.summary}</p>
          <p className="max-w-xl self-start rounded-md bg-muted px-2 py-1 text-xs text-foreground/75">
            <span className="font-medium text-foreground/90">When off:</span> {feature.whenOff}
          </p>
        </div>
        <ChevronDown
          className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            key="panel"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-1 px-4 pb-4 sm:px-5">
              <ul className="flex flex-col">
                {vars.map((v) => (
                  <VarRow key={v.name} v={v} />
                ))}
              </ul>
              {feature.docs && (
                <a
                  href={`${DOCS_URL}${feature.docs}`}
                  className="mt-1 inline-flex items-center gap-1 self-start text-sm font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
                >
                  {feature.label} in the docs
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function SettingsExplorer() {
  const [onlyYours, setOnlyYours] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const byFeature = useMemo(() => {
    const m = new Map<string, ConfigVar[]>();
    for (const v of CONFIG_VARS) m.set(v.feature, [...(m.get(v.feature) ?? []), v]);
    return m;
  }, []);

  const sourceCounts = useMemo(() => {
    const c: Record<ConfigSource, number> = { generated: 0, domain: 0, fixed: 0, you: 0 };
    for (const v of CONFIG_VARS) c[v.source] += 1;
    return c;
  }, []);

  const visible = useMemo(
    () =>
      CONFIG_FEATURES.map((f) => {
        const all = byFeature.get(f.id) ?? [];
        return { feature: f, all, vars: onlyYours ? all.filter((v) => v.source === 'you') : all };
      }).filter((x) => x.vars.length > 0),
    [byFeature, onlyYours],
  );

  const allOpen = visible.length > 0 && visible.every((x) => open.has(x.feature.id));

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const setFilter = (on: boolean) => {
    setOnlyYours(on);
    // Filtering is for reading the list, so open what's left.
    if (on) setOpen(new Set(CONFIG_FEATURES.map((f) => f.id)));
    else setOpen(new Set());
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{plural(CONFIG_VARS.length, 'setting', 'settings')}:</span>
            {SOURCE_ORDER.map((s) => (
              <SourceBadge key={s} source={s} count={sourceCounts[s]} />
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={onlyYours}
              onClick={() => setFilter(!onlyYours)}
              className="flex items-center gap-3 text-sm font-medium text-foreground"
            >
              <span
                className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${onlyYours ? 'bg-primary' : 'bg-neutral-300'}`}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${onlyYours ? 'left-[1.125rem]' : 'left-0.5'}`}
                />
              </span>
              Show only what I have to add
            </button>
            <button
              type="button"
              onClick={() => setOpen(allOpen ? new Set() : new Set(visible.map((x) => x.feature.id)))}
              className="-mx-2 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {allOpen ? 'Collapse all' : 'Expand all'}
            </button>
          </div>
        </div>

        {LEVELS.map(({ level, title, note, dot }) => {
          const items = visible.filter((x) => x.feature.level === level);
          return (
            <section key={level} className="flex flex-col gap-3" aria-labelledby={`level-${level}`}>
              <div className="flex flex-col gap-1">
                <h3 id={`level-${level}`} className="flex items-center gap-2 text-xl font-bold text-foreground">
                  <span className={`h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden="true" />
                  {title}
                </h3>
                <p className="max-w-xl text-base text-muted-foreground">{note}</p>
              </div>
              {items.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
                  Nothing to add here.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {items.map(({ feature, vars, all }) => (
                    <FeatureCard
                      key={feature.id}
                      feature={feature}
                      vars={vars}
                      allCount={all.length}
                      open={open.has(feature.id)}
                      onToggle={() => toggle(feature.id)}
                      onlyYours={onlyYours}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </MotionConfig>
  );
}
