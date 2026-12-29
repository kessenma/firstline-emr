// packages/shared/src/agent-prompts/values.ts
//
// The values a prompt for an AI agent can carry, read from the web app's env
// (docs/features/agent-setup/plan.md, D2). Only these five keys are read, none of
// them secret. Anything that doesn't look like a public address is left out, and
// the prompt then asks the admin for it instead.

import { coolifyLinks, coolifyResourcePath } from "../server-config/coolify";

/** The only env keys the prompts read (plan D2). Nothing else is passed in. */
export const AGENT_PROMPT_ENV_KEYS = [
  "PUBLIC_URL",
  "OBJECT_STORAGE_ENDPOINT",
  "PUBLIC_POWERSYNC_URL",
  "FIRSTLINE_COOLIFY_URL",
  "FIRSTLINE_COOLIFY_RESOURCE_PATH",
] as const;

export type AgentPromptEnvKey = (typeof AGENT_PROMPT_ENV_KEYS)[number];

export interface AgentPromptValues {
  /** The Firstline resource's UUID in Coolify (last part of FIRSTLINE_COOLIFY_RESOURCE_PATH). */
  resourceUuid: string | null;
  /** Coolify's own address, for the admin's CLI context. */
  coolify: string | null;
  /** Firstline's address, e.g. https://emr.example.org (no port, no path). */
  web: string | null;
  /** File storage's public address. */
  storage: string | null;
  /** Offline sync's address; null while sync is off. */
  sync: string | null;
}

export const NO_AGENT_PROMPT_VALUES: AgentPromptValues = {
  resourceUuid: null,
  coolify: null,
  web: null,
  storage: null,
  sync: null,
};

const HOST = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
const IPV4 = /^\d+\.\d+\.\d+\.\d+$/;

/**
 * A public web address as Coolify would route it: scheme and domain name only. Null for an
 * internal name (`rustfs-server`), an IP address, an address with a port, or anything odd: a
 * prompt must not tell an agent to put such a thing in a domain list.
 */
export function publicOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!HOST.test(host) || IPV4.test(host)) return null;
  return `${url.protocol}//${host}`;
}

/** The host part of an origin from publicOrigin. */
export function hostOf(origin: string): string {
  return origin.replace(/^https?:\/\//, "");
}

/** Reads the prompt values from env. Takes the whole env but looks only at AGENT_PROMPT_ENV_KEYS. */
export function agentPromptValues(env: Record<string, string | undefined>): AgentPromptValues {
  const pick: Record<AgentPromptEnvKey, string | undefined> = {
    PUBLIC_URL: env.PUBLIC_URL,
    OBJECT_STORAGE_ENDPOINT: env.OBJECT_STORAGE_ENDPOINT,
    PUBLIC_POWERSYNC_URL: env.PUBLIC_POWERSYNC_URL,
    FIRSTLINE_COOLIFY_URL: env.FIRSTLINE_COOLIFY_URL,
    FIRSTLINE_COOLIFY_RESOURCE_PATH: env.FIRSTLINE_COOLIFY_RESOURCE_PATH,
  };
  return {
    resourceUuid: coolifyResourcePath(pick.FIRSTLINE_COOLIFY_RESOURCE_PATH)?.resourceUuid ?? null,
    coolify: coolifyLinks(pick)?.dashboard ?? null,
    web: publicOrigin(pick.PUBLIC_URL),
    storage: publicOrigin(pick.OBJECT_STORAGE_ENDPOINT),
    sync: publicOrigin(pick.PUBLIC_POWERSYNC_URL),
  };
}
