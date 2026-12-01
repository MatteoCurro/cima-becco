/** Sanity-check the official Playwright container against the lockfile. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { chromium, webkit } from 'playwright';
const require = createRequire(import.meta.url);
assert.equal(require('@playwright/test/package.json').version, '1.63.0',
  'Update the pinned Docker images together with the Playwright lockfile');
for (const browser of [chromium, webkit]) {
  assert(existsSync(browser.executablePath()), 'Browser not included: '+browser.name());
}
console.log('Bundled Chromium and WebKit are installed; no apt-get step required.');
