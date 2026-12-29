// Run only against the disposable demo. Creates one temporary notebook.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';

const { origin, protocol, host } = new URL(process.argv[2] || 'http://localhost:10000');
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
const check = expect.configure({ timeout: 20_000 });
const editor = (page) => page.getByRole('textbox', { name: 'Document editor' });
const errors = [];
const sockets = [];
try {
  const desktop = await browser.newPage();
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  for (const page of [desktop, mobile]) {
    page.on('pageerror', (error) => errors.push(error.name));
    page.on('websocket', (socket) => sockets.push(socket.url()));
  }
  const ready = await desktop.request.get(origin + '/ready', { timeout: 120_000 });
  assert.equal(ready.status(), 200);
  assert.equal((await ready.json()).status, 'ready');
  await desktop.goto(origin);
  await desktop.getByRole('button', { name: 'Try live editing', exact: true }).click();
  await check(desktop.getByText('Live collaboration', { exact: true })).toBeVisible();
  await editor(desktop).fill('Team notes');
  const link = new URL(desktop.url());
  assert.ok(link.hash.startsWith('#key='));
  const api = origin + '/api' + link.pathname;
  assert.equal((await mobile.request.get(api)).status(), 404);
  assert.equal(
    (await mobile.request.get(api, { headers: { Origin: 'https://example.org' } })).status(),
    403,
  );
  await mobile.goto(link.href);
  await check(editor(mobile)).toContainText('Team notes');
  await check(desktop.getByText('2 people in this document')).toBeVisible();
  await editor(mobile).click();
  await editor(mobile).press('ControlOrMeta+End');
  await editor(mobile).pressSequentially(' from mobile');
  await check(editor(desktop)).toContainText('from mobile');
  await check(desktop.getByTestId('database-save-status')).toHaveText('Saved for this session');
  const download = desktop.waitForEvent('download');
  await desktop.getByRole('button', { name: 'Download text' }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), 'Team notebook.txt');
  const text = await readFile(await file.path(), 'utf8');
  assert.equal(text.trim(), 'Team notes from mobile');
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const expected = (protocol === 'https:' ? 'wss://' : 'ws://') + host + '/collaboration';
  assert.ok(sockets.length >= 2 && sockets.every((url) => url === expected));
  assert.deepEqual(errors, []);
  console.log(
    'Demo passed readiness, access checks, desktop/mobile sync, presence, save and export.',
  );
} finally {
  await browser.close();
}
