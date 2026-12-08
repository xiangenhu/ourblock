// Real browser CSP enforcement with local fixture transport; no external requests.
import assert from 'node:assert/strict';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createSecurityHeaders } from '../server/securityHeaders.js';

const app = express();
app.use(createSecurityHeaders(['https://allowed.example']));
app.get('/private', (_req, res) => res.type('html').send('<h1>Private fixture</h1>'));
app.get('/api/ai/callback', (_req, res) => res.type('html').send('<p>Callback fixture</p>'));
app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url))));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
try {
  for (const width of [1280, 768, 390, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    let remoteRequests = 0;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/harness' && ['https://allowed.example', 'https://untrusted.example', 'https://app.example'].includes(url.origin)) {
        const target = url.searchParams.get('target');
        assert.ok(['/private', '/factsheet.html', '/teasers/about.html', '/api/ai/callback'].includes(target));
        return route.fulfill({ contentType: 'text/html', body: `<iframe title="Preview fixture" style="width:100%;height:750px" src="https://app.example${target}"></iframe>` });
      }
      if (url.origin === 'https://app.example') {
        const response = await route.fetch({ url: base + url.pathname });
        return route.fulfill({ response });
      }
      remoteRequests++;
      return route.abort();
    });
    const page = await context.newPage();
    for (const path of ['/factsheet.html', '/teasers/about.html']) {
      await page.goto('https://allowed.example/harness?target=' + path);
      await page.frameLocator('iframe').locator('h1').first().waitFor();
    }
    // Public showcase documents support an arbitrary third-party host.
    for (const path of ['/factsheet.html', '/teasers/about.html']) {
      await page.goto('https://untrusted.example/harness?target=' + path);
      await page.frameLocator('iframe').locator('h1').first().waitFor();
    }
    await page.goto('https://app.example/harness?target=/api/ai/callback');
    await page.frameLocator('iframe').getByText('Callback fixture', { exact: true }).waitFor();
    for (const [parent, path] of [['https://allowed.example', '/private'], ['https://untrusted.example', '/private'], ['https://allowed.example', '/api/ai/callback']]) {
      await page.goto(parent + '/harness?target=' + path);
      assert.ok(!page.frames().some(frame => frame.url() === 'https://app.example' + path), 'disallowed frame must not load protected content');
    }
    assert.equal(remoteRequests, 0);
    await context.close();
    console.log(JSON.stringify({ width, allowedShowcases: 4, sameOriginCallback: 'PASS', deniedFrames: 3, externalRequests: 0 }));
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}

