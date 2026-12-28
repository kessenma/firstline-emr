# Organization identity: testing checklist

What to check before merging `feat/org-identity`. The plan is in
[organization-identity-plan.md](./organization-identity-plan.md).

Work through it top to bottom. Tick boxes as you go, and note anything odd under
**Found while testing** at the end.

---

## 1. What was already checked automatically

Run on the Mac mini against a scratch Postgres 17 and RustFS (Docker), with the branch's dev
server.

| Check | Result |
| --- | --- |
| Shared unit tests (`packages/shared`: placeholders, colors, markdown, templates) | 26 / 26 |
| Web unit tests (`apps/web`: profile validation, logo resizing) | 16 / 16 |
| Notifications server (`go vet`, `go test`) | pass |
| Web type check (`pnpm check-types`) | clean, apart from the existing `migrate-license-keys` errors |
| Migration `0048_organization_identity`, fresh database and on top of a main baseline | both apply |
| `db:baseline:check` | pass |
| End-to-end API run, all phases (script below) | 92 / 92, and passes when run again |
| iPhone app type check (`pnpm --filter mobile check-types`) | 0 errors |
| iPhone app unit tests (profile cache, agreements) | 27 new tests pass. 5 old suites fail as on `main` (App, AdminContext, adminApi, SharedComponents, AdminAccordion) |

The end-to-end run covered:

- **Profile.** Saving, and refusing non-admins. Bad email and website addresses are refused. The
  address is hidden from the public profile. The intake page title and the follow-up reminder
  use the organization's name.
- **Logo.**
  - SVG and images smaller than 256 × 256 are refused.
  - Sizes 64, 180, 192 and 512 are made, and wide logos are padded to a square.
  - Old files are deleted when the logo is replaced.
  - Cache headers are set, and colors are suggested from the logo.
  - If the file has gone missing, the Firstline mark shows instead.
- **Staff documents.**
  - Boilerplate fills in the organization details, then publishes as v1 with an effective date.
  - The sign-in page links show the published text.
  - "Staff must agree again" puts the document in front of staff, and their agreement is recorded.
  - Signup records both document versions; older clients are recorded with the built-in text.
  - Two admins editing at once get a conflict warning, even a second apart.
  - Agreeing to the built-in text is recorded once, not on every request.
  - Publishing refuses misspelled or empty `{{org.*}}` fields.
  - When the address changes, **Publish again** updates both documents without asking staff to
    agree again.
- **Patient agreement.**
  - The built-in agreement is shown in Arabic.
  - The form is refused without the required ticks, and consent is recorded.
  - English has to be published before any translation, and an unchecked translation asks for
    confirmation.
  - A language with nothing published falls back to English with a note in the patient's
    language.
  - A form opened before a new version was published still goes through.
  - A staff document's id is refused, and an agreement with no required box is refused.
  - The chart line lists consents, and they need a session to read.
  - Deleting a patient deletes their consents.
- **Colors.**
  - Hard-to-read colors get a warning, and colors are off until switched on.
  - Patient pages (intake, new patient, call, privacy) get the colors; the staff login doesn't.
  - "Powered by" can be turned off.

**Browser pass (Chrome, local dev server):**

- the agree-again window;
- Organization Profile, including the color preview in light and dark;
- Legal Documents list;
- the intake form with colors on, at phone size;
- the agreement drawer. Ticking the 4 boxes and submitting recorded the consent (English v2, 4 boxes).

It found and fixed:

- the color preview ignored the picked colors;
- the patient footer covered the form;
- cramped spacing;
- a misleading "built-in text" label.

**Not checked automatically:** most of what you see in the browser (layout, the color picker,
dark mode, right-to-left text), real Telegram messages, real emails, push notifications, the
iPhone app on a device, and a deploy through Coolify.

To rerun the end-to-end script, see [section 6](#6-rerunning-the-automatic-checks).

---

## 2. Servers to set up

One server per organization (D1), so you need at least **two** servers to see the app switch
between organizations.

| Server | What it is | Why |
| --- | --- | --- |
| **A: dummy organization** | The branch deployed on a separate server, with a made-up organization (for example "Avicenna Test Clinic") | Checks the full branding: logo, documents, colors, Telegram, the app |
| **B: plain Firstline** | A second install with nothing set in Organization Profile | Checks the fallback: Firstline name and mark, built-in legal text. Also how the app looks when it switches between servers |
| **C (optional): production** | `firstline.care` after the merge | Checks that an existing install looks the same as before until an admin changes something |

Ways to get **A** and **B**:

- **Cheapest (no second VPS): run B locally on the Mac mini.** Postgres plus RustFS in Docker,
  and the branch with `next dev`, the same as the automatic checks. The iOS simulator can reach
  `http://localhost:3300`. A real iPhone can't, unless you go through Tailscale with HTTPS.
- **A on its own server.** Follow the self-hosting guide (`apps/docs/content/docs/self-hosting/`:
  provision, Coolify, Docker) and deploy the `feat/org-identity` branch instead of `main`. A full
  stack needs about 8 GB RAM. For this feature you only need **web, Postgres, RustFS (object
  storage)** and **PowerSync**, because the app needs sync to show patients. Telegram and the
  notifications server are only needed for section 4.6.
- **A second Coolify project on the existing Hetzner box** also works if it has the RAM. Give it
  its own database and bucket. Never point two installs at the same database.

Settings each new server needs (names only; values go in its own environment, never the repo):

- the usual web env (`DATABASE_URL`, auth secrets, `NEXTAUTH_URL`);
- `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_KEY`, `OBJECT_STORAGE_SECRET`,
  `OBJECT_STORAGE_BUCKET`. Logos are stored under `branding/` in this bucket.

The migration (`0048`) runs on deploy like the others.

**App limit today:** the server is chosen in **Settings → Server**, which you can only reach
after signing in. So sign in to one server first, then switch. Choosing the server on the
sign-in screen is a separate roadmap item.

- [ ] Server A is up on the branch, `/api/org/profile` returns JSON.
- [ ] Server B is up on the branch, `/api/org/profile` shows `"displayName":"Firstline"`.
- [ ] An admin account exists on each.

---

## 3. Before anything is set (server B, and A before you start)

- [ ] Staff sign-in page, nav and browser tab look exactly as they do on `main` today.
- [ ] Sign-in page links (terms, privacy) open readable text. Without org details it says
      "Firstline", and lines that need a missing detail (address, phone) are left out. No
      `{{org.…}}` or empty "Contact us at ." anywhere.
- [ ] Intake form (`/telegram-patient/<token>` from a real or seeded link): the confirmation step
      shows the agreement and its four checkboxes. Submit works.
- [ ] Patient pages keep Firstline's teal. The footer shows "Powered by Firstline".

---

## 4. Server A: the dummy organization

### 4.1 Organization Profile (admin dashboard → Organization Profile)

- [ ] Fill in name, short name, legal name, address, email, phone and website. Save. The toast
      shows and the values are still there after a reload.
- [ ] The browser tab title and the nav now show the organization name.
- [ ] A non-admin account can't see the section.

### 4.2 Logo

- [ ] Upload a 1024 × 1024 PNG with a transparent background. It shows in the **Light**,
      **Dark** and **Browser tab** previews.
- [ ] It replaces the Firstline mark in the nav, the intake form, the prescription page and the
      exported chart PDF.
- [ ] Upload a wide logo (e.g. 1600 × 600). It's padded, not stretched. Check that it still
      looks acceptable at 64 px.
- [ ] Try an SVG and a tiny image. Both get a clear message.
- [ ] Remove the logo. The Firstline mark comes back everywhere.
- [ ] Browser tab icon and the home-screen icon (Add to Home Screen on the intake page) use the
      logo. Browsers cache icons hard, so try a private window.

### 4.3 Colors on patient pages

- [ ] Pick a primary and secondary color with the color picker. Also try typing a hex value.
      The **Preview** updates.
- [ ] Chips under **From your logo:** offer colors from the logo. Clicking one sets it.
- [ ] A pale color (e.g. yellow `#FACC15` as primary) shows the readability warning.
- [ ] Switch on **Use these colors on patient pages**. The intake form, new patient page,
      prescription page, video call page and privacy notice use the colors, in light and dark
      mode. Buttons stay readable.
- [ ] Staff pages (dashboard, sign-in) use the organization's colors once saved (design-system
      Phase 9, no switch); without colors they keep Firstline's greyscale.
- [ ] Turn off **Show “Powered by Firstline”**. The footer link goes away on patient pages.
- [ ] Patient footer shows email and phone, not the address (Q11).

### 4.4 Staff legal documents (admin dashboard → Legal Documents)

- [ ] Both staff documents show **Not started (built-in text in use)**.
- [ ] Start one from the boilerplate. The banner says to have it reviewed. The editor shows
      `{{org.name}}`-style fields, and **Preview** shows them filled in.
- [ ] Edit some text and save. Leave the page and come back; the draft is still there.
- [ ] Publish with **Small change**. The sign-in page link shows the new text, with the
      effective date.
- [ ] Edit again and publish with **staff must agree again**. Sign in as a non-admin staff user
      on the web. A window asks them to agree once, and it doesn't come back after **I agree**.
- [ ] Two browsers, two admins, same draft: the second save warns
      **Someone else edited this draft** and names the first admin.
- [ ] Change the address in Organization Profile. Documents show **Uses old organization
      details**, and **Publish again** fixes them.
- [ ] **Published versions** lists each version, who published it and when.
- [ ] Sign up a new staff account on the web. In the database, `user_agreements` has two rows
      for them with `platform = web`.

### 4.5 Patient agreement and privacy notice

- [ ] **Patient agreement** in English: start from the boilerplate and edit the checkbox list
      (add one, reorder, make one optional). Try to publish with no required box; it's refused.
- [ ] Publish English. Then open Arabic: it starts as a translation with **Translation not
      checked**. Publishing asks for confirmation. Tick **A native speaker checked this** and
      the badge goes.
- [ ] Intake form in **Arabic**: the agreement shows right-to-left in Arabic, with the edited
      checkboxes. Submit is disabled until the required ones are ticked.
- [ ] Intake form in a language you **haven't** published (e.g. French): the English text shows,
      with a one-line note in French.
- [ ] Publish a new English version. Arabic shows **Older than English** in the list.
- [ ] Open the patient's chart. The line under the patient info says which agreement version and
      language they agreed to, and when.
- [ ] Privacy notice: publish it, then open the link in the intake form footer. It works in
      English and Arabic.
- [ ] Have a native speaker read at least the Arabic and Farsi boilerplate. The other
      translations were made by the agent and are marked not checked on purpose.

### 4.6 Telegram and messages (needs the bot on server A)

- [ ] New patient link message (`/new-patient` flow): names the organization in all languages,
      and has no leftover "MENA Health".
- [ ] Thank-you message after the intake form names the organization.
- [ ] Follow-up reminder from the notifications server: "a friendly reminder from the <name>
      team". It needs the web server and notifications server from this branch.
- [ ] Prescription cancellation message names the organization.
- [ ] Welcome email after signup, and the admin-created-user email, use the organization name.
- [ ] Approving a user: the push notification and the welcome window name the organization.

---

## 5. iPhone app (phase 6)

Use a simulator build from the branch first, then TestFlight on your phone.

- [ ] Signed in to **A**: the sign-in, loading and waiting-room screens and the navigation show
      A's logo and name.
- [ ] Settings → Server → switch to **B** (sign out, sign in on B): the Firstline mark and name
      come back.
- [ ] Switch back to A: A's logo shows again, without a long wait.
- [ ] Airplane mode, then reopen the app while on A: the cached logo still shows.
- [ ] Signup on A: the terms drawer shows A's published terms and privacy policy. In the
      database, `user_agreements` has two rows with `platform = ios`.
- [ ] After an admin publishes with **staff must agree again**: the app shows the agree screen
      once after sign-in. **I agree** records it, and **Sign out** is the only other way out.
- [ ] Offline at sign-in: the agree screen doesn't block you.
- [ ] Against a server still on `main` (no `/api/org/profile`): the app shows Firstline and the
      bundled terms, with no error.
- [ ] First open on a new server while its logo file is missing from storage: the app shows the
      Firstline icon from the server, and doesn't keep it as the organization's logo.

---

## 5b. Signing in to your organization, and Telegram approval

Plan: [organization-sign-in-plan.md](./organization-sign-in-plan.md). The staff bot branch is
merged into this one, so its own [testing list](./staff-bot-testing.md) applies too.

Checked automatically:

| Check | Result |
| --- | --- |
| Staff bot end-to-end suites on the merged branch (link, notices, admin, calls) | 30 + 34 + 20 + 18, all pass |
| Sign-in approval end-to-end, against a fake Telegram API and the real Go server | 35 / 35 |
| Confirmation rules (numbers, button data, decisions) | 11 unit tests |
| Go: confirmation buttons | 3 tests, plus the existing suite |
| Web sign-in screen in a browser: number shown, approve in (fake) Telegram, lands signed in | done |
| `/app` page on a computer (QR code) and a phone (Open in the app, Get the app) | checked in a browser |
| iPhone app in a simulator (debug build), against a scratch server and the fake Telegram | see below |

iPhone simulator pass (7 Dec 2026), all as expected:

- New install opens on **Your organization's address**. `example.com` → "This doesn't look like a
  Firstline server"; a stopped server → "Couldn't reach …"; `localhost:3400` → the confirm card
  with the organization's name, the address in large text and the http warning.
- A `firstline://connect?server=…` link (via `simctl openurl`) opens the same card.
- Sign-in form shows "Avicenna Test Clinic · localhost:3400 · Change".
- Telegram second step: the screen shows the number; the bot message says "on the iPhone app at
  localhost:3400"; tapping the number in (fake) Telegram signs the app in.
- Signed in, a link to the same server says "Already connected to …". A link to another address
  shows "Switch and sign out" with the warning that this organization's data is removed; after
  switching, the app is signed out and the local database file is gone.
- After a cold restart the app keeps the chosen server.
- Not tried: unsent changes when switching (no sync service in this setup; covered by unit tests),
  and a real device.

By hand, with a real bot (server A needs `STAFF_BOT_TOKEN` and the notifications server from
this branch):

- [ ] Connect Telegram from your web profile. The welcome message mentions **/app**.
- [ ] Send **/app** to the bot. The **Set up the app** button opens `<server>/app`.
- [ ] Set `REQUIRE_2FA_LOGIN=true` on server A. Sign out, sign in with your password: the screen
      shows **Approve in Telegram** and a number. Telegram shows three numbers and **Not me**.
- [ ] Tap the right number: the browser signs in, and the message changes to "Approved".
- [ ] Again, tap a wrong number: the screen says it was denied, and nobody is signed in.
- [ ] Again, tap **Not me**: denied, and a note appears in your notifications.
- [ ] Wait 2 minutes without tapping: the screen offers a new request, and the Telegram message
      says it expired once the screen checks again.
- [ ] **Use authenticator code instead** works when you have an authenticator app.
- [ ] Admin dashboard → Staff Bot: switch off **Let staff approve sign-ins in Telegram**. The next
      sign-in asks for the code only.
- [ ] Profile → Manage 2FA: with only Telegram as a second step, the amber note suggests adding an
      authenticator app.
- [ ] New Signups shows "Telegram: connected as @name" for someone who connected from the waiting
      room.
- [ ] Profile page: the **Use the iPhone app** QR code, scanned with your phone, opens `/app`.
- [ ] Welcome email: the `/app` link and the server address are this server's, not
      `firstline.care`.

## 6. Rerunning the automatic checks

The scratch setup lives outside the repo, in `~/.hermes/cache/scratch/orgid/` on the Mac mini:

- `env.sh`: environment for the dev server, with throwaway local values;
- `e2e.ts`: the 92-check end-to-end script.

It needs:

- Postgres 17 on `127.0.0.1:5498`, database `orgid`, migrated and seeded with
  `scripts/seed-demo.ts`;
- RustFS in Docker on `127.0.0.1:9198`, container `orgid-rustfs`, bucket `orgid`.

```sh
export PATH=$HOME/.hermes/tools/node-26.12.1-darwin-arm64/bin:$HOME/.bun/bin:$PATH
S=$HOME/.hermes/cache/scratch/orgid
cd ~/ws/firstline-emr-org-identity/apps/web && source $S/env.sh
node ./node_modules/next/dist/bin/next dev --webpack -p 3300 &   # dev server
cp $S/e2e.ts ./.tmp-e2e.ts && bun ./.tmp-e2e.ts; rm ./.tmp-e2e.ts
pnpm test                                   # web unit tests
(cd ../../packages/shared && pnpm test)     # shared unit tests
(cd ../notifications-server && go test ./...)
```

The script resets the organization tables each time, so it can be run over and over. It talks
to the database and RustFS directly. Never point it at a real server.

---

## 7. Things to know (found while building, not fixed)

- **Logos aren't in backups yet.** A backup holds the profile but not the logo files, the same as
  other media today. After a restore on a new server, the Firstline mark shows until an admin
  uploads the logo again (checked: it falls back cleanly). Planned with media backups.
- **Name changes take up to a minute** to show on every page. Each web process caches the
  profile for 60 seconds. The process that saved it updates at once.
- **The app only shows the organization after its first sign-in** on that server, because of the
  Settings → Server limit above.
- **Staff bot branch.** Merged into this branch. The bot now uses the name from Organization
  Profile, and falls back to its old `org_display_name` setting. Drop that column one release
  later.
- **`space-y-*` does nothing anywhere in the web app.** A `* { margin: 0; padding: 0 }` rule in
  `apps/web/styles/globals.css` outranks Tailwind v4's utilities, and 166 files use `space-y`. The
  new screens use `flex flex-col gap-*` instead. Fixing the rule would change spacing on many
  existing pages, so it's left for a separate change.
- **Product name stays in some places on purpose.** The setup page, the sign-in page for
  services (OIDC), analytics, and "learn more about Firstline" after signup still say Firstline,
  because they're about the product, not the organization.

## Found while testing

(Add notes here.)
