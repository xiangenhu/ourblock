# Our Block — Studio engineering evidence

Initial evidence date: 2026-12-06T14:33:12.535491+00:00.

## Independent statuses

- A. U00 engineering readiness: READY — identified application, pinned specifications, authorized GitHub/local/Cloud Run tools.
- B. Initial audit completeness: COMPLETE AS AN INITIAL EVIDENCE AUDIT — all twenty standards classified; missing acceptance is recorded per gate. This is not full acceptance execution.
- C. U01–U20 compliance: INCOMPLETE — no new full production compliance claimed.

## Identity and baseline

- Application: 优城美市 · Our Block; inventory Platforms row 32, entry 17.
- Repository: https://github.com/xiangenhu/ourblock ; main/source: `2a3167d508f79f6cc64c97acc8d7a2b149bd8f4d`.
- Checkout clean before engineering; local baseline equals remote main. Terminal/CLI GitHub authentication unavailable; connector supplies authorized writes.
- Production: https://ourblock.xiangenhu.info ; Cloud Run `socraticplayground/europe-west1/ourblock`.
- Cloud Run Ready CONDITION_SUCCEEDED, update 2026-12-04T07:55:13.611451Z, image tag equals source SHA above.
- Existing gateway client `ourblock`; `SKO_ENABLED=true`, canonical origin, existing secret-backed client/encryption bindings. Values never belong in this record.
- Public checks: /healthz 404; /api/health 200 JSON with integrations configured (not successful integration acceptance); root/factsheet/teaser 200, no CSP or X-Frame-Options. No deep production check invoked.
- Existing draft PR11 `codex/human-agency-messaging` is preserved; no duplicate messaging implementation.
- Prior exact-head U04 run https://github.com/xiangenhu/ourblock/actions/runs/47292732112 successful; footer run 47292731885 successful. Historical tracker evidence retained, not relabelled fresh.
- Baseline isolated tests: 77 total, 60 pass, 17 GCS integration skips, zero failures. No production writes, messages or paid inference.

## Central specification integrity

- Central main SHA: `0858fe1823dbbe9bdd6059d1b2a6fd70e32c76d9`.
- Manifest blob: `1e80b68253f8f0a4edf808dfb8a2cf1a053b16f9`; U00 blob: `9e4e466f93eb98d30d814b6c49f29c17cd911284`.
- All eight recovered documents match recorded byte lengths and Git blob hashes; U01–U20 covered exactly once. Recovered text is distinct from formal approval; this invocation authorizes routine app engineering.
- Main contains E01–E08 recovered instructions only; no E09 executable skill. Central PR1 drafts have incompatible provisional mapping and are not authoritative. Only E09-specific work is blocked on a reconciled definition.
- No duplicate central skills installed in application. Canonical SDK/CSS consumption retained. Exact metadata for every retrieved applicable standalone/grouped specification is in `docs/STUDIO_SPECIFICATION_BINDING.json`; no specification contents or skills are installed in this app.

| Group | Standards | Central blob SHA |
|---|---|---|
| E01 | U01, U04, U05 | `54f6a282e42c83275afbf04712ba0d99525bd468` |
| E02 | U02, U03, U12, U13, U14 | `794eecddab25810289d5d09241215d0450c2d83f` |
| E03 | U06, U07 | `89ec45afc588f87f2805d13e9c0914b1ae154724` |
| E04 | U08, U09, U17 | `32dfe1e74e3f2c31c5cc647801c98fb01a59efc0` |
| E05 | U10, U11 | `185a1892bbcd583ec4d9254d4dc87782775eba8b` |
| E06 | U15, U16 | `25823a9de37b43af8bde0648ff80fd65b4326063` |
| E07 | U18 | `3f9667c37163286b500e9bff29afd1545bd8529b` |
| E08 | U19, U20 | `129789006b9e97d6044826f5a9ed3af13ca2cf31` |

## Initial per-standard audit

| Standard | Group | Classification | Evidence and remaining acceptance |
|---|---|---|---|
| U01 | E01 | Partially implemented | Canonical footer binding and both public showcase routes present; earlier public browser evidence in tracker; no private anti-framing or narrow showcase CSP. Fresh authenticated acceptance pending. |
| U02 | E02 | Partially implemented | Canonical login adapter, Google/email paths, one-time browser-bound callback; 60 baseline tests pass. Real callback/account-switch acceptance pending. |
| U03 | E02 | Partially implemented | Top-level recognition, PKCE, secure opaque cookies, durable session binding, scoped revocation. Cross-domain live synthetic acceptance pending. |
| U04 | E01 | Partially implemented | Canonical header/native navigation, language, themes, help/profile handlers; feedback explicitly unavailable. Prior U04 CI 47292732112 successful. |
| U05 | E01 | Partially implemented | Canonical matched Studio CSS referenced; native themes retained. Fresh computed-style/contrast/isolation acceptance pending. |
| U06 | E03 | Partially implemented | Encrypted persistent grant storage and central profile modal exist. Capability manifest missing; UI admits text only, despite vision and speech call sites. |
| U07 | E03 | Partially implemented | Actual call sites: llm/gateway.js text+image; routes/tts.js speech; ai.js classification/description; routes/help.js; i18n.js translation. Personal text execution still proxies/catalog-fetches per call; independent tier/access profiles and direct credential contracts pending. |
| U08 | E04 | Implementation required | No browser observation adapter or dedicated authorized BUG dispatch. Raw provider-error text can reach errors/logs. |
| U09 | E04 | Implementation required | Header declares BugFix unavailable; no report receipt/status backend. |
| U10 | E05 | Partially implemented | Content-hash i18n, GCS registry/CAS, dictionaries and persisted locale exist. Public register can trigger paid background translation; cache/concurrency isolation acceptance incomplete. |
| U11 | E05 | Partially implemented | Existing contextual help, click/Double Shift and GCS cache retained. Live role isolation, fallback and authorized-funding gates incomplete. |
| U12 | E02 | Partially implemented | Legacy account/SMTP gateway wrapper and central email entry exist. Mock send/rate/idempotency/recipient acceptance incomplete; no real sends performed. |
| U13 | E02 | Partially implemented | Existing TEACHER_EMAILS allowlist and secret-backed central session; no new bypass. Verified OAuth-only administrator acceptance and spoof/revocation negative tests incomplete. |
| U14 | E02 | Implementation required | No dedicated synthetic actor/effective-role testing subsystem found. Real accounts must not be impersonated as fixtures. |
| U15 | E06 | Partially implemented | Existing GCS-only namespaced store, generation-pinned reads and CAS. Production resource siais/ourblock; registry/path-isolation tests incomplete; no migration authorized. |
| U16 | E06 | Partially implemented | Existing Main xAPI client, taxonomy and filtered reads. Dedicated BUG/WorkBuddy bindings not verified; no retry/idempotency/receipt gate satisfied. |
| U17 | E04 | Blocked by an external dependency | No verified authorized BUG read/receipt contract or coordinated WorkBuddy maintenance workflow; do not activate a duplicate scheduled agent. |
| U18 | E07 | Blocked by an external dependency | Existing app-funded paths preserved. No verified central subscription/entitlement/budget contract for this app; no new funding/payment activation. |
| U19 | E08 | Partially implemented | App is verified inventory member 17; repository/domain/client/resource mapping established. Full central registry validation/audit/rollback is centrally owned. |
| U20 | E08 | Not applicable | No graduation/federation activation requested for this active app. Central dry-run lifecycle remains unverified; no membership/data/credential changes permitted by inference. |

## Correction 1 — health diagnostics (E06/U15; E03/U07 funding safety)

- /healthz now returns cheap non-cached JSON before session/storage middleware.
- Existing /api/health remains shallow by default; any deep parameter requires existing server-side administrator authorization before storage or AI diagnostics.
- Tests exercise shallow endpoints and every deep-query spelling; outbound calls fail the fixture.
- Local result after change: 78 tests, 61 pass, 17 GCS integration skips, zero failures.
- PR16 https://github.com/xiangenhu/ourblock/pull/16; source commit `568a3e99f8a302d083d688dde11310af14744a71`; merge `3aae1cfb8e04a213c50ef2adb11be3b89e13f430`.
- Both exact-head Actions workflows passed: 47661575459 and 47661575488 (unit plus synthetic desktop/tablet/mobile and native four-width UI regressions).
- Established Cloud Build `6a57b60b-d26f-4b65-a546-e7f460a2a50c` succeeded; Cloud Run Ready at 2026-12-06T14:35:58.279460Z with the exact merged image tag.
- Live `/api/health` returns 200 JSON/no-store; anonymous `/api/health?deep=1` returns 401. No paid probe was run.
- `/healthz` still receives Google's branded HTML 404 on both service/custom domains after deployment. This is consistent with Google Frontend reserved-z-path behavior (Google issue 554732235). Use `/health` for public monitoring; retain `/healthz` as a container alias. PR17 commit `aacf9dc5bde48e35e439fa5727779883c9b514c3`, merge `84425d485542dc6ff81db99aa10a739040a5ac22`; both Actions workflows passed (47661958868 / 47661958839); Cloud Build `778063de-8c4f-4deb-856a-b47de958a1d8` succeeded. Public `/health` subsequently verified 200 JSON/no-store on 6 December 2026; the external monitoring route is `/health`.
- Local Chromium executable is incomplete; local browser execution could not start. Actual Actions Chromium regressions passed; no local browser pass claimed.

## Engineering queue

1. Commit/test/deploy correction 1 and verify shallow health + anonymous deep rejection.
2. E01: private anti-framing and narrow public showcase framing; check SDK and previews.
3. E03: actual text/vision/speech manifest against central schema; direct execution only through a verified secure contract.
4. E04/E06: verify dedicated BUG/WorkBuddy contracts before routing telemetry; never use Main as a substitute.
5. E05: bounded translation registration and contextual-help cache safety using existing runtime.
6. E02: synthetic role/administrator negative tests with preserved identity boundaries.
7. E07/E08: retain per-gate central dependency records, registry evidence and non-activation boundaries.

## Correction 2 — E01 / U01 framing boundaries

- Exact public `/factsheet.html` and `/teasers/about.html` get restrictive content CSP and frame ancestors from the authoritative inventory's 47 distinct HTTPS origins, verified 6 December 2026. Wildcards, credentials, paths, duplicate origins and HTTP are rejected. The list is app policy data, not a second generic SDK.
- Other routes deny framing. The existing `/api/ai/callback` remains same-origin-only and retains its stronger callback CSP. Caller-supplied Origin/Referer cannot widen the policy.
- Public showcase routes run before account/GCS/AI middleware. No content rewrite or PR11 overlap.
- Local tests: 80 total, 63 passed, 17 GCS-dependent skips, zero failures. Actual CSP browser enforcement fixtures added to existing CI at 1280/768/390/320: two permitted showcases, permitted same-origin callback, and three denied cross-origin/private frames. No external transport or paid calls.
- Canonical SDK/CSS were both observed at matched `2.0.0-u05.2`; no asset pin or fork introduced. Central gateway source reference inspected at `5677b0ecd4b357ec7f1bbee80b32b712798e6c40`; fleet-standard `22d19f1343e810d320b9f6fa2f7f3a9460fe3edd`, PR10 merged. AlwaysAI20 reference main `8f09a68021c06daec39ed4ce8c2a4688bb57abef`. These references do not change the pinned engineering-specification revision.
- PR18 source `9bd8432dcd716750a329f6fd335563d41bc7b275`, merge `eab3bf0a64e47658ef6ab0ea0a6156b8a9ef7efb`; workflows 47668629522 and 47668629503 PASS, including 24 actual Chromium CSP cases. Cloud Build `503f37c7-2a69-4a48-93b9-c646cbb74a19` succeeded. Live root DENY/CSP and both public pages with exact allowed origins verified. Full U01 remains partial, including authenticated and live cross-app directory acceptance.

## Correction 3 — E03 / U06–U07 app capability contract

- Added app-owned versioned `ai-capabilities.json`: text generation, image understanding (not image generation), speech synthesis. All are optional to civic participation; manual input, heuristics and written help remain available.
- Public `GET /api/ai/requirements` reports the immutable manifest and SHA256 `8cd69bbbd9d68e9b8d0456c9b92f214c5f05e685fe7265fc25c6bd00bd9bf066` before account middleware. Strict app validation rejects unsupported operations/modalities and credential-bearing fields. No declaration grants an entitlement or selects a payer.
- The actual shared callLLM path now derives capability/task tier from server feature metadata and checks image formats and output budget before credentials/network. Covers classify, compose, compose-style, resolution-story, Help, translation and operator diagnostics. Speech is declared from the existing separate TTS adapter; its profile integration remains open.
- Independently validated the manifest using Python jsonschema against the live central Draft7 schema. Source/negative HTTP tests: 84 total, 67 PASS, 17 GCS skips, zero failures; no paid calls. Admin manifest changes use the existing repository review/CI/rollback workflow.
- Existing central login/profile, current model selections and funding remain intact. U06/U07 remain PARTIAL: independent persistent capability/tier selections, verified user-authorized direct execution, all-mode entitlement enforcement and authenticated acceptance are not implemented by a public manifest.
- Verified gateway direct personal execution contract exists (`genai/docs/DIRECT_EXECUTION.md`, reference main5677b0ecd4b357ec7f1bbee80b32b712798e6c40). Hosted shared keys are explicitly not exportable without delegated budget enforcement. Do not claim that absent credentials or a manifest create a supported Studio-funded direct service. Do not copy a common SDK/engine into this app to evade the central-architecture constraint.
- PR19 source `6232c40a5ca4271ce97216fdcac2231d576d06b3`, merge `301608870451bdaac0eb53973e545b037d76353b`; Actions47669292513 and47669292550 PASS; Cloud Build71e1862d-1b28-49de-a132-c0ab269a4183 succeeded. Live requirements endpoint returned HTTP200 with the exact manifest hash and all three operations. No live inference or new consent was exercised.

## Correction 4 — E03 / U07 token measurement integrity

- Personal completion returned `prompt`/`completion` while accounting expected `prompt_tokens`/`completion_tokens`, silently accumulating zero. The adapter now projects canonical measured fields; the accumulator also accepts the existing legacy and gateway conventions.
- Missing, partial or invalid usage is explicitly unknown. Known numeric totals accumulate only measured counts; per-account/model unknown-coverage counters distinguish missing reports from true reported zero. Provider-reported totals are preserved, including additional reasoning-token usage. No historical user records are rewritten and no savings are claimed.
- Mocked personal-completion adapter test plus normalization/rollup tests: 88 total, 71 PASS, 17 GCS-dependent skips, zero failures. No provider calls, paid benchmarks, prompt storage or production usage writes.
- PR20 source `4247328826f6f5c0b09339f267590b6f9c1eb9e2`, merge `e6d918fbf99593bc72fd75a2274c89a832094437`; Actions47669760272 and47669760285 PASS. Cloud Run Ready at2026-12-06T15:57:04.671489Z, image tag exact merge SHA. Production accounting mutation remains untested without an authorized synthetic inference context; no live accounting acceptance claimed.

## Correction 5 — E05 / U10 translation registry integrity

- Recompute SHA256 source hashes on the trusted backend; reject mismatched hashes, malformed strings and oversized batches before GCS access. Deduplicate the request and preserve canonical trimmed English/hash semantics.
- GCS generation conflicts previously accumulated abandoned `fresh` results across retries, potentially repeating background translation for another writer successful registration. Each CAS transform now resets its result; only the committed attempt can return newly registered strings. Existing translations survive retries.
- Local tests:91 total,74 PASS,17 GCS skips,zero failures. Synthetic CAS-loss fixture proves no repeated new-string authorization. Invalid-input tests assert zero storage writes; no paid translation or cache warming performed.
- Existing dictionaries, locale persistence, translation paths and funding are preserved. U10 remains partial pending full cache/locale/role/device and live GCS acceptance.
- PR21 source `50b916fb8b4dd08af7c21e2797aff134801fbcfc`, merge `8bf1c42065b804cb6ae641a39fe2bb35a393d672`; Actions47670197239/47670197195 PASS; Cloud Run exact image Ready2026-12-06T16:01:08.206262Z. Seven additional browser/server hash fixtures (English/Chinese/Vietnamese/Arabic/emoji/trim/long input) passed without external calls. After exact image confirmation, a deliberately invalid hash returned HTTP400 with the controlled mismatch message, before registration/storage/translation. No valid source string or production record was written.

## Correction 6 — E04 / U08 and E06 / U16 error and actor privacy

- Native OpenAI-compatible/Anthropic/Gemini, Studio proxy, speech and LRS failure paths no longer copy raw upstream response bodies into user-facing errors or logs. Native transport/parser errors are projected to safe provider/status failures. Speech returns a generic failure without upstream details.
- Future xAPI actor envelopes keep the stable pseudonymous account ID and omit unnecessary display names; no historical records or stream locations are modified.
- Mocked native provider/Studio/LRS failures and real isolated speech HTTP responses verify no body reads or synthetic-secret leakage. Actor fixture verifies names/emails are absent. Local95 tests:78 PASS,17 GCS skips,zero failures. No LRS/provider traffic, paid calls or production learning writes.
- This does not implement automatic observation, manual feedback receipt/status or maintenance. Dedicated authorized BUG/WorkBuddy configuration remains unverified; Main is never substituted for BUG.
- PR22 source `f0a6f21a722c660d134bc9de4bf194ae72623b50`, merge `506e6980ae41808518d29c9e5eecbf1ba0a69ae7`; Actions47671286871/47671286887 PASS and established Cloud Build deploy check succeeded. Public health remains200/no-store. Fresh Cloud Run metadata re-read did not complete reliably; exact post-release metadata confirmation and real authenticated LRS receipt acceptance remain open. No intentional production upstream errors or LRS writes were generated.

## Correction 7 — E03 / U07 revoked personal selection fails closed

- An explicit personal selection with a revoked or incomplete grant previously returned null, allowing the caller to use app-funded AI. It now raises AI_UNLINKED409 before any gateway/provider request.
- A disconnect followed by a late selection update cannot revive authorization or silently switch payer. Explicit existing app mode remains available; no existing sponsorship, keys or quotas are changed.
- Local97 tests:80 PASS,17 GCS skips,zero failures. Synthetic revoked/incomplete grant and disconnect/selection race tests assert zero outbound calls. Live consenting-account behavior is pending the requested synthetic account.
- PR23 source `af144a81f1c95a71b10d1b0474399966d0e01095`, merge `065f00f70dc36ffb0ed1c033539aa97995af5a6f`; Actions47678449636/47678449662 PASS; established Cloud Build deploy check succeeded. Full live personal-consent/revocation behavior remains pending synthetic-account acceptance.

## Remaining per-project acceptance and decisions

| Group | Remaining gate | Boundary / next concrete action |
|---|---|---|
| E01 / U01,U04,U05 | Partial | Public header/footer/native/browser fixtures and framing verified as recorded; full live directory/contrast/theme/authenticated-role acceptance remains. Retain the central engine and native civic interface. |
| E02 / U02,U03,U12,U13 | Partial | Existing PKCE/session/account preservation and negative synthetic fixtures pass. An existing synthetic Studio account identifier was requested for actual authenticated callback/SSO/admin/SMTP acceptance. Do not use real resident data or send test mail. |
| E02 / U14 | Implementation required | No full synthetic-role sandbox is present. Central source searches found presentation/standards documentation, not a verified backend role-test protocol. A shared actor/effective-role/isolation contract is needed before wiring an app adapter; do not create a parallel impersonation mechanism or grant real privileges. |
| E03 / U06,U07 | Partial | Central createAppAIProfiles exists as an unmounted backend repository module requiring trusted authority/model/consent adapters; the modal adapter exists. A consumable shared backend integration and dated exact-model compatibility authority must be reconciled with the no-vendoring rule before app integration. The existing personal direct-export protocol exists, but cannot export shared hosted keys or replace delegated budgets. No new funded/direct entitlement is activated. |
| E04 / U08,U09,U17 | Implementation / external dependencies | Safe error projection is improved; automatic observation and report/status adapters remain. Main LRS is configured, but dedicated BUG and WorkBuddy bindings/authorized receipts are not verified. Do not invent routes, substitute Main, or start a duplicate maintenance schedule. |
| E05 / U10,U11 | Partial | Native content hashes/CAS integrity, locale/help browser fixtures pass. Full cross-device GCS cache and authenticated-role acceptance remains; no paid cache warming performed. |
| E06 / U15,U16 | Partial | Existing generation-pinned GCS/CAS and stable account namespace are retained; Main xAPI actor/error privacy is corrected. Live isolated GCS permissions/concurrency/rollback and dedicated-stream receipt tests require authorized resource/test context. No resource migration or IAM changes. |
| E07 / U18 | External dependency | No verified app-scoped delegated Studio budget/subscription authority. Preserve existing app funding; sandbox checkout/quota acceptance cannot be invented from a public manifest. |
| E08 / U19,U20 | Partial / N/A | Authoritative tracker updated with all20 independent classifications, source/PR/deployment evidence. Active membership remains47; no candidate, graduation, federation, transfer or retirement activated. |
| E09 | Specification gap | Main0858fe1823dbbe9bdd6059d1b2a6fd70e32c76d9 has E01–E08 recovered sources only. PR1 nine-group drafts conflict with the recovered mapping. Require a published reconciled E09 definition; do not infer its requirements. |

These are per-gate findings, not a global BLOCKED application status. Source/test/merge/deployment/public runtime/private acceptance remain separate. No full U01–U20 completion is asserted.

## Correction 8 — E01 / U05 native Light/Dark/System appearance

- The central header native theme adapter previously offered only Light/Glass. It now offers persistent Light/Dark/System plus the existing native Liquid Glass appearance; no duplicate picker or common component is created.
- Native dark surfaces map to canonical Studio surface/text/accent/border tokens. Existing native light/glass palettes and unique civic visualizations remain. First-paint settings, invalid/private-storage fallback and live OS changes are handled by the thin app preference adapter.
- Local100 tests:83 PASS,17 GCS skips,zero failures. Added native Chromium acceptance for all four choices, system dark/light transitions, draft preservation and dark-input contrast>=4.5 at1280/768/390/320. Screenshots are synthetic fixtures, not production identities.
- PR24 source `d05dce36187fa61a53356878e891f4986c970c17`, merge `af7138171952596dae156fd44a3c9741d9b98752`; Actions47679128233/47679128184 PASS. All four widths passed every mode, live OS transitions and draft retention; measured native dark-input contrast13.6144:1. Established Cloud Build9236cfc4-a1b9-45f4-a7cf-71409ab53cb0 succeeded; Cloud Run exact image Ready2026-12-06T17:28:48.672160Z. Final public HTML/JS/CSS/showcase bytes match reviewed source. Full computed-style/contrast acceptance across every native role/view remains partial.

## Release evidence — 7 December 2026, 01:30 Hong Kong time

- Eight corrections released through nine source PRs16–24 (health uses PR16+17). Functional release main `af7138171952596dae156fd44a3c9741d9b98752`; exact image tag independently confirmed Ready. The subsequent evidence-only commit does not change runtime code.
- Final isolated regression:100 tests,83 PASS,17 explicitly skipped GCS integration tests,zero failures. Both final PR24 Actions workflows succeeded. Native Chromium1280/768/390/320 verifies common controls, all four appearance choices, OS transitions, draft preservation, sample dark contrast, Help click/keyboard/input safety, profile/account/logout and frame isolation.
- Final read-only public delivery: health200 JSON/no-store; deep diagnostics401 anonymously; requirements200 with exact hash; root/JS/appearance/CSS/factsheet/teaser exact bytes; private DENY and both public pages allow exactly the current47 inventory origins. Canonical JS/CSS both2.0.0-u05.2. Evidence in `docs/STUDIO_LIVE_EVIDENCE_2026-12-07.json`.
- No paid inference, test mail, valid production content registration, learning/LRS writes, IAM/domain changes, new funding, real-user role grants, resource migration or graduation performed. The rejected i18n hash request returned400 before storage.
- U00 readiness READY; initial20-standard evidence audit COMPLETE; full application compliance INCOMPLETE. Source and public evidence never substitute for actual authenticated/provider/LRS/GCS acceptance.
- Still required: existing synthetic Studio account for authenticated acceptance; verified shared backend distribution/authority adapters for complete capability profiles and synthetic-role isolation; dedicated authorized BUG/WorkBuddy routes/receipts; delegated funded execution/subscription authority; a reconciled central E09 definition. Ordinary app-source gaps remain recorded per standard rather than marked globally blocked.
