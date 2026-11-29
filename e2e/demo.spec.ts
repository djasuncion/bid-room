import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

let problems: string[] = [];
let outside: string[] = [];

test.beforeEach(async ({ page }) => {
  problems = [];
  outside = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.host !== 'localhost:4110') outside.push(request.url());
  });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
  expect(outside).toEqual([]);
});

const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();

async function openWorkspace(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip replay' }).click();
}

async function noSeriousAccessibilityProblems(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

test('the replay can be watched to the end', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Replay of a saved run')).toBeVisible();
  await expect(page.getByText('Demo data. Not legal or procurement advice.')).toBeVisible();
  const started = Date.now();
  await expect(page.getByRole('button', { name: 'Open the workspace' })).toBeVisible({ timeout: 30_000 });
  expect(Date.now() - started).toBeGreaterThan(14_000);
  await noSeriousAccessibilityProblems(page);
});

test('reduced motion shows the whole replay at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Open the workspace' })).toBeVisible({ timeout: 3_000 });
});

for (const width of [1440, 375]) {
  test(`page 47 is two clicks away at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 375 ? 740 : 900 });
    await openWorkspace(page);
    await page.getByRole('button', { name: 'Show me' }).click();
    await expect(page.getByText('Tender, page 47')).toBeVisible();
    await expect(page.getByTestId('reason')).toHaveText('Expires 2027-06-01, 14 days before 2027-06-15.');
    await expect(page.getByText('This certificate expires on 1 June 2027.')).toBeVisible();
    await expect(page.locator('[data-ready="true"] [data-highlight]').first()).toBeAttached({ timeout: 20_000 });
    const marked = await page.locator('[data-highlight]').evaluateAll((spans) => spans.map((s) => s.getAttribute('data-text')).join(' '));
    expect(marked.replace(/\s+/g, ' ')).toBe('The tenderer must hold a chemical handling safety certificate that is still valid on the closing date.');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expect(page.getByTestId('reason')).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('This certificate expires on 1 June 2027.')).toBeInViewport({ ratio: 1 });
    await noSeriousAccessibilityProblems(page);
    await page.screenshot({ path: `test-results/page47-${width}.png` });
  });

  test(`every view fits and is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openWorkspace(page);
    for (const name of ['Requirements', 'Draft', 'Review', 'About']) {
      await tab(page, name);
      const overflowing = await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('main, main div, main ul, main ol, main section')]
          .filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'visible')
          .map((el) => `${el.tagName} ${el.className}`),
      );
      expect(overflowing, name).toEqual([]);
      await noSeriousAccessibilityProblems(page);
      await page.screenshot({ path: `test-results/${name.toLowerCase()}-${width}.png` });
    }
  });
}

test('each draft sentence opens its source, and a weak answer links to the draft', async ({ page }) => {
  await openWorkspace(page);
  await tab(page, 'Draft');
  const sentences = page.locator('details');
  expect(await sentences.count()).toBeGreaterThan(20);
  expect(await page.locator('details:not(:has(blockquote))').count()).toBe(0);
  await sentences.first().locator('summary').click();
  const link = sentences.first().locator('blockquote a');
  await expect(link).toBeVisible();
  expect((await page.request.get((await link.getAttribute('href'))!)).ok()).toBe(true);
  await tab(page, 'Review');
  await page.getByRole('listitem').getByRole('button').first().click();
  await expect(page.getByRole('tab', { name: 'Draft' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('li:focus')).toHaveCount(1);
});

test('approval is kept, goes stale when the answer changes, and resets', async ({ page }) => {
  await openWorkspace(page);
  await tab(page, 'Draft');
  const first = page.getByTestId('approval-state').first();
  await page.getByRole('button', { name: 'Approve' }).first().click();
  await expect(first).toHaveText('Approved');
  await page.reload();
  await page.getByRole('button', { name: 'Skip replay' }).click();
  await tab(page, 'Draft');
  await expect(first).toHaveText('Approved');
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('bid-room.approvals.v1')!);
    for (const approval of Object.values<{ hash: string }>(saved)) approval.hash = 'an older answer';
    localStorage.setItem('bid-room.approvals.v1', JSON.stringify(saved));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Skip replay' }).click();
  await tab(page, 'Draft');
  await expect(first).toHaveText('The answer changed after your decision. Decide again.');
  await page.getByRole('button', { name: 'Reset approvals' }).click();
  await expect(first).toHaveText('Not decided');
});

test('gaps cannot be approved and nothing can be sent', async ({ page }) => {
  await openWorkspace(page);
  await tab(page, 'Draft');
  for (const placeholder of ['No answer: the proof is missing.', 'No answer: a person needs to decide.']) {
    const items = page.locator('li', { hasText: placeholder });
    expect(await items.count()).toBeGreaterThan(0);
    await expect(items.getByRole('button', { name: /Approve|Send back/ })).toHaveCount(0);
  }
  expect(await page.getByRole('button', { name: /submit|send(?! back)|upload/i }).count()).toBe(0);
  expect(await page.locator('form, input[type="file"]').count()).toBe(0);
});

test('works when browser storage is blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('blocked'); } });
  });
  await openWorkspace(page);
  await tab(page, 'Draft');
  await page.getByRole('button', { name: 'Approve' }).first().click();
  await expect(page.getByTestId('approval-state').first()).toHaveText('Approved');
  await expect(page.getByText('This browser blocks storage')).toBeVisible();
});

test('the main path works with a keyboard', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Skip replay' })).toBeFocused();
  await page.keyboard.press('Enter');
  // Focus moves into the workspace as soon as the replay closes.
  await expect(page.getByRole('button', { name: 'Show me' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Tender, page 47')).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
  await tab(page, 'Draft');
  await page.getByRole('button', { name: 'Page 12' }).first().press('Enter');
  await expect(page.getByRole('heading', { level: 2 })).toBeFocused();
  await page.getByRole('tab', { name: 'Requirements' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Draft' })).toBeFocused();
});

test('on a phone, a row deep in the list opens at its top and closes back to the same place', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openWorkspace(page);
  const row = page.locator('[data-row]').nth(45);
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByRole('button', { name: 'All requirements' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('reason')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'All requirements' }).click();
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
});

test('content stays reachable at 400% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 });
  await openWorkspace(page);
  const last = page.locator('[data-row]').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
});

test('"Show me" brings the selected row into view, even from a filtered list', async ({ page }) => {
  await openWorkspace(page);
  await page.getByRole('radio', { name: /^Proven/ }).click();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.locator('[data-row][aria-current="true"]')).toBeInViewport({ ratio: 1 });
});

test('notes survive a change of view, decisions look chosen, and reset clears both', async ({ page }) => {
  await openWorkspace(page);
  await tab(page, 'Draft');
  const note = page.getByRole('textbox').first();
  await note.fill('Check the date');
  await tab(page, 'Review');
  await tab(page, 'Draft');
  await expect(note).toHaveValue('Check the date');
  const approve = page.getByRole('button', { name: 'Approve' }).first();
  const sendBack = page.getByRole('button', { name: 'Send back' }).first();
  const background = (button: typeof approve) => button.evaluate((el) => getComputedStyle(el).backgroundColor);
  await sendBack.click();
  await expect(page.getByTestId('approval-state').first()).toHaveText('Sent back');
  expect(await background(sendBack)).not.toBe(await background(approve));
  await page.getByRole('button', { name: 'Reset approvals' }).click();
  await expect(note).toHaveValue('');
  await approve.click();
  const saved = await page.evaluate(() => localStorage.getItem('bid-room.approvals.v1'));
  expect(saved).not.toContain('Check the date');
});
