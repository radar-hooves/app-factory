/** A list row's menu, and its frame's right edge, run by drive.mjs. */
export async function checkRows({ chromium, check, baseURL }) {
	// Headless Chromium hides scroll bars, and with them the gutter a list reserves.
	const browser = await chromium.launch({
		ignoreDefaultArgs: ['--hide-scrollbars'],
		...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
	});
	const open = async (query, width, options = {}) => {
		const context = await browser.newContext({ viewport: { width, height: 844 }, ...options });
		const page = await context.newPage();
		page.on('pageerror', (error) => check('rows: no page error', false, error.message));
		await page.goto(`${baseURL}/?${query}`);
		await page.locator('[data-slot$="-row"]').first().waitFor();
		await page.evaluate(() => document.fonts.ready);
		return { context, page };
	};
	const shot = async (page, name) => {
		for (const colorScheme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme });
			await page.waitForTimeout(200);
			await page.screenshot({ path: `${process.env.SHOTS ?? '/tmp'}/rows-${name}-${colorScheme}.png` });
		}
	};
	const PHONE = { hasTouch: true, isMobile: true };
	for (const [list, query] of [
		['record', 'surface=records'],
		['ledger', 'surface=ledger']
	]) {
		const bare = await open(query, 390, PHONE);
		const heights = (page) =>
			page.locator(`[data-slot="${list}-row"]`).evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().height));
		const without = await heights(bare.page);
		await bare.context.close();

		const { context, page } = await open(`${query}&menu=1`, 390, PHONE);
		const read = await page.locator(`[data-slot="${list}-row"]`).first().evaluate((row, list) => {
			const box = (el) => el.getBoundingClientRect();
			const menu = box(row.querySelector('button[aria-haspopup="menu"]'));
			const title = row.querySelector(list === 'record' ? '[data-slot="record-title"]' : '.font-medium');
			const t = box(title);
			return {
				row: { top: box(row).top, bottom: box(row).bottom, right: box(row).right },
				menu: { top: menu.top, bottom: menu.bottom, left: menu.left, right: menu.right, width: menu.width, height: menu.height },
				title: { bottom: t.bottom, right: t.right },
				value: list === 'record' ? box(title.nextElementSibling).right : box(row.querySelector('[data-slot="ledger-amount"]')).left
			};
		}, list);
		const seen = JSON.stringify(read);
		check(`${list} row menu at 390: a 44px target`, read.menu.width >= 43.5 && read.menu.height >= 43.5, seen);
		check(
			`${list} row menu at 390: inside its row and the window`,
			read.menu.top >= read.row.top - 0.5 && read.menu.bottom <= read.row.bottom + 0.5 && read.menu.right <= 390,
			seen
		);
		const withMenu = await heights(page);
		check(
			`${list} row menu at 390: adds no line to a row`,
			// The third row: its text fits beside a menu, so any growth is the menu's own.
			withMenu[2] - without[2] <= 6,
			`without ${without[2]}, with ${withMenu[2]}`
		);
		if (list === 'record') {
			check(
				'record row menu at 390: beside the title and value, which stay clear of it',
				read.menu.top < read.title.bottom && read.title.right <= read.menu.left && read.value <= read.menu.left,
				seen
			);
			check(
				'record row at 390: a long title truncates',
				await page.locator('[data-slot="record-title"]').first().evaluate((el) => el.scrollWidth > el.clientWidth),
				seen
			);
			await page.locator('[data-slot="record-open"]').first().focus();
			await page.keyboard.press('Tab');
			const focused = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
			check('record row at 390: Tab goes from the row to its menu', focused.startsWith('Actions for 3.'), focused);
		}
		await shot(page, `${list}-390`);
		const tapped = await page
			.locator(`[data-slot="${list}-row"] button[aria-haspopup="menu"]`)
			.first()
			.tap({ timeout: 3000 })
			.then(() => true, () => false);
		check(`${list} row menu at 390: a tap reaches it, not the row`, tapped, `tapped ${tapped}`);
		if (tapped) {
			const menu = page.getByRole('menu');
			await menu.waitFor();
			await page.waitForTimeout(250);
			const menuBox = await menu.boundingBox();
			check(
				`${list} row menu at 390: the open menu stays inside the window`,
				menuBox.x >= 0 && menuBox.x + menuBox.width <= 390,
				JSON.stringify(menuBox)
			);
			await shot(page, `${list}-390-open`);
		}
		await context.close();
	}

	// A frame's cards end as far from its box as they start: the scroll bar takes none of them.
	for (const [list, query] of [
		['record', 'surface=records&menu=1'],
		['record', 'surface=records&menu=1&long=1'],
		['ledger', 'surface=ledger&menu=1']
	]) {
		for (const width of [1440, 3360]) {
			const { context, page } = await open(query, width);
			const read = await page.locator(`[data-slot="${list}-rows"]`).evaluate((scroller, list) => {
				const root = scroller.parentElement.getBoundingClientRect();
				const lanes = [...scroller.querySelectorAll(`[data-slot="${list}-card"]`)].map((c) => c.getBoundingClientRect());
				return {
					left: Math.min(...lanes.map((c) => c.left)) - root.left,
					right: root.right - Math.max(...lanes.map((c) => c.right)),
					gutter: scroller.offsetWidth - scroller.clientWidth,
					scrolls: scroller.scrollHeight > scroller.clientHeight,
					sideways: scroller.scrollWidth - scroller.clientWidth
				};
			}, list);
			check(
				`${list} frame at ${width} (${query}): the right edge lines up, scroll bar or none`,
				read.gutter > 0 && Math.abs(read.right - read.left) <= 0.5 && read.sideways <= 0,
				JSON.stringify(read)
			);
			await shot(page, `${list}-${width}${query.includes('long') ? '-long' : ''}`);
			await context.close();
		}
	}
	await browser.close();
}
