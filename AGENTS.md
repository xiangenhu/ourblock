# Repository guide

## Current architecture
- Product: 优城美市 · Our Block.
- Source of truth for the public showcase is `public/factsheet.html` and `public/teasers/about.html`.
- Before changing feature claims or counts, inspect `server/index.js`, `server/routes/posts.js`, `server/config.js`, `server/xapi/events.js`, `server/llm/gateway.js`.
- Confirm static mount order in the server before adding a public page; the two showcase paths must resolve as HTML before any SPA/auth fallback.

## Common commands
- `npm run start`: `node server/index.js`.
- `npm run dev`: `node --watch server/index.js`.
- `npm run test`: `node --test "test/**/*.test.js"`.

## Showcase invariants
- Both public HTML files include their own CSS, JavaScript, SVG and English/Simplified Chinese/Traditional Chinese translations. Do not add CDNs, network fonts or mandatory model calls.
- Translation keys are hashes of trimmed English source text. Update every included translation when wording changes; locale selection must support hash changes (`#en`, `#zh-CN`, `#zh-TW`, `#lang=...`) without reloading.
- The introduction has eleven timed scenes totalling exactly 120 seconds. Derive timing from `data-dur`, use one requestAnimationFrame loop, and preserve pause, seek, replay, clock, keyboard and reduced-motion behaviour.
- Framing exceptions apply to public showcase documents only. Preserve the application’s existing authentication, private API and mutation policies.
- Open-app links in embedded showcases open a new tab with `rel="noopener noreferrer"`. Keep both final CTA destinations valid.
- Impacts describe mechanisms rather than measured efficacy. Verify every displayed product count against an explicit registry.
- Syntax-check changed server JavaScript with `node --check`; parse inline showcase scripts with `@babel/parser` in script mode. Validate language changes, the 120-second sum, mobile/iframe geometry and playback in a browser.
