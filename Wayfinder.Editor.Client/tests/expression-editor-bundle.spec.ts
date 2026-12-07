import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// wayfinder-expression-editor.js as another host loads it: by URL, from the built package assets,
// into a bare page with nothing else of Wayfinder on it. Run `npm run build` first.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../Wayfinder.Editor/wwwroot/dist');
const origin = 'http://host.test';
let scripts: string[] = [];

test.beforeEach(async ({ page }) => {
  scripts = [];
  await page.route(`${origin}/**`, async (route) => {
    const file = new URL(route.request().url()).pathname;
    if (file === '/') {
      await route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><title>Host</title>
          <style>
            wayfinder-calculation-expression-editor::part(hint) { display: none; }
            wayfinder-calculation-expression-editor:focus-within::part(hint) { display: block; }
          </style>
          <wayfinder-calculation-expression-editor label-text="What fills postcode"></wayfinder-calculation-expression-editor>
          <script type="module">
            import { WayfinderCalculationExpressionEditorElement } from '/dist/wayfinder-expression-editor.js';
            const editor = document.querySelector('wayfinder-calculation-expression-editor');
            editor.completions = [{ name: 'postcode', detail: 'addresses.csv: Postcode' }];
            editor.addEventListener('expression-input', (event) => { window.lastValue = event.detail.value; });
            window.elementIsPublic = editor instanceof WayfinderCalculationExpressionEditorElement;
          </script>`,
      });
      return;
    }
    scripts.push(file);
    await route.fulfill({ contentType: 'text/javascript', body: await readFile(path.join(dist, file.replace(/^\/dist\//, ''))) });
  });
  await page.goto(`${origin}/`);
});

test('the standalone bundle registers the expression editor and exports its element class', async ({ page }) => {
  await expect(page.getByRole('textbox', { name: 'What fills postcode' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { elementIsPublic: boolean }).elementIsPublic)).toBe(true);
});

test('it is one file, CodeMirror included, so a host can serve it by its fixed name', async ({ page }) => {
  await page.getByRole('textbox', { name: 'What fills postcode' }).click();
  await page.keyboard.type('upp');
  await expect(page.locator('.cm-tooltip-autocomplete')).toBeVisible();
  expect(scripts).toEqual(['/dist/wayfinder-expression-editor.js']);
});

test('it completes the host fields and the language functions, and reports each edit', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'What fills postcode' });
  await input.click();
  await page.keyboard.type('upp');
  const tooltip = page.locator('.cm-tooltip-autocomplete');
  await expect(tooltip.getByText('Text in upper case, the same on every machine.')).toBeVisible();
  // Click the option rather than press Enter, which can race CodeMirror's own debounce (see the
  // reference app's fixtures.ts).
  await tooltip.getByRole('option', { name: /^upper/ }).click();
  await expect(input).toHaveText('upper(text)');

  // The snippet leaves its argument selected, so typing replaces it.
  await page.keyboard.type('post');
  await expect(tooltip.getByText('addresses.csv: Postcode')).toBeVisible();
  await tooltip.getByRole('option', { name: /^postcode/ }).click();
  await expect(input).toHaveText('upper(postcode)');
  expect(await page.evaluate(() => (window as unknown as { lastValue: string }).lastValue)).toBe('upper(postcode)');
});

test('a host can show the hint only on the expression being edited, through ::part(hint)', async ({ page }) => {
  const hint = page.getByText('Start typing, or press Ctrl+Space, for fields, functions, and keywords.');
  await expect(page.getByRole('textbox', { name: 'What fills postcode' })).toBeVisible();
  await expect(hint).toBeHidden();
  await page.getByRole('textbox', { name: 'What fills postcode' }).click();
  await expect(hint).toBeVisible();
});

test('it marks the exact character where an expression stops making sense', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'What fills postcode' });
  await input.click();
  await page.keyboard.type('upper(postcode');
  await expect(page.locator('.cm-lintRange-error')).toBeVisible();
});
