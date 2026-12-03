# Our Block U02

Production origin remains https://ourblock.xiangenhu.info. No new domain is required.

The canonical Studio SDK renders the common Google and capability-based Profile & AI panels. The backend uses a confidential S256 Google flow, browser-bound one-use state, opaque GCS sessions and authenticated encryption for AI receipts and grants. Existing numeric user IDs, roles, posts, points and profile fields are retained. Google subjects are bound to the existing verified email profile, with identity conflicts rejected.

Activation requires a confirmed gateway client ourblock with OAuth/SMTP/GenAI, OAuth callback /api/auth/oauth/callback and GenAI callback /api/ai/callback on the production origin. Bind SKO_CLIENT_ID, SKO_CLIENT_SECRET and GENAI_TOKEN_ENCRYPTION_KEY through Secret Manager, set SKO_ENABLED=true, APP_URL to the production origin and SKO_PROXY_ORIGIN/OAUTH_GATEWAY_URL to https://oauth.skoonline.org. Preserve all existing GCS and teacher/admin settings.

If JWT_SECRET was not explicitly configured, activating the secure binding derives an isolated signing key from the vault key. Previously development-signed sessions must sign in again once; account IDs and data remain unchanged. Modern Google sessions are opaque and durably revocable. Existing email flows remain available.

Personal AI settings require the modern authenticated session. A legacy session starts fresh Google sign-in before any AI authorization. The shared iframe handoff keeps receipts and refresh credentials on the server. Personal text choices persist across logout. Text-only requests can use the authorized personal connection; photo descriptions retain the existing app-provided vision path. Guest functionality and existing app-funded execution are preserved. Tests do not spend provider credits or send email.

Do not call U02 complete based on CI, merge or Cloud Run readiness. After binding, verify real Google login, identical local ID/admin access, logout and repeat login, anonymous denial, common Profile & AI dialog, and secure iframe setup. Provider credentials and consent must be handled through the user's central account controls.
