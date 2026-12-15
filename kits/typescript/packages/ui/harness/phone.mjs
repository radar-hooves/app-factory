/** Phone chrome checks, run by drive.mjs. */
export async function checkPhone({ browser, check, baseURL }) {
	for (const width of [390, 768, 1920]) {
		const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width === 390 });
		const page = await context.newPage();
		page.on('pageerror', (error) => check('no page error', false, error.message));
		await page.goto(`${baseURL}/?surface=phone`);
		const add = page.getByRole('button', { name: 'Add trade', exact: true });
		await add.waitFor({ state: 'visible' });
		await page.getByTestId('ds-shell-controls').waitFor();
		await page.evaluate(() => document.fonts.ready);
		const layout = await page.evaluate(() => {
			const rect = (el) => el.getBoundingClientRect();
			const controls = document.querySelector('[data-testid="ds-shell-controls"]');
			const switcher = controls.querySelector('[data-slot="record-switcher"]');
			const segmented = controls.querySelector('[data-slot="segmented"]');
			const a = rect(switcher), b = rect(segmented);
			const main = document.querySelector('[data-slot="app-shell-content"]');
			const crumbs = [...document.querySelectorAll('[data-testid="ds-shell-title"] li')]
				.filter((el) => getComputedStyle(el).display !== 'none');
			return {
				noOverlap: a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
				visibleCrumbs: crumbs.map((el) => el.textContent.trim()),
				crumbsReadable: crumbs.every((el) => { const label = el.querySelector('a,span[aria-current]'); return label && label.scrollWidth <= label.clientWidth + 1; }),
				mainOverflow: main.scrollWidth - main.clientWidth,
				barOverflow: document.querySelector('.ds-shell-bar').scrollWidth - document.querySelector('.ds-shell-bar').clientWidth
			};
		});
		check(`${width}: controls do not overlap`, layout.noOverlap, JSON.stringify(layout));
		check(`${width}: no horizontal shell overflow`, layout.mainOverflow <= 1 && layout.barOverflow <= 1, JSON.stringify(layout));
		if (width === 390) {
			check('390: final two crumbs remain legible', layout.crumbsReadable && JSON.stringify(layout.visibleCrumbs) === JSON.stringify(['Trades', 'Trade #11']), JSON.stringify(layout));
			await page.getByRole('radio', { name: 'As printed', exact: true }).click();
			check('390: wrapped scope control works', await page.getByTestId('phone-view').textContent() === 'printed', await page.getByTestId('phone-view').textContent());
			await page.getByRole('link', { name: 'Ledger', exact: true }).click();
			check('390: Ledger tab remains reachable', page.url().endsWith('#ledger'), page.url());
		}
		await add.click();
		await page.locator('[data-sonner-toast]').filter({ hasText: 'Trade added' }).waitFor();
		check(`${width}: primary action works directly`, await page.getByTestId('phone-added').textContent() === '1', await page.getByTestId('phone-added').textContent());
		const clear = await page.evaluate(() => {
			const toast = [...document.querySelectorAll('[data-sonner-toast]')].find((el) => el.textContent.includes('Trade added')).getBoundingClientRect();
			const bar = document.querySelector('.ds-shell-bar').getBoundingClientRect();
			return { clear: toast.top >= bar.bottom || toast.bottom <= bar.top, toastTop: toast.top, barBottom: bar.bottom };
		});
		check(`${width}: toast clears all shell controls`, clear.clear, JSON.stringify(clear));
		await page.getByTestId('ds-shell-theme').click();
		await page.getByRole('button', { name: 'Account', exact: true }).click();
		await context.close();
	}
}
