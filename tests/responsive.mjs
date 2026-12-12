// Optional responsive checks against a running or packaged LXR server.
//   BASE=http://localhost:5173 CHROMIUM=/path/to/chrome node tests/responsive.mjs
import assert from 'node:assert/strict';
const { chromium } = await import('playwright-core');
const base = process.env.BASE ?? 'http://localhost:5173';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await page.goto(base + '/discover');
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  const nav = await page.locator('.mobile-nav').boundingBox();
  assert.ok(nav && nav.y + nav.height <= 844.5);
  await page.goto(base + '/play/prism');
  await page.waitForSelector('.game-pad');
  await page.locator('[aria-label=Pulse]').tap();
  await page.locator('.scoreboard').filter({ hasText: '1 / 9' }).waitFor();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  const actions = await page.locator('.touch-actions').boundingBox();
  assert.ok(actions && actions.y + actions.height <= 390.5);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 844);
  console.log('Responsive portrait, touch action and rotated landscape checks passed');
} finally {
  await browser.close();
}
