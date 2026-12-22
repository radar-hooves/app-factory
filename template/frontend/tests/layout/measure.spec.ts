import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { test } from '@playwright/test';

import { measureLayout } from '../../scripts/measure-layout.mjs';

const fixture = readFileSync(new URL('./fixtures/measurement.html', import.meta.url), 'utf8');

test('DOM gate measures capped text, clipped text and short sections at every rendered width', async ({
	page
}) => {
	for (const width of [2600, 1440, 411]) {
		await page.setViewportSize({ width, height: 1000 });
		await page.setContent(fixture);
		const findings = await page.evaluate(measureLayout);
		assert.ok(
			findings.some((f) => f.startsWith('capped text in p#capped')),
			`${width}: ${findings}`
		);
		assert.ok(
			findings.some((f) => f.startsWith('clipped text in p#clipped')),
			`${width}: ${findings}`
		);
		assert.ok(
			findings.some((f) => f.startsWith('short section section#short')),
			`${width}: ${findings}`
		);
		assert.ok(
			findings.some((f) => f.startsWith('clipped text in p#squeezed')),
			`${width}: ${findings}`
		);
		assert.ok(
			findings.some((f) => f.startsWith('short section section#stray ')),
			`${width}: ${findings}`
		);
		assert.ok(!findings.some((f) => /column|short section div/.test(f)), `${width}: ${findings}`);
		assert.ok(!findings.some((f) => f.includes('board-help')), `${width}: ${findings}`);
		await page.addStyleTag({
			content:
				'#capped { max-width: none; } #short { width: auto; } #squeezed { width: auto; overflow: visible; white-space: normal; } #stray { width: 80%; } #clipped { width: auto; overflow: visible; white-space: normal; }'
		});
		assert.deepEqual(await page.evaluate(measureLayout), []);
	}
});

test('reading prose, padding, hidden content and side-by-side columns stay clean', async ({
	page
}) => {
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.setContent(fixture);
	await page.evaluate(() => {
		document.querySelector('.ds-page')!.setAttribute('data-page', 'reading');
		document.querySelector('#short')!.remove();
		document.querySelector('#stray')!.remove();
		(document.querySelector('#squeezed')!.parentElement as HTMLElement).style.display = 'none';
		(document.querySelector('#clipped')!.parentElement as HTMLElement).style.display = 'none';
	});
	assert.deepEqual(await page.evaluate(measureLayout), []);
});
