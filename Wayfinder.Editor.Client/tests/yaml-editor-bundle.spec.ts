import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// wayfinder-yaml-editor.js as another host loads it: by URL, from the built package assets, into a bare
// page with nothing else of Wayfinder on it. Run `npm run build` first.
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
          <wayfinder-definition-editor label-text="mapping.yaml" style="height: 300px"></wayfinder-definition-editor>
          <script type="module">
            import { WayfinderDefinitionEditorElement } from '/dist/wayfinder-yaml-editor.js';
            const editor = document.querySelector('wayfinder-definition-editor');
            editor.value = 'key: oldclub\\nversion: 1\\ntargets:\\n  people: {}\\n';
            editor.addEventListener('definition-input', (event) => { window.lastValue = event.detail.value; });
            window.editor = editor;
            window.elementIsPublic = editor instanceof WayfinderDefinitionEditorElement;
          </script>`,
      });
      return;
    }
    scripts.push(file);
    await route.fulfill({ contentType: 'text/javascript', body: await readFile(path.join(dist, file.replace(/^\/dist\//, ''))) });
  });
  await page.goto(`${origin}/`);
});

test('the standalone bundle registers the YAML editor, named by the host, and exports its element class', async ({ page }) => {
  await expect(page.getByRole('textbox', { name: 'mapping.yaml' })).toContainText('key: oldclub');
  expect(await page.evaluate(() => (window as unknown as { elementIsPublic: boolean }).elementIsPublic)).toBe(true);
});

test('it is one file, CodeMirror included, so a host can serve it by its fixed name', async ({ page }) => {
  await expect(page.getByRole('textbox', { name: 'mapping.yaml' })).toBeVisible();
  expect(scripts).toEqual(['/dist/wayfinder-yaml-editor.js']);
});

test('it reports each edit, and marks the host diagnostics on their lines', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'mapping.yaml' });
  await input.click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('# reviewed');
  await expect.poll(() => page.evaluate(() => (window as unknown as { lastValue: string }).lastValue)).toContain('# reviewed');

  await page.evaluate(() => {
    (window as unknown as { editor: { diagnostics: unknown } }).editor.diagnostics = [
      { line: 2, severity: 'error', message: "A mapping's version is a whole number from 1." },
    ];
  });
  await expect(page.locator('.cm-lint-marker-error')).toHaveCount(1);
});

test('a host can take a person to a line: the cursor goes to its start, in view, with the editor focused', async ({ page }) => {
  await page.evaluate(() => {
    const editor = (window as unknown as { editor: HTMLElement & { value: string } }).editor;
    editor.value = Array.from({ length: 200 }, (_, i) => `key${i + 1}: value`).join('\n');
  });
  await expect(page.getByRole('textbox', { name: 'mapping.yaml' })).toContainText('key1: value');

  await page.evaluate(() => (window as unknown as { editor: { revealLine(line: number): void } }).editor.revealLine(150));

  await expect(page.locator('.cm-activeLine')).toHaveText('key150: value');
  await expect(page.locator('.cm-line', { hasText: /^key150: value$/ })).toBeInViewport();
  await expect(page.getByRole('textbox', { name: 'mapping.yaml' })).toBeFocused();
  await page.keyboard.type('# ');
  await expect.poll(() => page.evaluate(() => (window as unknown as { lastValue: string }).lastValue)).toContain('\n# key150: value\n');
});

test('a line past the end goes to the last line', async ({ page }) => {
  await expect(page.getByRole('textbox', { name: 'mapping.yaml' })).toContainText('key: oldclub');
  await page.evaluate(() => (window as unknown as { editor: { revealLine(line: number): void } }).editor.revealLine(999));
  await expect(page.locator('.cm-activeLine')).toHaveText('');
});
