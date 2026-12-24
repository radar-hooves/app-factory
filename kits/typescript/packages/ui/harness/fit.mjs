/** Long values and wide content, run by drive.mjs. */
export async function checkFit({ browser, check, baseURL }) {
	const context = await browser.newContext();
	const page = await context.newPage();
	page.on('pageerror', (error) => check('fit: no page error', false, error.message));

	for (const width of [390, 1440, 3360]) {
		await page.setViewportSize({ width, height: 900 });
		await page.goto(`${baseURL}/?surface=fit&case=select`);
		await page.getByTestId('full').waitFor();
		for (const id of ['full', 'row', 'grid', 'icon', 'slot']) {
			const g = await page.getByTestId(id).evaluate((trigger) => {
				const box = trigger.closest('[data-box]').getBoundingClientRect();
				const t = trigger.getBoundingClientRect();
				const caret = trigger.lastElementChild.getBoundingClientRect();
				const value = trigger.querySelector('[data-slot=select-label]');
				const v = value?.getBoundingClientRect();
				return {
					past: t.right - box.right,
					caretPast: caret.right - t.right,
					valuePast: v ? v.right - caret.left : null,
					ellipsis: [value, ...(value?.querySelectorAll('*') ?? [])].some(
						(el) => el && getComputedStyle(el).textOverflow === 'ellipsis'
					),
					lines: t.height / parseFloat(getComputedStyle(document.documentElement).fontSize)
				};
			});
			check(
				`select ${id} @${width}: the value ends inside its box, truncated, one line high`,
				g.past <= 0.5 && g.caretPast <= 0.5 && g.valuePast !== null && g.valuePast <= 0.5 && g.ellipsis && g.lines <= 2.1,
				JSON.stringify(g)
			);
		}
		await page.getByTestId('full').click();
		const option = page.getByRole('option').first();
		await option.waitFor();
		const whole = await option.evaluate((el) => {
			const box = el.getBoundingClientRect();
			return { left: box.left, right: box.right, over: el.scrollWidth - el.clientWidth, view: innerWidth };
		});
		check(
			`select @${width}: the open list shows the whole value inside the window`,
			whole.left >= 0 && whole.right <= whole.view && whole.over <= 1,
			JSON.stringify(whole)
		);
		await page.keyboard.press('Escape');

		await page.goto(`${baseURL}/?surface=fit&case=switcher`);
		const name = page.locator('[data-slot=record-switcher-trigger]');
		await name.waitFor();
		const bar = await name.evaluate((el) => {
			const header = el.closest('header').getBoundingClientRect();
			const t = el.getBoundingClientRect();
			const others = [...el.closest('header').querySelectorAll('button, a')].map(
				(x) => (x.closest('nav') ? 0 : x.getBoundingClientRect().right)
			);
			return {
				past: t.right - header.right,
				furthest: Math.max(...others) - header.right,
				document: document.documentElement.scrollWidth - innerWidth
			};
		});
		check(
			`switcher @${width}: a long record name stays inside the bar`,
			bar.past <= 0.5 && bar.furthest <= 0.5 && bar.document <= 0,
			JSON.stringify(bar)
		);

		await page.goto(`${baseURL}/?surface=fit&case=list`);
		await page.locator('[data-slot=record-row]').first().waitFor();
		const list = await page.locator('[data-slot=record-rows]').evaluate((el) => ({
			over: el.scrollWidth - el.clientWidth,
			width: el.clientWidth,
			frame: document.querySelector('.ds-page').clientWidth
		}));
		// Below 3360 the frame itself is too narrow for these columns.
		if (width === 3360) {
			check(`list @${width}: every column shows while the frame has room`, list.over <= 0, JSON.stringify(list));
		}
	}

	await page.setViewportSize({ width: 390, height: 900 });
	await page.goto(`${baseURL}/?surface=fit&case=error`);
	const retry = page.getByRole('button', { name: 'Try again' });
	const named = page.getByRole('button', { name: 'Load it again' });
	const offered = (await retry.count()) === 1 && (await named.count()) === 1;
	check('error: onretry alone gives the state its button', offered, `${await page.getByRole('button').count()} buttons`);
	if (offered) {
		await retry.click();
		check('error: the button retries', (await page.locator('output').textContent()) === '1', await page.locator('output').textContent());
		await named.click();
		check('error: the button holds while a retry is in flight', await named.isDisabled(), String(await named.isDisabled()));
	}
	await context.close();
}
