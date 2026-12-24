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
	await checkPressedChips({ page, check, baseURL });
	await context.close();
}

/** The pressed chip is told apart by paint, in every status and both themes. */
async function checkPressedChips({ page, check, baseURL }) {
	await page.setViewportSize({ width: 411, height: 900 });
	for (const theme of ['light', 'dark']) {
		await page.goto(`${baseURL}/?surface=tables&statuses=1`);
		const chips = page.getByRole('button', { name: /^State / });
		await chips.last().waitFor();
		await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), theme === 'dark');
		const read = async (chip) => {
			await page.mouse.move(0, 0);
			await page.evaluate(() => document.activeElement?.blur());
			return chip.evaluate(async (button) => {
				await Promise.all(button.getAnimations().map((animation) => animation.finished));
				// A canvas composites the ancestor stack and turns oklch into sRGB.
				const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
				const paint = (colour) => {
					context.fillStyle = colour;
					context.fillRect(0, 0, 1, 1);
					return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
				};
				const luminance = (rgb) => rgb
					.map((c) => c / 255)
					.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
					.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
				const chain = [];
				for (let node = button.parentElement; node; node = node.parentElement) chain.unshift(node);
				let behind = paint('white');
				for (const node of chain) behind = paint(getComputedStyle(node).backgroundColor);
				const style = getComputedStyle(button);
				const fill = paint(style.backgroundColor);
				const ink = paint(style.color);
				const [high, low] = [luminance(ink), luminance(fill)].sort((a, b) => b - a);
				const box = button.getBoundingClientRect();
				return {
					behind: String(behind), fill: String(fill), ink: String(ink), weight: Number(style.fontWeight),
					contrast: (high + 0.05) / (low + 0.05), height: box.height, right: box.right, ring: style.boxShadow
				};
			});
		};
		const statusInk = (status) => page.evaluate((name) => {
			const probe = document.body.appendChild(document.createElement('span'));
			probe.style.color = `var(--ds-color-status-${name})`;
			const context = document.createElement('canvas').getContext('2d');
			context.fillStyle = getComputedStyle(probe).color;
			context.fillRect(0, 0, 1, 1);
			probe.remove();
			return String([...context.getImageData(0, 0, 1, 1).data].slice(0, 3));
		}, status);
		for (const status of ['success', 'info', 'neutral', 'warning', 'error']) {
			const chip = page.getByRole('button', { name: `State ${status}` });
			const off = await read(chip);
			await chip.click();
			const on = await read(chip);
			const seen = `${theme} ${status}: ${on.contrast.toFixed(2)}:1, fill ${on.fill} on ${on.behind}, unpressed ${off.fill}, weight ${off.weight}->${on.weight}`;
			check(`pressed chip is filled and outlined: ${theme} ${status}`, on.fill !== off.fill && off.fill === off.behind && on.weight > off.weight && on.ring !== off.ring, seen);
			check(`pressed chip reads: ${theme} ${status}`, on.contrast >= 4.5, seen);
			check(`pressed chip keeps its box: ${theme} ${status}`, on.height === off.height && on.right <= 411, `height ${off.height}->${on.height}, right ${on.right}`);
			if (status === 'warning' || status === 'error') {
				check(`pressed chip keeps its status ink: ${theme} ${status}`, on.ink === await statusInk(status), on.ink);
			}
		}
	}
}
