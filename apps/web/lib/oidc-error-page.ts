// apps/web/lib/oidc-error-page.ts
// The HTML page the admin sign-in (OIDC) provider shows when a request fails.

/** Escapes text for use in HTML element content and quoted attribute values. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The error page; the description comes from the request, so it is escaped. */
export function renderOidcErrorPage(out: { error?: string; error_description?: string }): string {
  const message = escapeHtml(
    String(out.error_description || out.error || 'An error occurred during authentication'),
  );
  return `<!DOCTYPE html>
<html>
<head>
  <title>Authentication Error</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 600px; margin: 100px auto; padding: 20px; }
    .error { background: #fee; border: 1px solid #fcc; padding: 20px; border-radius: 8px; }
    h1 { color: #c00; }
  </style>
</head>
<body>
  <div class="error">
    <h1>Authentication Error</h1>
    <p>${message}</p>
    <p><a href="/">Return to home</a></p>
  </div>
</body>
</html>`;
}
