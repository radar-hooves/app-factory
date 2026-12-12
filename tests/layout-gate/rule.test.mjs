// The template's layout rule is design-core's, byte for byte. Skipped where the skill link
// dangles (an app's or the factory's CI checkout has no master beside it).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SKILL = path.join(ROOT, '.claude/skills/design-core/references/layout.md');
const COPY = path.join(ROOT, 'template/frontend/tests/layout/layout-rule.txt');

test('the shipped layout rule equals design-core', { skip: !existsSync(SKILL) }, () => {
	assert.equal(readFileSync(COPY, 'utf8'), readFileSync(SKILL, 'utf8'));
});

test('the layout gate reads the shipped rule', () => {
	const spec = readFileSync(path.join(ROOT, 'template/frontend/tests/layout/layout-gate.spec.ts'), 'utf8');
	assert.match(spec, /resolve\('tests\/layout\/layout-rule\.txt'\)/);
	assert.ok(existsSync(COPY));
});
