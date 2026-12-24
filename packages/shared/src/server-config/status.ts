// packages/shared/src/server-config/status.ts
// Turns an environment into the Server setup overview: which features are
// ready, which are half set up, and which are off. Never returns a secret's
// value, only a hint (first and last two characters).

import {
  CONFIG_FEATURES,
  CONFIG_VARS,
  type ConfigFeature,
  type ConfigLevel,
  type ConfigVar,
} from "./registry";

export type FeatureState = "ready" | "partial" | "off";

export interface VarStatus {
  name: string;
  need: ConfigVar["need"];
  source: ConfigVar["source"];
  secret: boolean;
  buildTime: boolean;
  set: boolean;
  /** Non-secret values in full; secrets as a hint like "ab…yz"; null when unset. */
  display: string | null;
  description: string;
  fallback?: string;
}

export interface FeatureStatus {
  id: ConfigFeature["id"];
  label: string;
  level: ConfigLevel;
  summary: string;
  whenOff: string;
  docs?: string;
  state: FeatureState;
  /** Required variables of this feature that are empty. */
  missing: string[];
  vars: VarStatus[];
}

export type Env = Record<string, string | undefined>;

export function secretHint(value: string): string {
  return value.length >= 12 ? `${value.slice(0, 2)}…${value.slice(-2)}` : "set";
}

function isSet(env: Env, name: string): boolean {
  return (env[name] ?? "").trim() !== "";
}

export function varStatus(v: ConfigVar, env: Env): VarStatus {
  const set = isSet(env, v.name) || (!!v.orSetting && isSet(env, v.orSetting));
  const value = (env[v.name] ?? "").trim();
  return {
    name: v.name,
    need: v.need,
    source: v.source,
    secret: v.secret,
    buildTime: !!v.buildTime,
    set,
    display: set
      ? !isSet(env, v.name)
        ? `via ${v.orSetting}`
        : v.noHint
          ? "set"
          : v.secret
            ? secretHint(value)
            : value
      : null,
    description: v.description,
    fallback: v.fallback,
  };
}

export function featureStatus(f: ConfigFeature, env: Env): FeatureStatus {
  const vars = CONFIG_VARS.filter((v) => v.feature === f.id).map((v) => varStatus(v, env));
  const required = vars.filter((v) => v.need === "required");
  const missing = required.filter((v) => !v.set).map((v) => v.name);
  let state: FeatureState;
  if (required.length === 0) {
    // Settings-only features (all values have defaults): "ready" once any is set.
    state = vars.some((v) => v.set) ? "ready" : "off";
  } else if (missing.length === 0) {
    state = "ready";
  } else {
    state = required.some((v) => v.set) ? "partial" : "off";
  }
  return {
    id: f.id,
    label: f.label,
    level: f.level,
    summary: f.summary,
    whenOff: f.whenOff,
    docs: f.docs,
    state,
    missing,
    vars,
  };
}

export function serverConfigStatus(env: Env): FeatureStatus[] {
  return CONFIG_FEATURES.map((f) => featureStatus(f, env));
}
