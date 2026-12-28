import { beforeEach, describe, expect, test } from "bun:test";
import { cleanBranch, clearVersionCache, commitKind, getVersionInfo, readableTitle } from "./version";

const SHA = "abaaf687df537986c1bb00098ff6605f2b5948a7";

function fakeFetch(status: number, body: unknown) {
  const calls: string[] = [];
  const f = (async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

beforeEach(() => clearVersionCache());

describe("helpers", () => {
  test("branch quotes are removed", () => {
    expect(cleanBranch('"main"')).toBe("main");
    expect(cleanBranch(undefined)).toBeNull();
  });
  test("commit titles", () => {
    expect(commitKind("feat(web): x")).toBe("new");
    expect(commitKind("fix: y")).toBe("fix");
    expect(commitKind("docs: z")).toBe("other");
    expect(readableTitle("feat(scripts): wait for the Coolify login")).toBe("Wait for the Coolify login");
  });
});

describe("getVersionInfo", () => {
  test("off and unknown never call GitHub", async () => {
    const { f, calls } = fakeFetch(200, {});
    expect((await getVersionInfo({ SOURCE_COMMIT: SHA, COOLIFY_BRANCH: "main", FIRSTLINE_UPDATE_CHECK: "off" }, f)).status).toBe("off");
    expect((await getVersionInfo({}, f)).status).toBe("unknown");
    expect(calls.length).toBe(0);
  });

  test("every answer carries the server's version number", async () => {
    const { f } = fakeFetch(200, { status: "identical", ahead_by: 0, html_url: "", commits: [] });
    expect((await getVersionInfo({ FIRSTLINE_BUILD_VERSION: "1.2.0+3.abaaf68" }, f)).version).toBe("1.2.0+3.abaaf68");
    expect((await getVersionInfo({ SOURCE_COMMIT: SHA, COOLIFY_BRANCH: "main", FIRSTLINE_UPDATE_CHECK: "off" }, f)).version).toMatch(
      /^(\d+\.\d+\.\d+|0\.0\.0-abaaf68)$/,
    );
  });

  test("behind lists the newest commits first and caches", async () => {
    const { f, calls } = fakeFetch(200, {
      status: "ahead",
      ahead_by: 2,
      html_url: "https://github.com/x/y/compare/a...main",
      commits: [
        { sha: "1111111aaaa", html_url: "u1", commit: { message: "fix(web): older\n\nbody" } },
        { sha: "2222222bbbb", html_url: "u2", commit: { message: "feat(site): newer" } },
      ],
    });
    const env = { SOURCE_COMMIT: SHA, COOLIFY_BRANCH: '"main"' };
    const v = await getVersionInfo(env, f);
    expect(v.status).toBe("behind");
    expect(v.behindBy).toBe(2);
    expect(v.commits!.map((c) => c.title)).toEqual(["Newer", "Older"]);
    expect(v.commits![0].kind).toBe("new");
    expect(calls[0]).toBe(`https://api.github.com/repos/kessenma/firstline-emr/compare/${SHA}...main`);
    await getVersionInfo(env, f);
    expect(calls.length).toBe(1);
  });

  test("current and errors", async () => {
    const cur = fakeFetch(200, { status: "identical", ahead_by: 0, html_url: "", commits: [] });
    expect((await getVersionInfo({ SOURCE_COMMIT: SHA, COOLIFY_BRANCH: "main" }, cur.f)).status).toBe("current");
    clearVersionCache();
    const nf = fakeFetch(404, {});
    const v = await getVersionInfo({ SOURCE_COMMIT: SHA, COOLIFY_BRANCH: "main" }, nf.f);
    expect(v.status).toBe("error");
    expect(v.error).toContain("doesn't know");
  });

  test("a bad repo setting is not sent anywhere", async () => {
    const { f, calls } = fakeFetch(200, {});
    const v = await getVersionInfo({ SOURCE_COMMIT: SHA, COOLIFY_BRANCH: "main", FIRSTLINE_UPDATE_REPO: "x/../../evil" }, f);
    expect(v.status).toBe("unknown");
    expect(calls.length).toBe(0);
  });
});
