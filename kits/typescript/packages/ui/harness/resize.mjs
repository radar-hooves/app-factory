/** The page's columns, dragged by their edges, run by drive.mjs. */
export async function checkResize({ browser, check, baseURL }) {
	const context = await browser.newContext({ viewport: { width: 2550, height: 1000 } });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await page.addInitScript(() => {
		window.cancels = 0;
		addEventListener('pointercancel', () => window.cancels++, true);
	});

	const PANE = '[data-testid="ds-page-pane"]';
	const ASIDE = 'aside.ds-page-aside';
	const go = async (query, width = 2550) => {
		await page.setViewportSize({ width, height: 1000 });
		await page.goto(`${baseURL}/index.html?surface=pages&${query}`);
		await page.waitForSelector('.ds-page[data-page]');
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(200);
	};
	const width = (selector) => page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().width);
	const main = () => width('.ds-page-main');
	const edge = (selector, outward) =>
		page.locator(selector).evaluate((el, outward) => el.getBoundingClientRect()[outward > 0 ? 'right' : 'left'], outward);
	/** Drag a handle by `dx` in one jump, as a fast hand does. */
	const drag = async (selector, dx) => {
		const box = await page.locator(selector).boundingBox();
		const x = box.x + box.width / 2;
		await page.mouse.move(x, 500);
		await page.mouse.down();
		await page.mouse.move(x + dx, 500, { steps: 3 });
		await page.mouse.up();
	};
	const near = (a, b) => Math.abs(a - b) <= 1.5;
	const shot = async (name) => {
		if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/resize-${name}.png` });
	};

	const sides = [
		{ side: 'pane', column: PANE, query: 'type=panel&pane=1', outward: 1, key: 'ArrowRight' },
		{ side: 'aside', column: ASIDE, query: 'type=tool&aside=1', outward: -1, key: 'ArrowLeft' }
	];
	for (const { side, column, query, outward, key } of sides) {
		const handle = `[data-testid="ds-page-${side}-resize"]`;
		await go(query);
		await page.evaluate(() => localStorage.clear());
		await go(query);
		const before = await width(column);
		await shot(`${side}-default`);

		// Selected text under the press is what turns a drag into the browser's
		// own, cancelling the pointer.
		await page.evaluate(() => getSelection().selectAllChildren(document.body));
		const from = await edge(column, outward);
		await drag(handle, 100 * outward);
		const travelled = (await edge(column, outward)) - from;
		const dragged = await width(column);
		const cancels = await page.evaluate(() => window.cancels);
		check(`resize ${side}: its edge follows the drag, never cancelled`, near(travelled, 100 * outward) && dragged > before && cancels === 0, `edge moved ${travelled}px, ${before}px to ${dragged}px, ${cancels} pointercancel`);
		await shot(`${side}-dragged`);

		await go(query);
		const reloaded = await width(column);
		check(`resize ${side}: a reload keeps the width`, near(reloaded, dragged), `${reloaded}px after ${dragged}px`);

		await page.locator(handle).focus();
		await page.keyboard.press(key);
		const nudged = await width(column);
		await page.keyboard.press('Home');
		const reset = await width(column);
		check(`resize ${side}: its arrow widens by 16px and Home restores the default`, near(nudged, reloaded + 16) && near(reset, before), `${reloaded} to ${nudged}px, Home ${reset}px of ${before}px`);

		await page.keyboard.press('End');
		const widest = await width(column);
		await go(query, 1280);
		const narrowed = await main();
		check(`resize ${side}: a width chosen wide leaves the content 480px on a narrower window`, narrowed >= 479, `chose ${widest}px at 2550, content ${narrowed}px at 1280`);
		await shot(`${side}-narrowed`);
		await page.locator(handle).focus();
		await page.keyboard.press(key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight');
		check(`resize ${side}: a nudge narrower steps from the drawn width`, near((await main()) - narrowed, 16), `content ${narrowed} to ${await main()}px`);
	}

	// Both columns, each chosen as wide as it goes, then a narrower window.
	const both = 'type=panel&pane=1&aside=1';
	await go(both);
	await page.evaluate(() => {
		localStorage.setItem('ds-page-pane-width', '640');
		localStorage.setItem('ds-page-aside-width', '800');
	});
	await go(both);
	const wide = [await width(PANE), await width(ASIDE)];
	await shot('both-wide');
	await go(both, 1440);
	const squeezed = await main();
	check('resize both: 640px and 800px at 2550, and the content keeps 480px at 1440', near(wide[0], 640) && near(wide[1], 800) && squeezed >= 479, `pane ${wide[0]}px, aside ${wide[1]}px; content ${squeezed}px at 1440`);
	await shot('both-narrowed');

	// Folding and the sheet take no notice of a chosen width.
	await go(both);
	await page.click('[data-probe="pane-fold"]');
	const folded = await width(PANE);
	check('resize: a folded pane is 56px, with no handle', near(folded, 56) && (await page.locator('[data-testid="ds-page-pane-resize"]').count()) === 0, `${folded}px`);
	await page.click('[data-probe="pane-unfold"]');
	const unfolded = await width(PANE);
	check('resize: unfolding restores the chosen width', near(unfolded, 640), `${unfolded}px`);
	await go(both, 900);
	await page.click('[data-testid="ds-page-pane-open"]');
	await page.waitForSelector('[role="dialog"] [data-probe="pane-item"]');
	await page.waitForTimeout(600);
	const sheet = await width('[role="dialog"]');
	const handles = await page.locator('.ds-page [role="separator"], [role="dialog"] [role="separator"]').count();
	check('resize: below 64rem the sheet keeps its own width, with no handle', sheet < 640 && handles === 0, `sheet ${sheet}px, ${handles} handles`);

	check('resize: no page error', errors.length === 0, JSON.stringify(errors));
	await context.close();
}
