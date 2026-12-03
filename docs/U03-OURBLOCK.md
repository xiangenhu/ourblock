# Our Block U03 SSO adapter

## Status and acceptance boundary

This change implements the cross-domain pilot adapter for
https://ourblock.xiangenhu.info using the existing registered `ourblock` client.
It does not claim live cross-domain acceptance until deployment and an actual
same-browser journey are recorded in the master inventory's U03 SSO tab.
No new domain, secret, provider grant or paid inference is created by this code.

## Identity and application data

The existing confidential start/code/token contract uses the exact callback
`/api/auth/oauth/callback`, S256 PKCE and one-use browser-bound state. Ordinary
login no longer sends `expected_email`: that parameter remains confined to the
separate GenAI consent-renewal handoff. Both verified Google and verified central
password identities are accepted, with a stable central subject and active,
issuer/audience/subject/expiry-checked central session required before provisioning.

The app adapter links the stable subject to the existing numeric GCS user ID.
First linking reads all user objects strictly; unreadable or ambiguous ownership
fails closed. A subject-owner index and existing generation-precondition user and
email-index writes make repeated/concurrent provisioning idempotent. The default
new role remains `resident`. Existing official verification, administrators,
roles, points, posts, profile, home, badges and ownership remain local. Incoming
gateway roles and synthetic testing contexts are ignored. Conflicting Google/email
identities and a deleted linked owner require review; they are not silently merged.

## Browser flow and sessions

The SPA always consumes canonical `/sdk/studio.js` and `/sdk/studio.css`. After
`/api/auth/me` confirms an anonymous session, the central SDK may start a single
top-level prompt-none attempt. It preserves the full intended path/query/fragment
for this hash router. The backend validates it again and retains it in the existing
one-use state transaction. An encrypted, narrow HttpOnly retry cookie preserves the same
destination when no central session exists and the user chooses manual email or
Google sign-in. Success and explicit logout clear that retry intent. Public
factsheets/teasers, iframes, LTI, callbacks and credential-bearing URLs are excluded
by the central navigation engine. The automatic backend route also rejects iframe
requests and enforces attempt/logout guards independently of browser storage.

The browser receives only the app's Secure/HttpOnly/Lax opaque cookie, capped by
the central expiry. The central handle stays in an authenticated-encrypted GCS
record bound to that exact local session and owner. Protected API requests refresh
the local account and introspect the central handle each time, without positive
caching. Wrong issuer, audience, subject, expiry, owner, disabled user or revoked
central parent denies access. Outages fail with 503. Invalid supplied sessions
cannot fall through to the app's pre-existing guest AI execution path. Public
HTML/showcase documents remain available during authentication outages.

## Logout and GenAI boundaries

“Sign out of this app” durably revokes the local opaque record before attempting
the application-scoped central revoke; gateway failure cannot restore that local
cookie. Backend and SDK navigation guards prevent immediate automatic sign-in.
The Studio-scoped server operation requires an active bound app session and a
successful gateway revoke before reporting success. Legacy/unbound sessions get
409 for Studio scope. A fleet-wide logout product claim remains disabled until
all downstream applications enforce the revocation policy.

SSO stores no AI credentials in identity tokens and does not grant personal AI
access. Existing encrypted receipts, explicit app-scoped iframe consent, personal
text selection, image execution policy and grants keep their separate lifecycle.
No inference or connection check runs as part of authentication tests.

## Validation and outstanding gates

Local tests cover stable identity/data preservation, concurrent provisioning,
conflicts/unverified/disabled/deleted users, encrypted binding, wrong claims,
central revocation, scoped logout/outages, invalid-session guest fallback denial,
safe hash destinations, return-cookie expiry/transplant, real HTTP state/PKCE
and replay/cancellation callbacks, and backend-confirmed SPA bootstrap. Existing
footer/login/account/GenAI iframe and GCS race regressions remain in the suite.
The existing bucket-backed full API suite still requires its isolated test bucket;
it must be reported as skipped when no bucket is configured.

Remaining gates include actual live cross-domain navigation and return/hash
restoration, first-time versus existing-account evidence, app-only and central
logout across the live pilot, mobile, account switching and the complete negative
matrix. Pre-migration opaque/JWT email sessions retain their U02 contract and do
not acquire central revocation retroactively; normal SSO sessions use the bound
contract. Legacy cutover and full fleet acceptance remain separate gates.


### Anonymous recovery and renewed central sessions (2026-12-04)

A validated `prompt=none` callback with `login_required` completes the pending automatic attempt and clears only its short-lived guard. The manual login landing cannot initiate another automatic check, even if guard cookies are unavailable. A later fresh application entry can recognize a session renewed elsewhere. Explicit application sign-out suppression remains in force. Our Block also remembers a safe requested hash destination before choosing manual fallback. Added regression checks failed before the fix and pass after it; live cross-domain reentry verification remains pending deployment.
