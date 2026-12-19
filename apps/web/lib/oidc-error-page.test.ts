import { describe, expect, test } from "bun:test";
import { escapeHtml, renderOidcErrorPage } from "./oidc-error-page";

describe("OIDC error page", () => {
  test("escapeHtml covers the five HTML special characters", () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;",
    );
    expect(escapeHtml("plain text")).toBe("plain text");
  });

  test("the description is shown as text, not markup", () => {
    const html = renderOidcErrorPage({
      error: "invalid_request",
      error_description: `redirect_uri <img src=x onerror="alert(1)"> is not allowed`,
    });
    expect(html).toContain(
      "<p>redirect_uri &lt;img src=x onerror=&quot;alert(1)&quot;&gt; is not allowed</p>",
    );
    expect(html).not.toContain("<img");
  });

  test("falls back to the error code, then to a fixed sentence", () => {
    expect(renderOidcErrorPage({ error: "<b>server_error</b>" })).toContain(
      "<p>&lt;b&gt;server_error&lt;/b&gt;</p>",
    );
    expect(renderOidcErrorPage({})).toContain("<p>An error occurred during authentication</p>");
  });
});
