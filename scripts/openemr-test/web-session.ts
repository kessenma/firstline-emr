// Signs in to the OpenEMR web UI over HTTP with the test admin and stores the session cookies in
// .state/web-session.json, so a browser can be given the cookies instead of a typed password.
// Usage: bun scripts/openemr-test/web-session.ts   (then set the cookies for http://localhost:8380
// and open start_url, which carries the one-time token the tabbed UI needs)
import { CookieJar, adminLogin, http, writeState } from './lib';

const HTTP_BASE = `http://localhost:${process.env.OPENEMR_TEST_HTTP_PORT ?? '8380'}`;

async function main() {
  const jar = new CookieJar();
  await http('GET', `${HTTP_BASE}/interface/login/login.php?site=default`, { cookies: jar });
  const { username, password } = adminLogin();
  const res = await http('POST', `${HTTP_BASE}/interface/main/main_screen.php?auth=login&site=default`, {
    cookies: jar,
    form: { new_login_session_management: '1', languageChoice: '1', authUser: username, clearPass: password },
  });
  const header = jar.header();
  const cookies = header.split('; ').filter(Boolean).map((c) => {
    const i = c.indexOf('=');
    return { name: c.slice(0, i), value: c.slice(i + 1) };
  });
  const loc = res.headers.get('location') ?? '';
  // main.php needs the one-time token_main from this redirect; open start_url first.
  writeState('web-session', { base: HTTP_BASE, cookies, start_url: new URL(loc, HTTP_BASE).toString(), created_at: new Date().toISOString() });
  console.log(`Web sign-in answered ${res.status}${loc ? ` → ${loc.replace(/\?.*$/, '')}` : ''}; ${cookies.length} cookies in .state/web-session.json`);
}

main().catch((e) => {
  console.error(`web-session failed: ${e.message}`);
  process.exit(1);
});
