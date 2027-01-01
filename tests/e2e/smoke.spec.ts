import { expect, test, type Page } from '@playwright/test';

/** Collect console errors / page errors and any request that leaves the app's own origin. */
function watchPage(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const externalRequests: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('request', (req) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) return;
    if (!url.startsWith(origin) && !url.startsWith('ws://localhost') && !url.startsWith('ws://127.0.0.1')) {
      externalRequests.push(url);
    }
  });
  return { consoleErrors, pageErrors, externalRequests };
}

test.describe('static pages', () => {
  test('home page renders the hero without console errors or external requests', async ({ page, baseURL }) => {
    const watch = watchPage(page, baseURL!);
    await page.goto('/');
    await expect(page.locator('h1')).toHaveAttribute('aria-label', 'Yap Wrapped');
    await expect(page).toHaveTitle(/Yap Wrapped/);
    await expect(page.getByRole('link', { name: /Try the demo chat/i }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Wrap my chat/i }).first()).toBeVisible();

    // Fonts actually load from our own origin.
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
    });
    expect(fonts.join(' ')).toMatch(/Syne/);

    // The skip link becomes visible on focus and points at main content.
    await page.keyboard.press('Tab');
    const skip = page.locator('a.skip-link');
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();

    expect(watch.externalRequests).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
  });

  test('static routes render their own headings and landmarks', async ({ page, baseURL }) => {
    const watch = watchPage(page, baseURL!);
    const routes: Array<[string, RegExp]> = [
      ['/import', /Drop the yap/i],
      ['/demo', /The Group Chat/i],
      ['/help', /Discord into/i],
      ['/privacy', /We can.t read your chat/i],
    ];
    for (const [route, heading] of routes) {
      await page.goto(route);
      await expect(page.locator('h1')).toContainText(heading);
      await expect(page.locator('main#main')).toBeVisible();
      await expect(page.locator('footer')).toBeVisible();
    }
    expect(watch.externalRequests).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
  });

  test('unknown routes show the custom 404 page with a way home', async ({ page }) => {
    await page.goto('/definitely-not-a-page');
    const h1 = page.locator('h1');
    await expect(h1).toContainText(/This page got left/i);
    await expect(page.getByText('Message not found · error 404')).toBeVisible();
    await page.getByRole('link', { name: /Back to the homepage/i }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('h1')).toHaveAttribute('aria-label', 'Yap Wrapped');
  });

  test('result pages are gated when nothing is in memory and explain what to do', async ({ page }) => {
    for (const route of ['/wrapped', '/results', '/share']) {
      await page.goto(route);
      await expect(page.locator('h1')).toContainText(/No recap to show/i);
      await expect(page.locator('.gate').getByRole('link').first()).toBeVisible();
    }
  });

  test('desktop primary navigation works', async ({ page, isMobile }) => {
    test.skip(Boolean(isMobile), 'The primary nav collapses into the mobile menu on small screens.');
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await nav.getByRole('link', { name: 'Help' }).click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(page.locator('h1')).toContainText(/Discord into/i);
    await nav.getByRole('link', { name: 'Privacy' }).click();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.locator('h1')).toContainText(/read your chat/i);
  });

  test('mobile menu opens, links work, and it closes after navigating', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const menuButton = page.locator('.site-header__menu-btn');
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    const panel = page.locator('#mobile-menu');
    await expect(panel).toBeVisible();
    await expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    await expect(menuButton).toHaveAttribute('aria-label', 'Close menu');
    await panel.getByRole('link', { name: /Help/ }).click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(page.locator('h1')).toContainText(/Discord into/i);
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('browser back/forward restores the home page', async ({ page }) => {
    await page.goto('/');
    await page.goto('/help');
    await expect(page.locator('h1')).toContainText(/Discord into/i);
    await page.goBack();
    await expect(page.locator('h1')).toHaveAttribute('aria-label', 'Yap Wrapped');
  });
});
