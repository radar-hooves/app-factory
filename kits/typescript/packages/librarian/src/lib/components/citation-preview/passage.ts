/** What a citation's preview says, out of the citation and, where it was read, its document. */
import type { Citation, LoadedDocument } from '../../citations';

export interface Passage {
	before: string;
	cited: string;
	after: string;
	/** The text under the passage does not run on from it. */
	apart?: boolean;
}

/** Characters of the surrounding text shown on each side of the passage. */
const AROUND = 280;

/** The library's anchors open with the page's file stem: `page-004--heading`. */
export function pageOf(anchor: string | undefined): number | null {
	const match = /^page-(\d+)--/.exec(anchor ?? '');
	return match ? Number(match[1]) : null;
}

/** Markdown's own marks dropped, its lines kept: the preview is plain text. */
function plain(markdown: string): string {
	return markdown
		.replace(/\*\*|__|`|^#{1,6}[ \t]+/gm, '')
		.replace(/[ \t]+/g, ' ')
		.replace(/\s*\n\s*/g, '\n')
		.trim();
}

/** Where `quote` sits in `text`, whatever its case and line breaks. */
function find(text: string, quote: string): RegExpExecArray | null {
	const words = quote.split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	return quote ? new RegExp(words.join('\\s+'), 'i').exec(text) : null;
}

/** The end of `text`, cut at a word. */
function lead(text: string): string {
	if (text.length <= AROUND) return text;
	return `…${text.slice(-AROUND).replace(/^\S*\s/, '')}`;
}

/** The start of `text`, cut at a word. */
function trail(text: string): string {
	if (text.length <= AROUND) return text;
	return `${text.slice(0, AROUND).replace(/\s\S*$/, '')}…`;
}

/**
 * The cited passage with the text either side of it, or the citation's own
 * snippet alone where there is no document or its anchor is not in it.
 */
export function passageOf(citation: Citation, document: LoadedDocument | null): Passage {
	const snippet = plain(citation.snippet ?? '');
	const alone = { before: '', cited: snippet, after: '' };
	const sections = document?.sections ?? [];
	const at = sections.findIndex((s) => citation.anchor && s.anchor === citation.anchor);
	if (at < 0) return alone;

	const whole = (i: number) => (sections[i] ? plain(`${sections[i].heading}\n${sections[i].text}`) : '');
	const join = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join('\n');
	const section = whole(at);
	const found = find(section, snippet);
	// A quote the text words differently: the snippet, then how its section reads.
	if (!found) return { ...alone, after: trail(join(section, whole(at + 1))), apart: true };

	const end = found.index + found[0].length;
	const before = section.slice(0, found.index);
	const after = section.slice(end);
	return {
		before: lead(join(whole(at - 1), before)) + (/\s$/.test(before) ? before.slice(-1) : ''),
		cited: found[0],
		after: (/^\s/.test(after) ? after.charAt(0) : '') + trail(join(after, whole(at + 1)))
	};
}
