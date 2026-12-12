import { describe, expect, test } from "bun:test";
import { coolifyLinks } from "./coolify";

const path = "/project/abc123/environment/def456/application/ghi789";

describe("coolifyLinks", () => {
  test("nothing set, nothing shown", () => {
    expect(coolifyLinks({})).toBeNull();
    expect(coolifyLinks({ FIRSTLINE_COOLIFY_URL: "  " })).toBeNull();
  });

  test("plain HTTP on port 8000, with the resource", () => {
    expect(coolifyLinks({ FIRSTLINE_COOLIFY_URL: "http://203.0.113.5:8000/", FIRSTLINE_COOLIFY_RESOURCE_PATH: path })).toEqual({
      dashboard: "http://203.0.113.5:8000",
      resource: `http://203.0.113.5:8000${path}`,
      environmentVariables: `http://203.0.113.5:8000${path}/environment-variables`,
      https: false,
    });
  });

  test("a bare domain means HTTPS; no path means dashboard only", () => {
    expect(coolifyLinks({ FIRSTLINE_COOLIFY_URL: "coolify.example.org" })).toEqual({
      dashboard: "https://coolify.example.org",
      resource: null,
      environmentVariables: null,
      https: true,
    });
  });

  test("ignores odd paths and non-web addresses", () => {
    expect(coolifyLinks({ FIRSTLINE_COOLIFY_URL: "https://c.example.org", FIRSTLINE_COOLIFY_RESOURCE_PATH: "/../../x" })?.resource).toBeNull();
    expect(coolifyLinks({ FIRSTLINE_COOLIFY_URL: "javascript:alert(1)" })).toBeNull();
  });
});
