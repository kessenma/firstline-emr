// Sending the intake form carries the month names kept in this browser onto the patient's
// record, and removes them from the browser once the form is saved, so on a clinic's shared
// tablet the next person starts from the admin's default (open-prs board, PR-Q25). A refused
// send keeps them: the person is still on the form.
import { afterEach, describe, expect, test } from "bun:test";
import { createOrUpdatePatient, intakeDateLocale } from "./patient-api";

const TOKEN = "a".repeat(64);

function fakeStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const g = globalThis as { window?: unknown; fetch: typeof fetch };
const realFetch = g.fetch;
afterEach(() => {
  delete g.window;
  g.fetch = realFetch;
});

/** Records the body sent; answers with `status`. */
function recordFetch(status: number) {
  const sent: Record<string, unknown>[] = [];
  g.fetch = (async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(status === 200 ? { patient: { id: "p" }, tokenSubmitted: true } : { message: "no" }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return sent;
}

describe("sending the intake form", () => {
  test("the form's language is the date field's language", () => {
    expect(intakeDateLocale("Arabic")).toBe("ar");
    expect(intakeDateLocale("Farsi")).toBe("fa");
    expect(intakeDateLocale("English")).toBe("en");
  });

  test("carries the choice for the form's language, then clears every language's entry", async () => {
    const storage = fakeStorage({
      "firstline.monthNames.ar": "ar-levant",
      "firstline.monthNames.fa": "fa-af",
      theme: "dark",
    });
    g.window = { localStorage: storage };
    const sent = recordFetch(200);
    await createOrUpdatePatient(TOKEN, { firstName: "Testa" }, "Arabic", "900000001");
    expect(sent).toHaveLength(1);
    expect(sent[0].monthNames).toBe("ar-levant");
    expect([...storage.data.keys()]).toEqual(["theme"]);
  });

  test("no switch: nothing about month names is sent (the record keeps what it had)", async () => {
    g.window = { localStorage: fakeStorage({}) };
    const sent = recordFetch(200);
    await createOrUpdatePatient(TOKEN, { firstName: "Testa" }, "Arabic", "900000001");
    expect("monthNames" in sent[0]).toBe(false);
  });

  test("a refused send keeps the choice in the browser", async () => {
    const storage = fakeStorage({ "firstline.monthNames.ar": "ar-dz" });
    g.window = { localStorage: storage };
    recordFetch(400);
    await expect(createOrUpdatePatient(TOKEN, { firstName: "Testa" }, "Arabic", "900000001")).rejects.toThrow();
    expect(storage.data.get("firstline.monthNames.ar")).toBe("ar-dz");
  });
});
