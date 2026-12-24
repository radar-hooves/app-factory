/** SettingsWindow checks, run by drive.mjs. */

// Enough of Tauri for `getCurrentWindow().close()` to be counted.
const TAURI = () => {
	window.isTauri = true;
	window.closes = 0;
	window.__TAURI_INTERNALS__ = {
		metadata: { currentWindow: { label: 'settings' } },
		invoke: async (command, args) => {
			if (command === 'plugin:window|close') window.closes += 1;
			if (command === 'plugin:app|set_app_theme') window.theme = args.theme;
		}
	};
};

const measure = () => {
	const box = (el) => el.getBoundingClientRect();
	const header = box(document.querySelector('[data-slot="settings-window-header"]'));
	const tabs = [...document.querySelectorAll('[role="tab"]')];
	const body = document.querySelector('[data-slot="settings-window-body"]');
	const rows = [...body.querySelectorAll('[data-slot="settings-row"]')];
	const list = box(document.querySelector('[role="tablist"]'));
	return {
		headerTop: header.top,
		headerHeight: header.height,
		leftmost: Math.min(...tabs.map((t) => box(t).left)),
		offCentre: Math.abs((list.left + list.right) / 2 - innerWidth / 2),
		tabsInHeader: tabs.every((t) => box(t).top >= header.top && box(t).bottom <= header.bottom && t.scrollWidth <= t.clientWidth),
		// A row with a tall control or a description may be taller; every other is one line.
		tallRows: rows.filter((r) => !r.querySelector('p, textarea') && box(r).height > 44).length,
		wrapped: rows.filter((r) => {
			const [label, control] = [r.firstElementChild, r.lastElementChild].map(box);
			return control.top >= label.bottom;
		}).length,
		overflow: Math.max(body.scrollWidth - body.clientWidth, document.documentElement.scrollWidth - innerWidth),
		inks: tabs.map((t) => window.__probe.inkRatio(t)),
		dark: document.documentElement.classList.contains('dark')
	};
};

export async function checkSettingsWindow({ engines, check, baseURL, PROBE, SETTLE }) {
	for (const [engine, browser] of Object.entries(engines)) {
		for (const scheme of ['light', 'dark']) {
			const context = await browser.newContext({ viewport: { width: 680, height: 580 }, colorScheme: scheme });
			await context.addInitScript(TAURI);
			const page = await context.newPage();
			page.on('pageerror', (error) => check('settings window: no page error', false, error.message));
			const load = async (url) => {
				await page.goto(`${baseURL}${url}`);
				await page.getByRole('tablist').waitFor();
				await page.addStyleTag({ content: SETTLE });
				await page.addScriptTag({ content: PROBE });
				await page.evaluate(() => document.fonts.ready);
			};
			const show = async (id) => {
				await page.evaluate((hash) => (location.hash = hash), id);
				await page.locator('[role="tab"][data-state="active"]', { hasText: new RegExp(id, 'i') }).waitFor();
			};

			for (const [count, url] of [[4, '/settings'], [6, '/?surface=settings-window&tabs=6']]) {
				await load(url);
				for (const id of ['general', 'shortcuts', 'words', 'advanced']) {
					await show(id);
					const m = await page.evaluate(measure);
					const name = `settings window ${engine} ${scheme} ${count} tabs, ${id}`;
					check(`${name}: header is 52px at the top`, m.headerHeight === 52 && m.headerTop === 0, `${m.headerHeight} at ${m.headerTop}`);
					check(`${name}: tabs clear the traffic lights and sit centred`, m.leftmost >= 80 && m.offCentre <= 1 && m.tabsInHeader, JSON.stringify(m));
					check(`${name}: rows are single lines`, m.tallRows === 0 && m.wrapped === 0, `${m.tallRows} tall, ${m.wrapped} wrapped`);
					check(`${name}: nothing overflows sideways`, m.overflow <= 0, `${m.overflow}px`);
					check(`${name}: tab text reaches 4.5:1`, m.inks.every((ratio) => ratio >= 4.5), m.inks.join(' '));
					check(`${name}: theme follows the system`, m.dark === (scheme === 'dark'), `dark=${m.dark}`);
				}
			}

			const scrolled = await page.evaluate(() => {
				const body = document.querySelector('[data-slot="settings-window-body"]');
				body.scrollTop = 9999;
				return { by: body.scrollTop, header: document.querySelector('header').getBoundingClientRect().top };
			});
			const name = `settings window ${engine} ${scheme}`;
			check(`${name}: the body scrolls under a header that stays`, scrolled.by > 0 && scrolled.header === 0, JSON.stringify(scrolled));
			await show('words');
			await show('advanced');
			const top = await page.locator('[data-slot="settings-window-body"]').evaluate((el) => el.scrollTop);
			check(`${name}: a new tab starts at the top`, top === 0, `${top}`);

			await show('words');
			await page.getByRole('button', { name: 'Language' }).click();
			await page.getByRole('listbox').waitFor();
			await page.keyboard.press('Escape');
			await page.getByRole('listbox').waitFor({ state: 'detached' });
			const first = await page.evaluate(() => window.closes);
			check(`${name}: Escape in an open select closes the select only`, first === 0, `${first} closes`);
			await page.keyboard.press('Escape');
			const second = await page.evaluate(() => window.closes);
			check(`${name}: the next Escape closes the window`, second === 1, `${second} closes`);

			await show('general');
			await page.getByRole('tab', { name: 'General' }).focus();
			await page.keyboard.press('ArrowRight');
			await page.locator('[role="tab"][data-state="active"]', { hasText: 'Shortcuts' }).waitFor();
			const arrow = await page.evaluate(() => ({
				focused: document.activeElement?.textContent.trim(),
				hash: location.hash,
				ring: getComputedStyle(document.activeElement).boxShadow
			}));
			check(`${name}: an arrow key moves the tab, the focus and the hash, with a ring`, arrow.focused === 'Shortcuts' && arrow.hash === '#shortcuts' && arrow.ring !== 'none', JSON.stringify(arrow));

			// A shown window gets its old focus back, and a trigger selects itself on focus.
			await show('general');
			await page.getByRole('tab', { name: 'General' }).focus();
			await show('words');
			await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Words');
			check(`${name}: a hash from outside takes the tab focus with it`, true);

			await show('general');
			const other = scheme === 'dark' ? 'Light' : 'Dark';
			await page.getByRole('radio', { name: other }).click();
			await page.waitForFunction((theme) => window.theme === theme, other.toLowerCase());
			check(`${name}: Appearance sets the app's theme to ${other}`, true, other);
			await context.close();
		}
	}
}
