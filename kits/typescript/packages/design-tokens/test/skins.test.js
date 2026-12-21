/**
 * The drawn skins: the Household apps kit and the Deepvue skin, carried as DTCG
 * resolvers (tokens/household-kit.resolver.json, tokens/skins/deepvue.resolver.json)
 * and built into dist/*.themes.json.
 *
 * The expected values below are what the design tool computed for each token it
 * could not convert mechanically (composite typography, shadow, alias chains), read
 * from its `resolved` field. The resolver must land on exactly those.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { choices, resolve } from '../lib/resolver.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const deepvue = read('tokens/skins/deepvue.resolver.json');
const kitBuilt = read('dist/household-kit.themes.json').themes;
const deepvueBuilt = read('dist/deepvue.themes.json').themes;

const typo = (fontFamily, fontSize, fontWeight, letterSpacing, lineHeight) => ({
	fontFamily: [fontFamily],
	fontSize,
	fontWeight,
	letterSpacing,
	lineHeight
});

const KIT_TYPOGRAPHY = {
	heading: typo('Avenir Next', '15px', 600, '0px', 1.4666666666666666),
	body: typo('Avenir Next', '14px', 400, '0px', 1.4285714285714286),
	'caption-strong': typo('Avenir Next', '12px', 600, '0px', 1.3333333333333333),
	brand: typo('Fraunces', '15px', 600, '-0.375px', 1.4666666666666666),
	stat: typo('Avenir Next', '17px', 600, '0px', 1.411764705882353),
	'body-strong': typo('Avenir Next', '14px', 600, '0px', 1.4285714285714286),
	display: typo('Fraunces', '28px', 600, '-0.56px', 1.2142857142857142),
	eyebrow: typo('Avenir Next', '11px', 600, '0.66px', 1.4545454545454546),
	caption: typo('Avenir Next', '12px', 400, '0px', 1.3333333333333333),
	answer: typo('Fraunces', '20px', 600, '0px', 1.35),
	code: typo('JetBrains Mono', '12px', 400, '0px', 1.3333333333333333)
};

const DEEPVUE_TYPOGRAPHY = {
	caption: typo('Inter', '11px', 500, '0px', 1.2727),
	label: typo('Inter', '12px', 500, '0px', 1.3333),
	data: typo('Inter', '13px', 500, '0px', 1.3846),
	'data-strong': typo('Inter', '13px', 600, '0px', 1.3846),
	prose: typo('Inter', '14px', 400, '0px', 1.5),
	figure: typo('Inter', '16px', 600, '0px', 1.375),
	'page-title': typo('Inter', '20px', 600, '-0.2px', 1.3),
	answer: typo('Inter', '24px', 600, '0px', 1.25)
};

const popover = (color) => [
	{ offsetX: '0px', offsetY: '8px', blur: '24px', spread: '0px', color, inset: false }
];

test('the kit carries one theme per app and mode, 25 colours each', () => {
	const names = Object.keys(kitBuilt);
	assert.equal(names.length, 10);
	for (const mode of ['light', 'dark']) {
		assert.equal(names.filter((n) => n.endsWith(`-${mode}`)).length, 5);
	}
	for (const [name, theme] of Object.entries(kitBuilt)) {
		const colours = Object.keys(theme).filter((k) => k.startsWith('color.'));
		assert.equal(colours.length, 25, name);
		assert.ok(
			colours.every((k) => /^#[0-9a-f]{6}$/.test(theme[k].$value)),
			name
		);
	}
});

test('every kit theme carries the base set: faces, radii, 11 type styles', () => {
	for (const theme of Object.values(kitBuilt)) {
		assert.deepEqual(theme['font.family.display'].$value, ['Fraunces']);
		assert.deepEqual(theme['font.family.body'].$value, ['Avenir Next']);
		assert.deepEqual(theme['font.family.code'].$value, ['JetBrains Mono']);
		assert.deepEqual(
			['sm', 'md', 'lg', 'xl', 'full'].map((k) => theme[`radius.${k}`].$value),
			['3.6px', '6.8px', '10px', '13.2px', '9999px']
		);
		for (const [name, want] of Object.entries(KIT_TYPOGRAPHY)) {
			assert.deepEqual(theme[`typography.${name}`].$value, want, name);
		}
	}
});

test('kit palette spot values match the drawn file', () => {
	assert.equal(kitBuilt['library-light']['color.primary'].$value, '#0089ed');
	assert.equal(kitBuilt['eight-dark']['color.primary'].$value, '#d9a421');
	assert.equal(kitBuilt['godswood-dark']['color.destructive'].$value, '#e6443d');
	assert.equal(kitBuilt['casefile-light']['color.chart-5'].$value, '#56718e');
	assert.equal(kitBuilt['core-memory-dark']['color.chart-5'].$value, '#a78bfa');
});

test('Deepvue: 8 type styles and the base sizes resolve as drawn', () => {
	assert.equal(choices(deepvue).length, 6);
	const t = deepvueBuilt['dark/godswood-green'];
	for (const [name, want] of Object.entries(DEEPVUE_TYPOGRAPHY)) {
		assert.deepEqual(t[`type.${name}`].$value, want, name);
	}
	assert.equal(t['size.rail'].$value, '216px');
	assert.equal(t['size.table-row'].$value, '34px');
	assert.equal(t['radius.menu'].$value, '12px');
	assert.equal(t['border-width'].$value, '1px');
});

test('Deepvue: the shadow and alias chains resolve to the drawn values', () => {
	const dark = deepvueBuilt['dark/godswood-green'];
	assert.deepEqual(dark['shadow.popover'].$value, popover('#00000059'));
	assert.equal(dark['color.accent'].$value, '#4fb772');
	assert.equal(dark['color.on-accent'].$value, '#121721');
	assert.equal(dark['color.status.neutral'].$value, '#b5bac9');
	assert.equal(dark['color.hairline'].$value, '#ebf1fd14');

	const light = deepvueBuilt['light/eight-gold'];
	assert.deepEqual(light['shadow.popover'].$value, popover('#1018281f'));
	assert.equal(light['color.accent'].$value, '#b8890f');
	assert.equal(light['color.on-accent'].$value, '#1d2230');
	assert.equal(light['color.status.neutral'].$value, '#434a5c');
});

test('no theme leaves an alias unresolved', () => {
	for (const built of [kitBuilt, deepvueBuilt]) {
		for (const theme of Object.values(built)) {
			for (const [name, t] of Object.entries(theme)) {
				assert.ok(!(typeof t.$value === 'string' && t.$value.startsWith('{')), name);
			}
		}
	}
});

test('an alias that names nothing throws', () => {
	const bad = structuredClone(deepvue);
	bad.modifiers.accent.contexts['godswood-green'][0]['on-accent'].dark.$value = '{nope.here}';
	assert.throws(() => resolve(bad, { mode: 'dark', accent: 'godswood-green' }), /nope\.here/);
});
