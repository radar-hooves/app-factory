/**
 * A citation previewed: the passage and the lines around it on hover, Tab and a
 * long press; one read a document; and the snippet alone wherever the read
 * gives nothing, saying nothing of why.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/svelte';
import Conversation from '#lib/components/conversation/conversation.svelte';
import { pageOf, passageOf } from '#lib/components/citation-preview/passage.js';
import type { Citation, LoadedDocument } from '#lib/citations.js';
import type { Turn } from '#lib/transcript.svelte.js';

const CITED: Citation = {
	n: 1,
	document_id: 'doc',
	title: 'Leave manual',
	section: 'Accrual',
	anchor: 'page-004--accrual',
	snippet: 'Leave accrues at 20 days a year.'
};

const DOCUMENT: LoadedDocument = {
	title: 'Leave manual',
	sections: [
		{ anchor: 'page-003--scope', heading: 'Scope', text: 'This applies to permanent members.' },
		{
			anchor: 'page-004--accrual',
			heading: 'Accrual',
			text: 'Read with the scope.\nLeave accrues at **20 days** a year.\nIt is credited monthly.'
		}
	]
};

const TURNS: Turn[] = [
	{
		id: '1',
		question: 'q',
		blocks: [{ kind: 'text', index: 0, text: 'Twenty days [1].' }],
		citations: [CITED],
		outcome: { isError: false }
	}
];

const preview = () => document.querySelector('[data-citation-preview]');
const wait = (ms = 500) => vi.advanceTimersByTimeAsync(ms);

async function chat(props: Record<string, unknown> = {}) {
	const loadDocument = vi.fn(async () => DOCUMENT);
	const view = render(Conversation, { props: { turns: TURNS, running: false, loadDocument, ...props } });
	await wait();
	const chip = view.container.querySelector<HTMLElement>('sup[data-cite="1"]')!;
	return { ...view, chip, loadDocument };
}

async function hover(element: Element) {
	await fireEvent.pointerOver(element, { pointerType: 'mouse' });
	await wait();
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the citation preview', () => {
	it('shows the passage, its surroundings, title and page on hover, over one read', async () => {
		const { chip, loadDocument, getByRole, container } = await chat();
		expect(loadDocument).not.toHaveBeenCalled();
		await hover(chip);
		expect(preview()).toHaveTextContent('Leave manual');
		expect(preview()).toHaveTextContent('Accrual · Page 4');
		expect(preview()).toHaveTextContent('This applies to permanent members. Accrual Read with the scope.');
		expect(preview()).toHaveTextContent('It is credited monthly.');
		expect(preview()?.querySelector('mark')).toHaveTextContent('Leave accrues at 20 days a year.');

		await fireEvent.pointerOut(chip, { pointerType: 'mouse' });
		await wait();
		expect(preview()).toBeNull();

		await fireEvent.click(getByRole('button', { name: /1 source/ }));
		await hover(container.querySelector('li[data-source="1"] button')!);
		expect(preview()).toHaveTextContent('It is credited monthly.');
		expect(loadDocument).toHaveBeenCalledTimes(1);
	});

	it('opens on Tab focus, not on focus handed back, and Escape closes it', async () => {
		const { chip } = await chat();
		chip.focus();
		await wait();
		expect(preview()).toBeNull();
		chip.blur();
		await fireEvent.keyDown(window, { key: 'Tab' });
		chip.focus();
		await wait();
		expect(preview()).not.toBeNull();
		await fireEvent.keyDown(chip, { key: 'Escape' });
		await wait();
		expect(preview()).toBeNull();
	});

	it('opens on a long press without opening the document, and a tap still opens it', async () => {
		const oncite = vi.fn();
		const { chip } = await chat({ oncite });
		await fireEvent.pointerDown(chip, { pointerType: 'touch' });
		await wait();
		await fireEvent.pointerUp(chip, { pointerType: 'touch' });
		await fireEvent.click(chip);
		expect(preview()).not.toBeNull();
		expect(oncite).not.toHaveBeenCalled();

		await fireEvent.pointerDown(chip, { pointerType: 'touch' });
		await fireEvent.pointerUp(chip, { pointerType: 'touch' });
		await fireEvent.click(chip);
		expect(oncite).toHaveBeenCalledWith(CITED);
	});

	it.each([
		['no loadDocument', undefined],
		['a refused read', async () => Promise.reject(new Error('403 forbidden'))],
		['a read cut short of the anchor', async () => ({ ...DOCUMENT, sections: DOCUMENT.sections.slice(0, 1) })]
	])('shows the snippet alone with %s', async (_, loadDocument) => {
		const { chip } = await chat({ loadDocument });
		await hover(chip);
		expect(preview()?.querySelector('.ds-lib-peek-passage')?.textContent?.trim()).toBe(CITED.snippet);
		expect(preview()?.textContent).not.toMatch(/forbidden|can't|permanent/);
	});
});

describe('passageOf', () => {
	it('reads the page off the anchor, where it carries one', () => {
		expect(pageOf('page-012--start')).toBe(12);
		expect(pageOf('part-5')).toBeNull();
	});

	it('sets a quote the text words differently apart from its section', () => {
		const passage = passageOf({ ...CITED, snippet: 'Leave accrues at twenty days.' }, DOCUMENT);
		expect(passage).toMatchObject({ before: '', cited: 'Leave accrues at twenty days.', apart: true });
		expect(passage.after).toContain('Leave accrues at 20 days a year.');
	});

	it('cuts a long surround at a word', () => {
		const long = 'word '.repeat(200);
		const { before, after } = passageOf(CITED, {
			title: 't',
			sections: [{ anchor: CITED.anchor!, heading: '', text: `${long}${CITED.snippet} ${long}` }]
		});
		expect(before.startsWith('…word')).toBe(true);
		expect(before.endsWith('word ')).toBe(true);
		expect(after.endsWith('word…')).toBe(true);
		expect(before.length).toBeLessThan(300);
	});
});
