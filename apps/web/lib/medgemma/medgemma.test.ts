// MedGemma's connection, client, free-memory check and the gate before a batch
// (docs/features/medgemma, R1, R5, D2, D10). No database, no model: a stand-in fetch.
import { afterEach, describe, expect, test } from "bun:test";
import { baseAddress, connectionHint, medgemmaConnection } from "./config";
import { chat, checkHealth, MedGemmaError, modelName, testAnswerText } from "./client";
import { asGb, decideOnMemory, parseMemAvailable, readFreeMemoryBytes } from "./memory";
import { gateBeforeBatch, type GateDeps } from "./batchGate";

const KEYS = ["MEDGEMMA_URL", "MEDGEMMA_API_KEY", "MEDGEMMA_MODEL"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("the connection (env)", () => {
  test("unset or not an http address: not connected", () => {
    delete process.env.MEDGEMMA_URL;
    expect(medgemmaConnection()).toBeNull();
    process.env.MEDGEMMA_URL = "   ";
    expect(medgemmaConnection()).toBeNull();
    process.env.MEDGEMMA_URL = "ftp://host/x";
    expect(medgemmaConnection()).toBeNull();
    process.env.MEDGEMMA_URL = "not a url";
    expect(medgemmaConnection()).toBeNull();
  });

  test("the address is cut to its base: no trailing slash, no /v1", () => {
    expect(baseAddress("http://127.0.0.1:8098/")).toBe("http://127.0.0.1:8098");
    expect(baseAddress("http://127.0.0.1:8098/v1")).toBe("http://127.0.0.1:8098");
    expect(baseAddress("https://models.example.org/medgemma/v1/")).toBe("https://models.example.org/medgemma");
  });

  test("the hint never carries the key or credentials in the address", () => {
    process.env.MEDGEMMA_URL = "http://user:pw@10.0.0.5:8080/v1";
    process.env.MEDGEMMA_API_KEY = "made-up-key";
    process.env.MEDGEMMA_MODEL = "medgemma2:e4b";
    const h = connectionHint();
    expect(h).toEqual({ url: "http://10.0.0.5:8080", keySet: true, model: "medgemma2:e4b" });
    expect(JSON.stringify(h)).not.toContain("made-up-key");
    expect(JSON.stringify(h)).not.toContain("pw");
  });
});

type Call = { url: string; init?: RequestInit };
function fakeFetch(answer: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return answer({ url, init });
  };
  return { f, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("the client", () => {
  const c = { url: "http://model.test", apiKey: "k-1", model: "m-1" };

  test("chat sends temperature 0, the schema as response_format, the key and the model", async () => {
    const { f, calls } = fakeFetch(() =>
      json({ model: "medgemma", choices: [{ message: { content: '{"a":1}' }, finish_reason: "stop" }], usage: { prompt_tokens: 300, completion_tokens: 40 } }),
    );
    const a = await chat(c, { system: "S", user: "U", schema: { type: "object" }, maxTokens: 1024, timeoutMs: 5000 }, f);
    expect(calls[0].url).toBe("http://model.test/v1/chat/completions");
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body.temperature).toBe(0);
    expect(body.max_tokens).toBe(1024);
    expect(body.model).toBe("m-1");
    expect(body.messages).toEqual([
      { role: "system", content: "S" },
      { role: "user", content: "U" },
    ]);
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: { name: "answer", schema: { type: "object" } } });
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe("Bearer k-1");
    expect(a.content).toBe('{"a":1}');
    expect(a.model).toBe("medgemma");
    expect(a.completionTokens).toBe(40);
  });

  test("no key, no model: neither is sent", async () => {
    const { f, calls } = fakeFetch(() => json({ choices: [{ message: { content: "" } }] }));
    await chat({ url: "http://model.test", apiKey: null, model: null }, { system: "S", user: "U", maxTokens: 10, timeoutMs: 5000 }, f);
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBeUndefined();
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body.model).toBeUndefined();
    expect(body.response_format).toBeUndefined();
  });

  test("an HTTP error, an unreachable address and a timeout are MedGemmaErrors that quote no address", async () => {
    await expect(chat(c, { system: "", user: "", maxTokens: 1, timeoutMs: 5000 }, fakeFetch(() => json({}, 503)).f)).rejects.toMatchObject({ kind: "refused" });
    const down = async () => {
      throw new Error("connect ECONNREFUSED http://model.test");
    };
    try {
      await chat(c, { system: "", user: "", maxTokens: 1, timeoutMs: 5000 }, down);
      throw new Error("no error");
    } catch (e) {
      expect(e).toBeInstanceOf(MedGemmaError);
      expect((e as MedGemmaError).kind).toBe("unreachable");
      expect((e as Error).message).not.toContain("model.test");
    }
    const slow = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    await expect(chat(c, { system: "", user: "", maxTokens: 1, timeoutMs: 20 }, slow)).rejects.toMatchObject({ kind: "timeout" });
  });

  test("health lists the models of /v1/models (llama.cpp and Ollama shapes)", async () => {
    const h = await checkHealth(c, fakeFetch(() => json({ data: [{ id: "medgemma-2-E4B-it-Q4_K_M.gguf" }] })).f);
    expect(h).toMatchObject({ reached: true, waking: false, models: ["medgemma-2-E4B-it-Q4_K_M.gguf"], problem: null });
    const o = await checkHealth(c, fakeFetch(() => json({ models: [{ name: "medgemma2:e4b" }] })).f);
    expect(o.models).toEqual(["medgemma2:e4b"]);
    const bad = await checkHealth(c, fakeFetch(() => json({}, 401)).f);
    expect(bad).toMatchObject({ reached: false, waking: false, problem: "The model's server answered 401" });
  });

  test("a slow first answer after the model's idle sleep is waking up, not down", async () => {
    const slow = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    const h = await checkHealth(c, slow, 20);
    expect(h.reached).toBe(false);
    expect(h.waking).toBe(true);
    expect(h.problem).toContain("Waking up");
  });
});

describe("model names", () => {
  test("a file path keeps only the file name; an alias stays", () => {
    expect(modelName("/Volumes/Extra/ws-models/medgemma-2-E4B-it-Q4_K_M.gguf")).toBe("medgemma-2-E4B-it-Q4_K_M.gguf");
    expect(modelName("medgemma-2-e4b-it")).toBe("medgemma-2-e4b-it");
    expect(modelName("medgemma2:e4b")).toBe("medgemma2:e4b");
  });
});

describe("the test prompt's answer", () => {
  test("the JSON's answer, or the raw text from a server that ignored the schema", () => {
    expect(testAnswerText('{"answer":" A pediatrician. "}')).toBe("A pediatrician.");
    expect(testAnswerText("Pediatrics.")).toBe("Pediatrics.");
    expect(testAnswerText('{"other":1}')).toBe('{"other":1}');
  });
});

describe("free memory (R5)", () => {
  const MEMINFO = "MemTotal:        8000000 kB\nMemFree:          300000 kB\nMemAvailable:    2200000 kB\n";

  test("reads MemAvailable from /proc/meminfo's text", () => {
    expect(parseMemAvailable(MEMINFO)).toBe(2200000 * 1024);
    expect(parseMemAvailable("MemTotal: 1 kB\n")).toBeNull();
  });

  test("no /proc/meminfo (a Mac): unknown, and the batch runs", async () => {
    expect(await readFreeMemoryBytes(async () => { throw new Error("ENOENT"); })).toBeNull();
    expect(decideOnMemory(null)).toEqual({ run: true, freeGb: null });
  });

  test("under 4 GB the batch waits, with the admins' line", () => {
    const d = decideOnMemory(2200000 * 1024);
    expect(d).toEqual({ run: false, freeGb: 2, detail: "MedGemma waited: 2 GB free, it needs 4" });
    expect(decideOnMemory(4 * 1024 ** 3).run).toBe(true);
    expect(asGb(4.56 * 1024 ** 3)).toBe(4.5);
  });
});

describe("the gate before a batch (R5, D10)", () => {
  function deps(free: number | null) {
    const writes: Record<string, unknown>[] = [];
    const notices: string[] = [];
    const d: GateDeps = {
      freeBytes: async () => free,
      write: async (f) => void writes.push(f),
      notifyAdmins: async (m) => void notices.push(m),
    };
    return { d, writes, notices };
  }
  const now = new Date("2026-12-31T10:00:00Z");

  test("own machine: never reads memory, always runs", async () => {
    const { d, writes } = deps(0);
    expect((await gateBeforeBatch({ runsOn: "own_machine", scheduleHours: 1, waitedNoticeOn: null }, now, d)).run).toBe(true);
    expect(writes).toEqual([]);
  });

  test("this server with too little free: the batch tries again in a minute and admins are told once that day", async () => {
    const { d, writes, notices } = deps(2 * 1024 ** 3);
    const first = await gateBeforeBatch({ runsOn: "this_server", scheduleHours: 3, waitedNoticeOn: null }, now, d);
    expect(first.run).toBe(false);
    // Builds and the model: a minute later, not the next slot, so a batch a build paused goes on
    // as soon as the build has given the memory back.
    expect(writes[0]).toMatchObject({
      nextRunAt: new Date("2026-12-31T10:01:00Z"),
      runRequestedAt: null,
      lastPostponedAt: now,
      lastPostponedDetail: "MedGemma waited: 2 GB free, it needs 4",
      pausedReason: "memory",
      waitedNoticeOn: "2026-12-31",
    });
    expect(notices).toEqual(["MedGemma waited: 2 GB free, it needs 4."]);
    // Later the same day: postponed again, nobody told again.
    await gateBeforeBatch({ runsOn: "this_server", scheduleHours: 3, waitedNoticeOn: "2026-12-31" }, now, d);
    expect(notices).toHaveLength(1);
    expect(writes[1].waitedNoticeOn).toBeUndefined();
  });

  test("this server with enough free: runs", async () => {
    const { d, writes } = deps(6 * 1024 ** 3);
    expect(await gateBeforeBatch({ runsOn: "this_server", scheduleHours: 1, waitedNoticeOn: null }, now, d)).toEqual({ run: true, freeGb: 6 });
    expect(writes).toEqual([]);
  });
});
