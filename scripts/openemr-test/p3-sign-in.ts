// Completes OpenEMR's sign-in and consent pages for an authorize URL that someone else built (the
// Firstline connection route's GET /connection/sign-in), without a browser and without typing the
// password: the test admin's login comes from lib.ts (docker-compose.yml locally, or
// OPENEMR_TEST_ADMIN_PASS from remote-run.sh). Returns the redirect OpenEMR sends the browser to
// (the Firstline callback with ?code&state); it is never contacted here.
//
// The same login and consent posts as register-clients.ts → authorizationCodeSignIn, which builds
// its own authorize URL for the Phase 0 client.

import { CookieJar, adminLogin, http } from './lib';

function hiddenInput(html: string, name: string): string | undefined {
  const re = new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`, 'i');
  return html.match(re)?.[1];
}

function formAction(html: string): string | undefined {
  return html.match(/<form[^>]*action="([^"]*)"/i)?.[1]?.replace(/&amp;/g, '&');
}

/**
 * Follows `authorizeUrl` through OpenEMR's login and consent forms and returns the final
 * redirect's Location (it starts with the client's redirect URI). Throws with a short,
 * content-free reason when a page isn't reached.
 */
export async function completeOpenEmrSignIn(authorizeUrl: string, redirectPrefix: string): Promise<string> {
  const jar = new CookieJar();
  const abs = (loc: string, from: string) => new URL(loc, from).toString();
  let url = authorizeUrl;
  let res = await http('GET', url, { cookies: jar });
  for (let hops = 0; res.status >= 300 && res.status < 400 && hops < 5; hops++) {
    url = abs(res.headers.get('location')!, url);
    res = await http('GET', url, { cookies: jar });
  }
  if (!res.text.includes('csrf_token_form')) throw new Error(`OpenEMR login page not reached (status ${res.status})`);
  const { username, password } = adminLogin();
  const loginAction = abs(formAction(res.text)!, url);
  res = await http('POST', loginAction, {
    cookies: jar,
    form: { csrf_token_form: hiddenInput(res.text, 'csrf_token_form')!, username, password, email: '', user_role: 'api' },
  });
  url = loginAction;
  for (let hops = 0; res.status >= 300 && res.status < 400 && hops < 5; hops++) {
    const loc = res.headers.get('location')!;
    // Some versions skip the consent page when it was given before.
    if (loc.startsWith(redirectPrefix)) return loc;
    url = abs(loc, url);
    res = await http('GET', url, { cookies: jar });
  }
  if (!res.text.includes('name="proceed"')) throw new Error(`OpenEMR consent page not reached (status ${res.status})`);
  const scopes = new URL(authorizeUrl).searchParams.get('scope') ?? '';
  const body = new URLSearchParams({ csrf_token_form: hiddenInput(res.text, 'csrf_token_form')!, proceed: '1' });
  for (const s of scopes.split(' ').filter(Boolean)) body.append(`scope[${s}]`, s);
  res = await http('POST', abs(formAction(res.text)!, url), {
    cookies: jar,
    body: body.toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const loc = res.headers.get('location') ?? '';
  if (!loc.startsWith(redirectPrefix)) throw new Error(`OpenEMR did not send the browser back to Firstline (status ${res.status})`);
  return loc;
}
