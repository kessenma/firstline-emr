import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  AGENT_DOCS_PAGE,
  AGENT_PROMPT_CLI_VERSION,
  AGENT_PROMPT_ENV_KEYS,
  AGENT_TASKS,
  agentPrompt,
  agentPromptValues,
  agentPromptsFor,
  publicOrigin,
  type AgentPromptValues,
} from "./index";
import { coolifyResourcePath } from "../server-config/coolify";
import { DOCS_LINKS } from "./sections";

const PATH = "/project/p1abc/environment/production/application/res0uuid123";

/** A quick install's env as Coolify gives it to the web app (made-up values). */
const QUICK_INSTALL_ENV: Record<string, string> = {
  PUBLIC_URL: "https://emr.example.org",
  OBJECT_STORAGE_ENDPOINT: "storage.emr.example.org",
  PUBLIC_POWERSYNC_URL: "",
  FIRSTLINE_COOLIFY_URL: "https://coolify.example.org",
  FIRSTLINE_COOLIFY_RESOURCE_PATH: PATH,
};

const filled = agentPromptValues(QUICK_INSTALL_ENV);

describe("agentPromptValues", () => {
  test("a quick install: UUID, Coolify, Firstline and storage; sync off", () => {
    expect(filled).toEqual({
      resourceUuid: "res0uuid123",
      coolify: "https://coolify.example.org",
      web: "https://emr.example.org",
      storage: "https://storage.emr.example.org",
      sync: null,
    });
  });

  test("reads only the five keys of plan D2", () => {
    const read = new Set<string>();
    const env = new Proxy({ ...QUICK_INSTALL_ENV, DATABASE_URL: "postgres://x" } as Record<string, string>, {
      get(target, key) {
        if (typeof key === "string") read.add(key);
        return target[key as string];
      },
    });
    agentPromptValues(env);
    expect([...read].sort()).toEqual([...AGENT_PROMPT_ENV_KEYS].sort());
  });

  test("an internal storage address or no resource path leaves those out", () => {
    const v = agentPromptValues({
      PUBLIC_URL: "https://emr.example.org/",
      OBJECT_STORAGE_ENDPOINT: "http://rustfs-server:9100",
      FIRSTLINE_COOLIFY_RESOURCE_PATH: "/project/x/../../etc",
    });
    expect(v).toEqual({ resourceUuid: null, coolify: null, web: "https://emr.example.org", storage: null, sync: null });
  });
});

describe("coolifyResourcePath", () => {
  test("splits off the UUID", () => {
    expect(coolifyResourcePath(PATH)).toEqual({ path: PATH, resourceUuid: "res0uuid123" });
    expect(coolifyResourcePath(` ${PATH}/ `)?.resourceUuid).toBe("res0uuid123");
  });

  test("refuses anything else", () => {
    for (const raw of [undefined, "", "res0uuid123", "/project/a/environment/b/service/c", `${PATH}/x`, "/project/a b/environment/b/application/c", `https://c.example.org${PATH}`]) {
      expect(`${raw}: ${coolifyResourcePath(raw)}`).toBe(`${raw}: null`);
    }
  });
});

describe("publicOrigin", () => {
  test("keeps scheme and domain only", () => {
    expect(publicOrigin("storage.emr.example.org")).toBe("https://storage.emr.example.org");
    expect(publicOrigin("https://EMR.example.org/some/path?q=1")).toBe("https://emr.example.org");
    expect(publicOrigin("https://user:pw@emr.example.org")).toBe("https://emr.example.org");
    expect(publicOrigin("http://emr.example.org")).toBe("http://emr.example.org");
  });

  test("no internal names, IPs, ports or other schemes", () => {
    for (const raw of [undefined, " ", "rustfs-server", "http://rustfs-server:9100", "http://203.0.113.5", "https://emr.example.org:3000", "javascript:alert(1)", "ftp://emr.example.org", "localhost", "http://[::1]"]) {
      expect(`${raw}: ${publicOrigin(raw)}`).toBe(`${raw}: null`);
    }
  });
});

describe("agentPrompt", () => {
  for (const task of AGENT_TASKS) {
    test(`${task.id}: general version`, () => {
      const md = agentPrompt(task.id);
      expect(md.startsWith("# Firstline: ")).toBe(true);
      expect(md).toContain(`Prompt version ${task.version}. Commands checked against Coolify CLI ${AGENT_PROMPT_CLI_VERSION}.`);
      expect(md).toContain("https://firstline.care/install/agent/");
      expect(md).toContain("The Firstline resource's UUID.");
      expect(md).not.toContain("## This server");
      expect(md).toMatchSnapshot();
    });

    test(`${task.id}: filled version`, () => {
      const md = agentPrompt(task.id, filled);
      expect(md).toContain("## This server");
      expect(md).toContain("`res0uuid123`");
      expect(md).not.toContain("<uuid>");
      expect(md).not.toContain("<firstline address>");
      expect(md).not.toContain("<storage address>");
      expect(md).not.toContain("The Firstline resource's UUID.");
      expect(md).toMatchSnapshot();
    });
  }

  test("sync, filled: the full domain list with the new one, and the UUID in the command", () => {
    const md = agentPrompt("sync", filled);
    expect(md).toContain('--compose-domain "web=https://emr.example.org:3000"');
    expect(md).toContain('--compose-domain "rustfs-server=https://storage.emr.example.org:9100"');
    expect(md).toContain('--compose-domain "powersync=https://<sync address>:6061"');
    expect(md).toContain("coolify --context <ctx> app update res0uuid123");
    expect(md).toContain('{"uuid":"res0uuid123","name":"","status":""}');
    expect(md).toContain("e.g. `sync.emr.example.org`");
    expect(md).toContain("docker_compose_domains");
  });

  test("an install with sync on lists the sync domain and checks its liveness", () => {
    const v: AgentPromptValues = { ...filled, sync: "https://sync.emr.example.org" };
    const md = agentPrompt("check", v);
    expect(md).toContain("- Offline sync: https://sync.emr.example.org");
    expect(md).toContain("powersync=https://sync.emr.example.org:6061");
    expect(md).toContain("https://sync.emr.example.org/probes/liveness");
  });

  test("an install with no sync domain says sync is off", () => {
    expect(agentPrompt("check", filled)).toContain("- Offline sync: not on");
    expect(agentPrompt("update", filled)).not.toContain("powersync=");
  });

  test("a value Firstline doesn't know is asked for", () => {
    const md = agentPrompt("sync", { ...filled, storage: null });
    expect(md).toContain("The file storage address");
    expect(md).toContain("rustfs-server=https://<storage address>:9100");
    expect(md).not.toContain("The Firstline resource's UUID.");
  });

  test("only check says a read-only token is enough", () => {
    expect(agentPrompt("check")).toContain("only `read` is enough");
    expect(agentPrompt("sync")).not.toContain("only `read` is enough");
  });

  test("unknown task", () => {
    expect(() => agentPrompt("drop-db" as never)).toThrow();
  });
});

describe("agentPromptsFor", () => {
  test("a quick install with sync off gets all three", () => {
    const list = agentPromptsFor(filled);
    expect(list.map((p) => [p.id, p.available])).toEqual([
      ["check", true],
      ["sync", true],
      ["update", true],
    ]);
  });

  test("sync already on: the sync task says so", () => {
    const sync = agentPromptsFor({ ...filled, sync: "https://sync.emr.example.org" }).find((p) => p.id === "sync");
    expect(sync).toMatchObject({ available: false, reason: "sync-on" });
  });

  test("no resource path: nothing to copy", () => {
    const list = agentPromptsFor(agentPromptValues({ ...QUICK_INSTALL_ENV, FIRSTLINE_COOLIFY_RESOURCE_PATH: "" }));
    expect(list.every((p) => !p.available && p.reason === "no-resource")).toBe(true);
  });
});

// Plan D2: no prompt carries a secret. Every env key that looks like a secret gets a distinctive
// value, some of them also hidden inside the keys the prompts do read; none may come out.
describe("secret guard", () => {
  const SECRETISH = /SECRET|PASSWORD|TOKEN|KEY/;
  const ALLOWED = new Set(["OBJECT_STORAGE_ENDPOINT"]);

  const env: Record<string, string> = {
    ...QUICK_INSTALL_ENV,
    PUBLIC_POWERSYNC_URL: "https://sync.emr.example.org",
    // Secrets inside the values the prompts read: credentials and query strings.
    PUBLIC_URL: "https://admin:pw-Zq81-public-url@emr.example.org/?token=tk-Hs72-query",
    OBJECT_STORAGE_ENDPOINT: "https://storage.emr.example.org/#sk-Rr05-hash",
    NEXTAUTH_SECRET: "ns-9Kd2-nextauth-secret",
    AUTH_SECRET: "as-7Hh1-auth-secret",
    POSTGRES_PASSWORD: "pg-3Lm8-postgres-password",
    SERVICE_PASSWORD_POSTGRES: "sp-6Tt4-service-password",
    OBJECT_STORAGE_SECRET_KEY: "sk-Rr05-hash",
    OBJECT_STORAGE_ACCESS_KEY: "ak-2Ww9-access-key",
    FIRSTLINE_SERVICE_KEY: "fk-8Pp3-service-key",
    FIRSTLINE_STORAGE_KEY: "fs-1Ee6-storage-key",
    FIRSTLINE_SETUP_CODE_PASSWORD: "sc-4Yy7-setup",
    TELEGRAM_BOT_TOKEN: "tk-Hs72-query",
    STAFF_BOT_TOKEN: "sb-5Uu2-staff-bot",
    POWERSYNC_JWT_SECRET: "pj-0Ii1-powersync",
    APNS_KEY_BASE64: "ap-9Oo8-apns",
    DEMO_REVIEWER_PASSWORD: "pw-Zq81-public-url",
  };

  const secretValues = Object.entries(env)
    .filter(([k, v]) => SECRETISH.test(k) && !ALLOWED.has(k) && v.length > 0)
    .map(([, v]) => v);

  test("the fixture has secrets to look for", () => {
    expect(secretValues.length).toBeGreaterThan(10);
  });

  test("no secret value in any prompt, general or filled, nor in the card's list", () => {
    const values = agentPromptValues(env);
    const outputs = [
      JSON.stringify(values),
      JSON.stringify(agentPromptsFor(values)),
      ...AGENT_TASKS.flatMap((t) => [agentPrompt(t.id), agentPrompt(t.id, values)]),
    ];
    for (const out of outputs) {
      for (const secret of secretValues) {
        expect(out.includes(secret) ? `leaked ${secret.slice(0, 2)}…` : "clean").toBe("clean");
      }
    }
  });
});

describe("docs links", () => {
  const DOCS = join(import.meta.dir, "..", "..", "..", "..", "apps", "docs", "content", "docs");
  const hasPage = (url: string) => {
    const path = url.replace("https://docs.firstline.care/", "").replace(/#.*$/, "").replace(/\/$/, "");
    return existsSync(join(DOCS, `${path}.mdx`)) || existsSync(join(DOCS, path, "index.mdx"));
  };

  test("the card's docs page and every docs link in a prompt are pages in apps/docs", () => {
    for (const url of [AGENT_DOCS_PAGE, ...Object.values(DOCS_LINKS)]) {
      expect(`${url}: ${hasPage(url)}`).toBe(`${url}: true`);
    }
    // The check itself can fail.
    expect(hasPage("https://docs.firstline.care/self-hosting/no-such-page/")).toBe(false);
  });
});
