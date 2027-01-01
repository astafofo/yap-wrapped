import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { generateDemoFiles } from '../../src/demo/generateDemo';

function watchErrors(page: Page, baseURL: string) {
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
    // Same-origin requests (plus Vite's dev websocket on localhost) are expected; anything else is not.
    if (url.startsWith(origin)) return;
    if (url.startsWith('ws://localhost:') || url.startsWith('ws://127.0.0.1:')) return;
    externalRequests.push(url);
  });
  return { consoleErrors, pageErrors, externalRequests };
}

/** Read width/height straight from a PNG's IHDR chunk. */
function pngSize(buf: Buffer): { width: number; height: number } {
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

async function waitForScene(page: Page, n: number) {
  const count = page.locator('.wrapped-controls__count');
  await expect(count).toHaveText(new RegExp(`^${String(n).padStart(2, '0')} / \\d+$`));
}

async function runDemo(page: Page) {
  await page.goto('/demo');
  await page.getByRole('button', { name: /Run the demo/i }).first().click();
  // The demo page navigates to /wrapped when the worker finishes.
  await expect(page).toHaveURL(/\/wrapped$/, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Pause recap|Play recap/i })).toBeVisible();
}

test.describe('demo → wrapped → results → share', () => {
  test('runs the whole demo journey and downloads real PNGs', async ({ page, baseURL }) => {
    const watch = watchErrors(page, baseURL!);
    test.setTimeout(120_000);

    await runDemo(page);
    const totalScenes = await page.locator('.wrapped-progress__seg').count();
    expect(totalScenes).toBeGreaterThanOrEqual(10);
    await waitForScene(page, 1);

    // Pause, then step forward / backward by button and keyboard, then jump by progress segment.
    const pause = page.getByRole('button', { name: 'Pause recap' });
    if (await pause.isVisible()) await pause.click();
    await page.getByRole('button', { name: 'Next scene' }).click();
    await waitForScene(page, 2);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ArrowRight');
    await waitForScene(page, 3);
    await page.keyboard.press('ArrowLeft');
    await waitForScene(page, 2);
    await page.keyboard.press('Home');
    await waitForScene(page, 1);
    await page.getByRole('button', { name: 'Next scene' }).click();
    await waitForScene(page, 2);
    await page.getByRole('button', { name: 'Replay from the beginning' }).click();
    await waitForScene(page, 1);

    // A touch swipe left advances a scene (mouse drags are intentionally ignored).
    const stage = page.locator('.wrapped-stage');
    const swiped = await stage.evaluate((el) => {
      const base = { bubbles: true, pointerType: 'touch', pointerId: 7, isPrimary: true };
      el.dispatchEvent(new PointerEvent('pointerdown', { ...base, clientX: 300, clientY: 400 }));
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, clientX: 120, clientY: 405 }));
      return true;
    });
    expect(swiped).toBe(true);
    await waitForScene(page, 2);
    await stage.evaluate((el) => {
      const base = { bubbles: true, pointerType: 'touch', pointerId: 8, isPrimary: true };
      el.dispatchEvent(new PointerEvent('pointerdown', { ...base, clientX: 120, clientY: 400 }));
      el.dispatchEvent(new PointerEvent('pointerup', { ...base, clientX: 320, clientY: 402 }));
    });
    await waitForScene(page, 1);

    // Jump to the finale and open the results explorer from there.
    await page.locator('.wrapped-progress__seg').last().click();
    await waitForScene(page, totalScenes);
    await expect(page.getByRole('link', { name: /Explore all results/i })).toBeVisible();
    await page.getByRole('link', { name: /Explore all results/i }).click();
    await expect(page).toHaveURL(/\/results$/);
    await expect(page.locator('h1')).toContainText(/The Group Chat/i);
    await expect(page.getByText(/Demo · fictional chat/).first()).toBeVisible();
    await expect(page.locator('.explorer-award').first()).toBeVisible();

    // Explorer filters work.
    const filters = page.locator('.award-filters');
    await filters.getByRole('button', { name: /^Skipped \(/ }).click();
    await expect(page.locator('.explorer-award').first()).toBeVisible();
    await filters.getByRole('button', { name: /^All$/ }).click();
    await filters.getByRole('button', { name: /^Awarded \(/ }).click();
    await expect(page.locator('.explorer-award').first()).toContainText(/Awarded|Winner|Winners/i);
    await filters.getByRole('button', { name: /^All$/ }).click();

    // Timeline grouping control switches without breaking the chart.
    await page.getByRole('button', { name: 'Monthly' }).click();
    await expect(page.getByRole('button', { name: 'Monthly' })).toHaveClass(/is-active/);

    // Go to the share desk.
    await page.locator('.results-head__actions').getByRole('link', { name: /Share|card/i }).first().click();
    await expect(page).toHaveURL(/\/share$/);
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible();
    await expect
      .poll(async () =>
        canvas.evaluate((el) => {
          const c = el as HTMLCanvasElement;
          return c.width > 500 && c.height > 500;
        }),
      )
      .toBe(true);

    // Default: overall recap, square, 1080×1080.
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download PNG/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^yap-wrapped-demo-recap\.png$/);
    const size = pngSize(await readFile(await download.path()));
    expect(size).toEqual({ width: 1080, height: 1080 });

    // Story format → 1080×1920. (The radios sit under their labels, so click the labels.)
    const pick = (name: string, value: string) =>
      page.locator(`label:has(input[name="${name}"][value="${value}"])`).click();
    await pick('card-format', 'story');
    await expect(page.locator('.share-preview__dims')).toContainText('1080 × 1920');
    const dl2Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download PNG/i }).click();
    const dl2 = await dl2Promise;
    expect(dl2.suggestedFilename()).toMatch(/-recap-story\.png$/);
    expect(pngSize(await readFile(await dl2.path()))).toEqual({ width: 1080, height: 1920 });

    // Participant + landscape + anonymise: 1600×900 and no real name in the filename.
    await pick('card-type', 'participant');
    await pick('card-format', 'landscape');
    await page.locator('.share-checks .check').nth(1).click();
    await expect(page.locator('.share-checks input[type="checkbox"]').nth(1)).toBeChecked();
    await expect(page.locator('.share-preview__dims')).toContainText('1600 × 900');
    const dl3Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download PNG/i }).click();
    const dl3 = await dl3Promise;
    expect(dl3.suggestedFilename()).toMatch(/participant-member-[a-z](-landscape)?\.png$/);
    expect(pngSize(await readFile(await dl3.path()))).toEqual({ width: 1600, height: 900 });

    // Award card with a different theme + quote, and the fallback when sensitive stats are hidden.
    await pick('card-type', 'award');
    await pick('card-format', 'square');
    await pick('card-theme', 'cobalt');
    const quoteBox = page.locator('.share-panel').nth(5).locator('input[type="checkbox"]');
    if (await quoteBox.isEnabled()) {
      await page.locator('.share-panel').nth(5).locator('label.check').click();
      await expect(quoteBox).toBeChecked();
      const picker = page.locator('#share-quote-pick');
      if ((await picker.locator('option').count()) > 1) await picker.selectOption({ index: 1 });
      await expect(page.locator('.share-preview__dims')).toContainText('1080 × 1080');
    }
    const dl4Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download PNG/i }).click();
    const dl4 = await dl4Promise;
    expect(dl4.suggestedFilename()).toMatch(/^yap-wrapped-demo-award-.+\.png$/);
    expect(pngSize(await readFile(await dl4.path()))).toEqual({ width: 1080, height: 1080 });

    // Clearing data returns home and gates results again.
    const clear = page.locator('.mem-chip__clear').first();
    if (await clear.isVisible()) {
      await clear.click();
      await expect(page).toHaveURL(/\/$/);
      await page.goto('/results');
      await expect(page.locator('h1')).toContainText(/No recap to show/i);
    }

    expect(watch.externalRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });

  test('real upload path: generated export files go through import, scope and wrapped', async ({ page }) => {
    test.setTimeout(120_000);
    const files = generateDemoFiles();
    const uploads = files.map((f) => ({
      name: f.name,
      mimeType: 'application/json',
      buffer: Buffer.from(f.content, 'utf8'),
    }));

    await page.goto('/import');
    await page.locator('input[type="file"]').first().setInputFiles(uploads);
    await expect(page.getByText(/2 files ready to read/i)).toBeVisible();
    await page.getByRole('button', { name: /Read 2 files/i }).click();
    // Wait for the scope step and the generate button.
    const generate = page.getByRole('button', { name: /Generate Wrapped/i }).first();
    await expect(generate).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: /The Group Chat/i }).first()).toBeVisible();
    await generate.click();
    await expect(page).toHaveURL(/\/wrapped$/, { timeout: 30_000 });
    await waitForScene(page, 1);
    await page.getByRole('link', { name: /Full results/i }).click();
    await expect(page).toHaveURL(/\/results$/);
    await expect(page.locator('h1')).toContainText(/The Group Chat/i);
    // Uploaded data is real, not the demo.
    await expect(page.getByText(/Demo · fictional chat/)).toHaveCount(0);
  });

  test('bad files show a clear inline error and never crash the importer', async ({ page }) => {
    await page.goto('/import');
    await page.locator('input[type="file"]').first().setInputFiles([
      { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 not a chat') },
      { name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"not":"an export"}') },
    ]);
    // Unsupported extensions are rejected before parsing.
    await expect(page.getByText(/notes\.pdf/).first()).toBeVisible();
    await expect(page.locator('.import-issues, .file-queue').first()).toBeVisible();
  });
});

test.describe('mobile wrapped scenes', () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  test.skip(({ isMobile }) => !isMobile, 'mobile-only viewport check');

  test('all scenes fit the 390×844 stage without scrolling', async ({ page, baseURL }) => {
    const watch = watchErrors(page, baseURL!);
    test.setTimeout(180_000);
    await runDemo(page);
    const total = await page.locator('.wrapped-progress__seg').count();
    const problems: string[] = [];

    for (let i = 1; i <= total; i++) {
      await page.locator('.wrapped-progress__seg').nth(i - 1).click();
      await waitForScene(page, i);
      await page.waitForTimeout(80);
      const issue = await page.evaluate(() => {
        const scene = document.querySelector('.scene');
        if (!scene) return 'missing scene';
        const stage = document.querySelector('.wrapped-stage')!.getBoundingClientRect();
        if (scene.scrollHeight > scene.clientHeight + 1) {
          return `vertical overflow (${scene.scrollHeight} > ${scene.clientHeight})`;
        }
        if (scene.scrollWidth > scene.clientWidth + 1) {
          return `horizontal overflow (${scene.scrollWidth} > ${scene.clientWidth})`;
        }
        if (document.documentElement.scrollWidth > window.innerWidth) {
          return `document horizontal overflow (${document.documentElement.scrollWidth} > ${window.innerWidth})`;
        }
        const walker = document.createTreeWalker(scene, NodeFilter.SHOW_ELEMENT);
        let node: Node | null;
        const limitRight = Math.min(stage.right, window.innerWidth);
        while ((node = walker.nextNode())) {
          const el = node as Element;
          if (el.closest('.scene-wipes')) continue;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.bottom > stage.bottom + 1) return `element below stage: ${el.className || el.tagName}`;
          if (rect.right > limitRight + 1) return `element past right edge: ${el.className || el.tagName}`;
        }
        return null;
      });
      if (issue) problems.push(`scene ${i}: ${issue}`);
    }

    expect(problems).toEqual([]);
    expect(watch.externalRequests).toEqual([]);
    expect(watch.pageErrors).toEqual([]);
    expect(watch.consoleErrors).toEqual([]);
  });
});
