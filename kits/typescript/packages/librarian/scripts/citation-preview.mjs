/**
 * The citation preview driven in a real engine at a desktop's and a phone's
 * width: hover, Tab, Escape, a long press, a refused read and one cut short.
 *
 *     pnpm --filter @poodle64/console run build
 *     node packages/librarian/scripts/citation-preview.mjs <screenshot dir>
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../console/build');
const out = process.argv[2];
if (!out) throw new Error('name a directory for the screenshots');
const PORT = 4183;

const MIME = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json; charset=utf-8',
	'.svg': 'image/svg+xml',
	'.woff2': 'font/woff2'
};

if (!existsSync(root)) {
	console.error(`no console build at ${root} — run: pnpm --filter @poodle64/console run build`);
	process.exit(1);
}

const server = createServer((req, res) => {
	const path = (req.url ?? '/').split('?')[0];
	let file = join(root, path === '/' ? 'index.html' : path);
	if (!existsSync(file) || statSync(file).isDirectory()) {
		const indexed = join(file, 'index.html');
		file = existsSync(indexed) ? indexed : join(root, 'index.html');
	}
	res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
	res.end(readFileSync(file));
});

await new Promise((resolve) => server.listen(PORT, resolve));

mkdirSync(out, { recursive: true });

// A host whose Playwright build cannot run its own download (NixOS) names a
// Chromium it can: `CHROMIUM=/nix/store/…-playwright-browsers/chromium-…/chrome-linux/chrome`.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const failures = [];

// A citation previews before anything opens: on hover, on Tab, and on a long
// press, which opens no document. A read refused or cut short leaves the
// snippet the citation carries and says nothing of why.
for (const [device, options] of [
	['1440', { viewport: { width: 1440, height: 900 } }],
	['390', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]
]) {
	const context = await browser.newContext(options);
	const page = await context.newPage();
	const chip = page.locator('sup[data-cite="1"]');
	const preview = page.locator('[data-citation-preview]');
	const pane = page.locator('aside[aria-label="Source document"]');
	const visit = async (read) => {
		await page.goto(`http://localhost:${PORT}/chat?state=answer&read=${read}`);
		await chip.waitFor();
		await chip.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		await page.waitForTimeout(300);
	};
	const shot = async (name) => {
		await page.waitForTimeout(300);
		await page.screenshot({ path: join(out, `preview-${name}-${device}.png`) });
		const box = await preview.boundingBox();
		if (!box || box.x < 0 || box.y < 0 || box.x + box.width > options.viewport.width || box.y + box.height > options.viewport.height) {
			failures.push(`preview ${name}-${device}: not wholly on screen (${JSON.stringify(box)})`);
		}
	};
	const gone = () => preview.waitFor({ state: 'detached' });

	// A real finger, through the browser's own input pipeline.
	const cdp = await context.newCDPSession(page);
	const touch = async (ms) => {
		const { x, y, width, height } = await chip.boundingBox();
		const touchPoints = [{ x: x + width / 2, y: y + height / 2 }];
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
		await page.waitForTimeout(ms);
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
	};

	for (const read of ['whole', 'refused', 'cut']) {
		await visit(read);
		if (options.hasTouch) await touch(900);
		else await chip.hover();
		await preview.waitFor();
		await shot(read);
		const said = await preview.innerText();
		if (said.includes('continuous full-time') !== (read === 'whole')) {
			failures.push(`preview ${read}-${device}: says "${said}"`);
		}
		if (await pane.count()) failures.push(`preview ${read}-${device}: opened the document`);
		await page.keyboard.press('Escape');
		await gone();
	}

	await visit('whole');
	if (options.hasTouch) {
		await touch(900);
		await preview.waitFor();
		await page.touchscreen.tap(20, 300);
		await gone();
		await touch(60);
		await pane.waitFor();
		if (await preview.count()) failures.push(`preview-${device}: a tap left the preview up`);

		// A source row, the same way.
		await visit('whole');
		await page.getByRole('button', { name: /sources/ }).click();
		const row = page.locator('li[data-source="1"] button');
		await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		const { x, y } = await row.boundingBox();
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + 40, y: y + 8 }] });
		await page.waitForTimeout(900);
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await preview.waitFor();
		await shot('row');
		if (await pane.count()) failures.push(`preview row-${device}: a long press opened the document`);
	} else {
		// Shift+Tab onto the mark from the one after it, as a keyboard reader arrives.
		await page.locator('sup[data-cite="2"]').first().focus();
		await page.keyboard.press('Shift+Tab');
		await preview.waitFor();
		await shot('focus');
		await page.keyboard.press('Escape');
		await gone();
		await page.keyboard.press('Enter');
		await pane.waitFor();
		await page.keyboard.press('Escape');
		await pane.waitFor({ state: 'detached' });
		await page.waitForTimeout(500);
		if (await preview.count()) failures.push(`preview-${device}: focus handed back by the pane opened a preview`);

		await page.getByRole('button', { name: /sources/ }).click();
		const row = page.locator('li[data-source="1"] button');
		await row.hover();
		await preview.waitFor();
		await shot('row');
		// The pointer can cross onto the preview and it stays.
		await preview.hover();
		await page.waitForTimeout(500);
		if (!(await preview.count())) failures.push(`preview-${device}: gone with the pointer on it`);
		await row.click();
		await pane.waitFor();
		if (await preview.count()) failures.push(`preview-${device}: a click left the preview up`);
	}
	await context.close();
}

await browser.close();
server.close();
if (failures.length) {
	for (const line of failures) console.error(`FAIL ${line}`);
	process.exit(1);
}
console.log('the preview opens on hover, Tab and a long press, closes on Escape and stays off a refused or cut-short read');
