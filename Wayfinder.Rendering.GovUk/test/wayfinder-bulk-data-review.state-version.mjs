#!/usr/bin/env node
// Regression test: corrections to two rows save at the same time, and their responses can come back in
// either order. Each response carries the request's state version and the route buttons at that
// version. The page must keep the newest: an older response arriving last used to roll the hidden
// stateVersion back, so the next route click ("Check the file again") posted a stale version and was
// silently refused. Found live by Wayfinder.Exchange's Playwright journey.
//
// Drives the REAL script in a real browser, with the newer save's response returned first.
// Usage: node test/wayfinder-bulk-data-review.state-version.mjs

import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const scriptSource = fs.readFileSync(join(__dirname, '..', 'wwwroot', 'js', 'wayfinder-bulk-data-review.js'), 'utf8');
const { chromium } = createRequire(join(__dirname, '..', '..', 'Wayfinder.Editor.Client', 'package.json'))('playwright');

const actionBar = (version, actions) =>
  `<div data-wayfinder-action-bar data-wayfinder-state-version="${version}">` +
  actions.map((action) => `<button name="action" value="${action}">${action}</button>`).join('') +
  '<p data-wayfinder-action-bar-status role="status"></p></div>';

const markup = `<!doctype html><html><body>
<form method="post"><input type="hidden" name="stateVersion" value="5">
<div data-wayfinder-bulk-review data-wayfinder-bulk-review-api="/api" data-wayfinder-bulk-review-page-size="20"
     data-wayfinder-bulk-review-synced-label="Synced" data-wayfinder-bulk-review-pending-label="Pending"
     data-wayfinder-bulk-review-since-label="today">
  <div data-wayfinder-bulk-review-summary></div>
  <div data-wayfinder-bulk-review-controls hidden></div>
  <div data-wayfinder-bulk-review-rows></div>
  <div data-wayfinder-bulk-review-pagination hidden>
    <span data-wayfinder-bulk-review-page-status></span>
    <span data-wayfinder-bulk-review-prev-wrapper><a data-wayfinder-bulk-review-prev></a></span>
    <span data-wayfinder-bulk-review-next-wrapper><a data-wayfinder-bulk-review-next></a></span>
  </div>
</div>
${actionBar(5, ['recheck'])}
</form>
<script src="/wayfinder-bulk-data-review.js"></script></body></html>`;

const summary = {
  columns: [{ key: 'name', title: 'Name', role: 'Data', editable: true, visible: true }],
  totalRowCount: 2, errorRowCount: 2, warningRowCount: 0, acceptedRowCount: 0, dirtyRowCount: 0,
};
const rows = {
  rows: ['A', 'B'].map((rowKey) => ({ rowKey, currentValues: { name: '' }, hasError: true, hasWarning: false })),
  totalMatchingRowCount: 2, pageIndex: 0,
};

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? '  ok ' : 'FAIL'}  ${name}${ok ? '' : ` — ${detail}`}`);
  if (!ok) failures++;
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route('http://wayfinder.test/**', async (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === '/wayfinder-bulk-data-review.js') return route.fulfill({ contentType: 'text/javascript', body: scriptSource });
  if (pathname === '/api/summary') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(summary) });
  if (pathname === '/api/rows') return route.fulfill({ contentType: 'application/json', body: JSON.stringify(rows) });
  // Row A's save reached the server first (version 6) but its response is slow; row B's (version 7, which
  // also makes "commit" available) comes back first.
  if (pathname === '/api/rows/A/correct') {
    await new Promise((resolve) => setTimeout(resolve, 600));
    return route.fulfill({ contentType: 'text/html', body: actionBar(6, ['recheck']) });
  }
  if (pathname === '/api/rows/B/correct') return route.fulfill({ contentType: 'text/html', body: actionBar(7, ['commit', 'recheck']) });
  return route.fulfill({ contentType: 'text/html', body: markup });
});
await page.goto('http://wayfinder.test/');
const inputs = page.locator('[data-wayfinder-bulk-review-rows] input');
await inputs.nth(1).waitFor();
await inputs.nth(0).fill('Ada');
await inputs.nth(1).fill('Bob');
await page.waitForTimeout(2000);

const state = await page.evaluate(() => ({
  version: document.querySelector('input[name="stateVersion"]').value,
  actions: [...document.querySelectorAll('[data-wayfinder-action-bar] button[name="action"]')].map((b) => b.value).sort().join(','),
}));
check('the page keeps the newest state version when an older save responds last', state.version === '7', `stateVersion=${state.version}`);
check('an older save responding last does not bring back older route buttons', state.actions === 'commit,recheck', state.actions);
await browser.close();

console.log(failures === 0 ? '\nAll bulk-data review state version checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
