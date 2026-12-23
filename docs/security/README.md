# Security self-assessment: totals

Firstline was checked against two public OWASP standards by reading its code. This page gives
the totals. It is a self-assessment, not an audit by a third party, and it is not a
certification of any kind.

- Web app and API: self-assessed against OWASP ASVS 5.0.0 on 23 Dec 2026 at commit `bf9d19c3`.
  Level 1 for every chapter, plus Level 2 for V6, V7, V8, V14 and V16. V17 (WebRTC) has no
  Level 1 requirement and is not in the table.
- Phone app: self-assessed against OWASP MASVS 2.1.0, MAS-L1 and MAS-P testing profiles, on
  23 Dec 2026 at commit `bf9d19c3`. Code was read; no built app was tested on a device yet.

Nothing was built or run for these numbers, and no result was tried against a server. They
will change: fixes are in progress, and each sheet is checked again after them.

## What the statuses mean

| Status | Meaning |
| --- | --- |
| pass | The code does what the requirement asks; a file is named as evidence |
| not applicable | The requirement is about something Firstline does not have |
| organization | The organization that hosts the server has to do it |
| not built | Missing, and named below |
| open | Not met yet, or not verified yet. Open rows are counted here and not listed |

## Web app and API (ASVS 5.0.0)

| Chapter | Requirements | pass | not applicable | organization | not built | open |
| --- | --- | --- | --- | --- | --- | --- |
| V1 Encoding and Sanitization | 8 | 4 | 2 | 0 | 0 | 2 |
| V2 Validation and Business Logic | 4 | 1 | 0 | 0 | 1 | 2 |
| V3 Web Frontend Security | 8 | 2 | 0 | 0 | 0 | 6 |
| V4 API and Web Service | 2 | 0 | 0 | 1 | 0 | 1 |
| V5 File Handling | 4 | 2 | 0 | 0 | 0 | 2 |
| V6 Authentication | 35 | 13 | 6 | 1 | 1 | 14 |
| V7 Session Management | 18 | 5 | 1 | 0 | 3 | 9 |
| V8 Authorization | 7 | 2 | 1 | 0 | 0 | 4 |
| V9 Self-contained Tokens | 4 | 3 | 0 | 0 | 0 | 1 |
| V10 OAuth and OIDC | 5 | 3 | 1 | 0 | 0 | 1 |
| V11 Cryptography | 3 | 1 | 0 | 0 | 0 | 2 |
| V12 Secure Communication | 3 | 0 | 0 | 3 | 0 | 0 |
| V13 Configuration | 1 | 1 | 0 | 0 | 0 | 0 |
| V14 Data Protection | 9 | 1 | 0 | 0 | 2 | 6 |
| V15 Secure Coding and Architecture | 3 | 0 | 0 | 0 | 1 | 2 |
| V16 Security Logging and Error Handling | 16 | 3 | 0 | 2 | 2 | 9 |
| **All** | **130** | **41** | **11** | **7** | **10** | **61** |

## Phone app (MASVS 2.1.0)

42 rows, each with a status for iOS and for Android.

| Status | iOS | Android | Both |
| --- | --- | --- | --- |
| pass | 15 | 13 | 28 |
| not applicable | 9 | 10 | 19 |
| organization | 1 | 1 | 2 |
| not built | 3 | 3 | 6 |
| open | 14 | 15 | 29 |
| **All** | **42** | **42** | **84** |

Of the 29 open statuses, 12 are open only because the answer needs a built app on a device.

## Not built

Web app and API:

- A way back in after losing the second sign-in step (recovery codes, an administrator's
  reset). Built on a branch, not on `main` yet.
- Sign-out after a time without activity.
- A maximum session length an organization can set. Sign-ins last 30 days.
- A list where a person sees and ends their own signed-in browsers and phones.
- Written rules for valid input, a written list of data by protection class with rules for
  each class, written time limits for updating components, and a full inventory of logging.
- Server logs in one format a tool can read.

Phone app:

- An app lock, sign-out when idle, certificate pinning, and root or jailbreak detection.
- Reproducible builds.
- A screen to export or delete one's own account (an administrator does it on the web).
- A per-person choice of what other staff see in the staff list.

## What the hosting organization has to do

- Run the reverse proxy with TLS 1.2 or newer and a certificate browsers trust, and redirect
  http to https.
- Give video calls and offline sync `wss://` and `https://` addresses.
- Turn on two-step sign-in for every account (`REQUIRE_2FA_LOGIN`).
- Keep the server's clock in step, copy server logs to a separate system, and decide who reads
  them and how long they are kept.
- Publish its own staff privacy policy and terms.

The HIPAA and GDPR mapping drafts in [`../features/compliance/`](../features/compliance/) say
more about the organization's part.

## Reporting a problem

See [`SECURITY.md`](../../SECURITY.md).
