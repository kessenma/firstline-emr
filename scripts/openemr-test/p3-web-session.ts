// Signs in to the OpenEMR web UI of the test server phase-3.ts used (lib.ts BASE: the local one,
// or the test server's when run through remote-run.sh) and stores the session cookies and the
// one-time start URL in .state/[remote/]web-session.json, so a browser gets cookies instead of a
// typed password (the same as web-session.ts, which is fixed to the local http port).
//
//   scripts/openemr-test/remote-run.sh p3-web-session.ts
//
// Then set the cookies for that host (CDP Network.setCookie) and open start_url first: the tabbed
// UI needs its token_main. Nothing secret is printed.

import { BASE, CookieJar, adminLogin, http, writeState } from './lib';

async function main() {
  const jar = new CookieJar();
  await http('GET', `${BASE}/interface/login/login.php?site=default`, { cookies: jar });
  const { username, password } = adminLogin();
  const res = await http('POST', `${BASE}/interface/main/main_screen.php?auth=login&site=default`, {
    cookies: jar,
    form: { new_login_session_management: '1', languageChoice: '1', authUser: username, clearPass: password },
  });
  const cookies = jar
    .header()
    .split('; ')
    .filter(Boolean)
    .map((c) => {
      const i = c.indexOf('=');
      return { name: c.slice(0, i), value: c.slice(i + 1) };
    });
  const loc = res.headers.get('location') ?? '';
  writeState('web-session', { base: BASE, cookies, start_url: new URL(loc, BASE).toString(), created_at: new Date().toISOString() });
  console.log(`Web sign-in answered ${res.status}${loc ? ` → ${loc.replace(/\?.*$/, '')}` : ''}; ${cookies.length} cookies stored`);
}

main().catch((e) => {
  console.error(`p3-web-session failed: ${e.message}`);
  process.exit(1);
});
