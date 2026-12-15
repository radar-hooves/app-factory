/** Table and filter checks, run by drive.mjs. */
export async function checkTables({ browser, check, baseURL }) {
	const context = await browser.newContext();
	const page = await context.newPage();
	page.on('pageerror', (error) => check('tables: no page error', false, error.message));
	for (const width of [375, 390, 768, 1920]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(`${baseURL}/?surface=tables`);
		const chips = page.getByRole('button', { name: /^Manual Account / });
		await chips.last().waitFor();
		const inside = await chips.evaluateAll((buttons) => buttons.every((button) => {
			const box = button.getBoundingClientRect();
			return box.left >= 0 && box.right <= window.innerWidth;
		}));
		check(`filter chips fit at ${width}`, inside, 'all within viewport before interaction');
		await chips.last().click();
		check(`all chips reachable at ${width}`, (await page.locator('output').textContent()).includes('Filter 19'), 'last filter selected');
		if (width < 480) {
			await page.getByRole('button', { name: 'Dismiss', exact: true }).focus();
			await page.keyboard.press('Enter');
			check(`phone action at ${width}`, (await page.locator('output').textContent()).includes('Dismissed 1'), 'action outcome, no row open');
			check(`phone flags at ${width}`, await page.locator('[data-slot=record-row] .ds-chip').count() === 1 && await page.locator('[data-slot=record-more]').textContent().then(t => t.includes('+2 more')), 'one flag and +2 more');
		}
	}
	await page.setViewportSize({ width: 768, height: 900 });
	await page.goto(`${baseURL}/?surface=tables&width=456px&narrow=1`);
	await page.locator('[data-slot=record-head]').waitFor();
	const geometry = await page.locator('[data-slot=record-rows]').evaluate((scroller) => {
		const row = scroller.querySelector('[data-slot=record-row]');
		const cells = [...row.children].filter(el => el.tagName === 'SPAN');
		const widths = cells.map(el => el.getBoundingClientRect().width);
		scroller.scrollLeft = scroller.scrollWidth;
		return { widths, scroll: scroller.scrollLeft, viewport: scroller.clientWidth };
	});
	check('declared column tracks survive a 456px card', geometry.widths[0] >= 192 && geometry.widths[1] >= 144 && geometry.widths[2] >= 144 && geometry.widths[3] >= 112, JSON.stringify(geometry));
	await page.getByRole('button', { name: 'Accept', exact: true }).click();
	check('overflow column action is reachable', (await page.locator('output').textContent()).includes('Accepted 1') && geometry.scroll > 0, JSON.stringify(geometry));
	await context.close();
}
