/**
 * What a settled answer says about itself: where it came from, when that was
 * last confirmed, whether anything backed it at all, and what to ask next.
 *
 * Rendered rather than unit-tested, because every one of these is a
 * CONDITIONAL — the defect each guards against is a line appearing on a turn
 * that has no business carrying it.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import AgentTranscript from '#lib/components/agent-transcript/agent-transcript.svelte';
import type { Block, Outcome } from '#lib/transcript.svelte.js';
import type { Citation } from '#lib/citations.js';

const ANSWER: Block[] = [
	{ kind: 'text', index: 0, text: 'Recreation leave accrues at 20 days a year [1].' }
];

const DONE: Outcome = { turns: 1, durationMs: 4200, costUsd: 0.03 };

const SOURCE: Citation = {
	n: 1,
	document_id: '412',
	title: 'PACMAN Division 2',
	section: 'Part 5',
	verified_at: '2026-06-23'
};

function answer(props: Record<string, unknown> = {}) {
	return render(AgentTranscript, {
		props: {
			question: 'How much recreation leave do I get?',
			blocks: ANSWER,
			outcome: DONE,
			running: false,
			...props
		}
	});
}

describe('the trust mark on a source', () => {
	it('says when the document was last confirmed, in plain words', async () => {
		answer({ citations: [SOURCE] });
		await fireEvent.click(screen.getByRole('button', { name: /source/ }));
		expect(screen.getByText(/verified 23 Jun 2026/)).toBeInTheDocument();
	});

	it('says a document nothing has confirmed is not verified', async () => {
		answer({ citations: [{ ...SOURCE, verified_at: null }] });
		await fireEvent.click(screen.getByRole('button', { name: /source/ }));
		expect(screen.getByText(/not verified/)).toBeInTheDocument();
	});

	it('names no machinery a colleague has no model of', () => {
		answer({ citations: [{ ...SOURCE, verified_at: null }] });
		const article = screen.getByRole('article');
		expect(article.textContent).not.toMatch(/catalogue|index|database|upstream|recheck|stale/i);
	});
});

describe('a question stopped before a word came', () => {
	it('says so, and offers asking again, rather than a blank card', () => {
		const onregenerate = vi.fn();
		answer({ blocks: [], outcome: null, onregenerate });
		expect(screen.getByText('Stopped before an answer came.')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Ask again' })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
	});

	it('says nothing while it is still being answered', () => {
		answer({ blocks: [], outcome: null, running: true });
		expect(screen.queryByText('Stopped before an answer came.')).not.toBeInTheDocument();
	});
});

describe('an answer with nothing behind it', () => {
	it('says so once the turn has settled', () => {
		answer({ citations: [] });
		expect(screen.getByText(/without a source/)).toBeInTheDocument();
	});

	it('says nothing of the kind while the answer is still streaming', () => {
		answer({ citations: [], running: true, outcome: null });
		expect(screen.queryByText(/without a source/)).not.toBeInTheDocument();
	});

	it('says nothing of the kind on an answer that cited something', () => {
		answer({ citations: [SOURCE] });
		expect(screen.queryByText(/without a source/)).not.toBeInTheDocument();
	});

	it('says nothing of the kind on a turn read back out of history', () => {
		// History stores prose and no citations, so an answer that cited three
		// documents comes back looking exactly like one that cited none. The
		// outcome is what separates them: a stored turn has none.
		answer({ citations: [], outcome: null });
		expect(screen.queryByText(/without a source/)).not.toBeInTheDocument();
	});

	it('says nothing of the kind on a turn that failed', () => {
		answer({
			citations: [],
			outcome: { isError: true, unreachable: true }
		});
		expect(screen.queryByText(/without a source/)).not.toBeInTheDocument();
	});

	it('says nothing of the kind on a run that failed WITHOUT saying why', () => {
		// The shape Claude Code's own error_max_turns / error_during_execution
		// terminal frame has: `is_error` set and no message at all. Read as a
		// clean finish, it produced a claim about the sources off a run that
		// never finished looking.
		answer({ citations: [], outcome: { turns: 8, durationMs: 60_000, isError: true } });
		expect(screen.queryByText(/without a source/)).not.toBeInTheDocument();
	});
});

describe('a run that ended in error', () => {
	it('says so even when the run itself said nothing', () => {
		answer({ citations: [], outcome: { turns: 8, durationMs: 60_000, isError: true } });
		expect(screen.getByRole('alert')).toHaveTextContent('Assistant stopped before finishing this one.');
	});

	it('does not wear a duration as though it had finished', () => {
		answer({ citations: [], outcome: { turns: 8, durationMs: 60_000, isError: true } });
		expect(screen.queryByText('60.0s')).not.toBeInTheDocument();
	});

	it("keeps whatever the failure did say, in preference to the package's words", () => {
		answer({ citations: [], outcome: { isError: true, error: 'The archive is closed for maintenance.' } });
		expect(screen.getByRole('alert')).toHaveTextContent('The archive is closed for maintenance.');
	});

	it('says the persona cannot be reached when the stream never opened', () => {
		answer({ citations: [], outcome: { isError: true, unreachable: true }, name: 'penny' });
		expect(screen.getByRole('alert')).toHaveTextContent("Penny can't be reached right now.");
	});
});

describe('the count of sources an answer shows', () => {
	const seven: Citation[] = Array.from({ length: 7 }, (_, i) => ({
		...SOURCE,
		n: i + 1,
		document_id: String(400 + i),
		title: `Document ${i + 1}`
	}));

	it('is the sources the prose cites, not everything retrieved for it', async () => {
		answer({
			citations: seven,
			blocks: [{ kind: 'text', index: 0, text: 'Twenty days a year [2][5].' }]
		});
		expect(screen.getByRole('button', { name: /2 sources/ })).toBeInTheDocument();
		await fireEvent.click(screen.getByRole('button', { name: /2 sources/ }));
		const rows = screen.getAllByRole('listitem');
		expect(rows.map((r) => r.textContent)).toEqual([
			expect.stringContaining('Document 2'),
			expect.stringContaining('Document 5')
		]);
	});

	it('is the one the prose cites', () => {
		answer({
			citations: seven,
			blocks: [{ kind: 'text', index: 0, text: 'Twenty days a year [3].' }]
		});
		expect(screen.getByRole('button', { name: /1 source\b/ })).toBeInTheDocument();
	});

	it.each([false, true])('draws no sources row for an answer citing none (running: %s)', (running) => {
		answer({
			citations: seven,
			blocks: [{ kind: 'text', index: 0, text: 'Twenty days a year.' }],
			running
		});
		expect(screen.queryByRole('button', { name: /source/ })).not.toBeInTheDocument();
	});
});
