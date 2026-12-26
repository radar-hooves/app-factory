/**
 * Every state the chat surface can be in, as data.
 *
 * Fixtures rather than a live stream on purpose: a screenshot grid across
 * three widths and two themes has to render the SAME answer every time, and a
 * real model does not. What is faked here is the stream; everything the
 * components then do with it — folding, measuring, citing — is the shipped
 * code (`rules-library/core/verification.md` §Scripts Drive, Models Judge).
 */

/// <reference types="vite/client" />
import type { Artefact, Block, DescribeTool, Turn } from '@poodle64/librarian/transcript';
import type { Citation, LoadedDocument } from '@poodle64/librarian/citations';
import type { AgentEvent } from '@poodle64/librarian/client';
import type { CollectionChoice, CollectionGroup } from '@poodle64/librarian/composer';
import type { ChatCopy } from '@poodle64/librarian/copy';
import { Session } from '@poodle64/librarian/session';
import type {
	ConversationRead,
	ConversationSummary,
	Quota,
	ChatTransport
} from '@poodle64/librarian/chat';
// The package's own fixture, captured from the real CLI — see its
// `captured.ts` for how, and what was sanitised.
import jobStream from '../../../librarian/src/test/fixtures/job-stream.jsonl?raw';
import schemaStream from '../../../librarian/src/test/fixtures/schema-session.jsonl?raw';
import chatStream from '../../../librarian/src/test/fixtures/chat-stream.jsonl?raw';

/** A host may prepend this to every question before it reaches the persona,
 *  and the transcript must never show it. */
const PREAMBLE =
	'You are Outrider, the assistant for ADF pay and conditions. Answer a ' +
	"Defence colleague's question about pay, allowances, leave and conditions of " +
	'service, citing the document and its chapter or part in plain words.';

export const EXAMPLES = [
	'How much recreation leave do I get each year?',
	'What is the rate for the field allowance?',
	'Can I carry leave over when I post?'
];

const text = (index: number, body: string): Block => ({ kind: 'text', index, text: body });

const tool = (index: number, name: string, input: Record<string, unknown>): Block => ({
	kind: 'tool',
	index,
	name,
	rawInput: JSON.stringify(input),
	result: 'Recreation leave accrues at 20 days a year for permanent members.'
});

const SHORT = `Recreation leave accrues at **20 days a year** for a permanent member of the
ADF [1], credited monthly in arrears rather than in a single annual grant.

A member on a period of leave without pay does not accrue it for that period [2].`;

const LONG = `Recreation leave accrues at **20 days a year** for a permanent member of the
ADF [1], credited monthly in arrears rather than as a single annual grant. Reserve
members on continuous full-time service accrue at the same rate for the period of
that service.

## What accrues, and when

| Service category | Days a year | Accrual | Carry-over cap |
| --- | --- | --- | --- |
| Permanent | 20 | Monthly in arrears | 60 days |
| Reserve on CFTS | 20 (pro rata) | Monthly in arrears | 60 days |
| Reserve, other service | Nil | — | — |
| Leave without pay | Nil for the period | Suspended | Unchanged |

Leave is credited on the first day of the month following the month it was
earned, so a member who joins mid-month sees their first credit at the start of
the month after next [2].

## Carrying leave over

A balance above the cap is not lost automatically. The delegate may approve
carriage where operational requirements prevented the leave being taken, and
that approval is recorded against the member's file [3].

> A member should not be disadvantaged where service requirements, and not their
> own choice, prevented leave being taken.

Where a member posts mid-year the balance follows them; there is no acquittal at
the posting.

### Checking a balance

\`\`\`bash
# The self-service view, from any Defence terminal
pmkeys leave --category recreation --member self
\`\`\`

If the figure there disagrees with a pay slip, the pay slip is the record of
what was credited and the self-service view is a projection.

## Sources

1. **PACMAN Division 2** — Part 5, recreation leave
2. **PACMAN Division 2** — Part 5.2, accrual and crediting
3. **PACMAN Division 1** — Part 1, delegate approvals`;

/** Both trust marks in one answer, deliberately: a source last confirmed on a
 *  date, and one nothing has ever confirmed. A grid where every source is
 *  verified proves only half the rendering. */
export const CITATIONS: Citation[] = [
	{
		n: 1,
		document_id: 'pacman-division-2',
		title: 'PACMAN Division 2',
		section: 'Part 5 — Recreation leave',
		anchor: 'page-012--part-5',
		snippet: 'A permanent member accrues 20 days of recreation leave a year.',
		verified_at: '2026-06-23'
	},
	{
		n: 2,
		document_id: 'pacman-division-2',
		title: 'PACMAN Division 2',
		section: 'Part 5.2 — Accrual and crediting',
		anchor: 'page-013--part-5-2',
		snippet: 'Leave is credited monthly in arrears.',
		verified_at: '2026-06-23'
	},
	{
		n: 3,
		document_id: 'pacman-division-1',
		title: 'PACMAN Division 1',
		section: 'Part 1 — Delegate approvals',
		anchor: 'part-1',
		snippet: 'The delegate may approve carriage of a balance above the cap.',
		verified_at: null
	}
];

/** The persona's own boundary, as a host writes it: what it answers from,
 *  then what it does not hold. */
export const SCOPE =
	'Outrider answers from the ADF Pay and Conditions Manual (PACMAN) — pay, leave, allowances ' +
	'and conditions of service, as the instruments themselves set them out.\n\n' +
	'It does not hold your own pay records, your posting order, your unit’s orders, or anything ' +
	'about your individual case. For those, your unit’s administration office is the place to go.';

const DOCUMENTS: Record<string, LoadedDocument> = {
	'pacman-division-2': {
		title: 'PACMAN Division 2 — Leave',
		sections: [
			{
				anchor: 'part-1',
				heading: 'Part 1 — Application',
				text: 'This Division applies to a permanent member of the ADF and to a Reserve member on continuous full-time service.'
			},
			{
				anchor: 'page-012--part-5',
				heading: 'Part 5 — Recreation leave',
				text: 'A permanent member accrues **20 days** of recreation leave a year. A Reserve member on continuous full-time service accrues at the same rate for the period of that service, calculated pro rata.'
			},
			{
				anchor: 'page-013--part-5-2',
				heading: 'Part 5.2 — Accrual and crediting',
				text: 'Leave is credited monthly in arrears, on the first day of the month following the month in which it was earned. A member on leave without pay does not accrue recreation leave for that period.'
			},
			{
				anchor: 'part-6',
				heading: 'Part 6 — Long service leave',
				text: 'Long service leave is dealt with separately and is not affected by a recreation leave balance.'
			}
		]
	},
	'pacman-division-1': {
		title: 'PACMAN Division 1 — Administration',
		sections: [
			{
				anchor: 'part-1',
				heading: 'Part 1 — Delegate approvals',
				text: 'The delegate may approve carriage of a recreation leave balance above the cap where operational requirements prevented the leave being taken. The approval is recorded against the member’s file.'
			},
			{
				anchor: 'part-2',
				heading: 'Part 2 — Records',
				text: 'A record of an approval under Part 1 is retained for seven years.'
			}
		]
	}
};

export async function loadDocument(documentId: string): Promise<LoadedDocument> {
	const found = DOCUMENTS[documentId];
	if (!found) throw new Error(`no such document: ${documentId}`);
	return found;
}

const question = (asked: string) => `${PREAMBLE}\n\n${asked}`;

function splitAt(markdown: string, heading: string): [string, string] {
	const at = markdown.indexOf(heading);
	return [markdown.slice(0, at).trimEnd(), markdown.slice(at)];
}

const UNCITED = `Leave is administered under the one manual across the ADF, and a unit does not
set its own accrual or its own carry-over cap. How a particular unit *schedules* leave — a
stand-down period, a roster, who to ask first — is a local matter, decided at the unit rather
than in an instrument.`;

const ACTIVITY: Block[] = [
	tool(0, 'Grep', { pattern: 'recreation leave' }),
	tool(1, 'Read', { file_path: '/data/staged/pacman-division-2/page-014.md' }),
	tool(2, 'Read', { file_path: '/data/staged/pacman-division-2/page-015.md' })
];

/** What the persona says BETWEEN two tool calls, verbatim off production
 *  (11/09/2026). It reaches the caller as a plain `text` block — the stream
 *  carries no `thinking` blocks at all — so until `segment()` learned to read
 *  its POSITION this rendered unfolded, as the first line of the answer. */
const NARRATION =
	"Let me also check if there's any provision for cashing out while still serving, to be thorough.";

export type LabState =
	| 'empty'
	| 'working'
	| 'streaming'
	| 'answer'
	| 'citations'
	| 'sources'
	| 'attachments'
	| 'narration'
	| 'error'
	| 'stopped'
	| 'not-held'
	| 'chat'
	| 'persona'
	| 'job'
	| 'job-showing'
	| 'job-live'
	| 'job-schema'
	| 'answering'
	| 'mark'
	| 'fair-use'
	| 'limit'
	| 'past'
	| 'live'
	| 'cost'
	| 'collections'
	| 'collections-long';

export interface LabScene {
	turns: Turn[];
	running: boolean;
	value: string;
	files: File[];
	/** Who is answering. Every scene but `persona` is Outrider, which is what
	 *  keeps the default honest: one scene renames the persona and the whole
	 *  surface follows, including the words. */
	name: string;
	/** A session the app started rather than a question the reader asked:
	 *  the host's tool words, artefact, page viewer and composer note. */
	job?: boolean;
	/** The turn whose artefact the host's column is showing. */
	showing?: string;
	/** An answer this page did not see start, begun this long ago (ms). */
	answeringFor?: number;
	/** The host records a verdict on the last answer. */
	mark?: boolean;
	quota?: Quota;
	/** The conversation list beside the conversation, and the one open. */
	past?: ConversationSummary[];
	current?: string;
	/** The collections the person may read, for the composer's picker. */
	collections?: CollectionChoice[];
	/** Driven by the package's own `Chat` over `labChat()`, not seeded. */
	live?: boolean;
}

/**
 * A session the app started: a receipt, read as a job with nobody asking —
 * the prompt, a second message while the session was open, and a third run
 * resumed after it finished. The stream is the real CLI's; what the host adds
 * on top is below, in the host's own words.
 */
const events = (raw: string): AgentEvent[] =>
	raw
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line) as AgentEvent);

const JOB = events(jobStream);

/** The same kind of session under a JSON schema, recorded by godswood: each
 *  run hands in its answer through the CLI's `StructuredOutput` call, the
 *  first having said nothing, the second after a few lines of prose. */
const SCHEMA = events(schemaStream);

/** The host's words for its persona's tools: page slices read, a sum checked. */
export const JOB_WORDS: DescribeTool = (block) => {
	let input: Record<string, unknown> = {};
	try {
		input = JSON.parse(block.rawInput) as Record<string, unknown>;
	} catch {
		/* mid-stream input is partial */
	}
	const page = /page-(\d+)\.png$/.exec(String(input.file_path ?? ''));
	if (block.name === 'Read' && page) {
		return {
			verb: 'Read',
			object: `page ${page[1]}`,
			tally: ['page read', 'pages read'],
			source: { id: `page-${page[1]}`, title: `Page ${page[1]}` }
		};
	}
	const slice = /page-(\d+)-(\d+)\.png$/.exec(String(input.file_path ?? ''));
	if (block.name === 'Read' && slice) {
		const part = slice[2] === '1' ? 'top slice' : 'bottom slice';
		return {
			verb: 'Read',
			object: `page ${slice[1]}, ${part}`,
			tally: ['slice read', 'slices read'],
			source: { id: `page-${slice[1]}-${slice[2]}`, title: `Page ${slice[1]}`, section: part }
		};
	}
	if (block.name === 'Bash') {
		return {
			verb: 'Added up',
			object: 'the line amounts',
			detail: block.result?.split('\n').join(' · '),
			tally: ['sum checked', 'sums checked']
		};
	}
	return undefined;
};

export const JOB_COPY: Partial<ChatCopy> = {
	sources: 'Read from',
	notHeld: '',
	askAgain: 'Run again',
	askPlaceholder: 'Tell the clerk something, or ask why it read a line as it did…'
};

export const JOB_NOTE = 'It carries on from where it stopped.';

/** What the first run handed in, carded under its answer. */
export const JOB_READING: Artefact = {
	title: 'What it read',
	summary: '6 lines and 3 details · adds up to $42.38'
};

/** The host's card for what a run handed in under its schema. */
function handedIn(output: unknown): Artefact | undefined {
	const lines = (output as { data?: { lines?: Array<{ line_total?: number }> } })?.data?.lines;
	if (!Array.isArray(lines)) return undefined;
	const total = lines.reduce((sum, line) => sum + (line.line_total ?? 0), 0);
	return { title: 'What it read', summary: `${lines.length} lines · adds up to $${total.toFixed(2)}` };
}

function job(events: AgentEvent[]): Turn[] {
	const session = new Session();
	for (const event of events) session.apply(event);
	return session.turns.map((turn, index) =>
		index === 0 && turn.outcome ? { ...turn, artefact: JOB_READING } : turn
	);
}

/** A second persona's answer, in a second app's subject matter: the package
 *  is a shape, and nothing in it is about one app. */
const PENNY = `Four bills are waiting on you, worth **$18,420** in total. Two are inside their
payment terms this week; the other two are the concrete supplier's, held since
Friday pending a delivery docket.`;

/** Fixed clock times, so the grid photographs the same transcript every run. */
const CLOCK = Date.UTC(2026, 8, 16, 0, 12);
const minutes = (n: number) => CLOCK + n * 60_000;

function fakeFile(name: string, type: string, size: number): File {
	const made = new File([''], name, { type });
	Object.defineProperty(made, 'size', { value: size });
	return made;
}

/** One settled, cited answer: the short scene the chat states sit on. */
function settled(): Turn {
	return {
		id: 'turn-1',
		question: question('How much recreation leave do I get each year?'),
		blocks: [...ACTIVITY, text(3, SHORT)],
		outcome: { turns: 3, durationMs: 8400 },
		citations: CITATIONS.slice(0, 2),
		at: minutes(0)
	};
}

const QUOTA: Quota = {
	limit: 40,
	remaining: 12,
	exempt: false,
	reached: false,
	resets_at: new Date(new Date().setHours(24, 0, 0, 0)).toISOString(),
	support_url: '/support'
};

/** The subjects the library groups caspo's collections under. */
const SUBJECTS: Record<string, CollectionGroup> = {
	'people-and-conditions': { name: 'people-and-conditions', title: 'People and Conditions' },
	'programme-and-acp': { name: 'programme-and-acp', title: 'Programme and ACP' },
	'audit-and-inquiries': { name: 'audit-and-inquiries', title: 'Audit and Inquiries' },
	'strategy-and-industry-policy': { name: 'strategy-and-industry-policy', title: 'Strategy and Industry Policy' },
	'procurement': { name: 'procurement', title: 'Procurement' },
	'materiel-engineering': { name: 'materiel-engineering', title: 'Materiel Engineering' },
	'airworthiness': { name: 'airworthiness', title: 'Airworthiness' },
};

/** The collections caspo's operator reads, as the app lists them: the library's
 *  committed caspo map (24/10/2026), 57 collections under 7 subjects and one
 *  with none, so the picker is seen at its real size and with its real names. */
export const COLLECTIONS: CollectionChoice[] = [
	{ name: 'pacman', title: 'Pay and Conditions Manual (PACMAN)', shortTitle: 'PACMAN', group: SUBJECTS['people-and-conditions'] },
	{ name: 'caspo-education-modules', title: 'CASPO Education Modules', shortTitle: 'CASPO education modules', group: SUBJECTS['programme-and-acp'] },
	{ name: 'writing-manual-brand-guides', title: 'ADF Writing Manual and Brand Guides', shortTitle: 'ADF writing and brand' },
	{ name: 'adf-superannuation', title: 'ADF Superannuation', shortTitle: 'ADF superannuation', group: SUBJECTS['people-and-conditions'] },
	{ name: 'adf-pay-benefits-tax-transition', title: 'ADF Pay, Benefits, Tax and Transition Guides', shortTitle: 'Pay, benefits and tax', group: SUBJECTS['people-and-conditions'] },
	{ name: 'conditions-of-service-law', title: 'Defence Act, Defence Regulations and DFRT Determinations', shortTitle: 'Service law', group: SUBJECTS['people-and-conditions'] },
	{ name: 'defence-workforce-careers-study', title: 'Defence Workforce, Careers and Sponsored Study', shortTitle: 'Careers and study', group: SUBJECTS['people-and-conditions'] },
	{ name: 'asx-chess-replacement', title: 'ASX CHESS Replacement', shortTitle: 'ASX CHESS', group: SUBJECTS['audit-and-inquiries'] },
	{ name: 'senate-estimates-hansard', title: 'Senate Estimates and Hansard', shortTitle: 'Senate Estimates', group: SUBJECTS['audit-and-inquiries'] },
	{ name: 'major-projects-report', title: 'Defence Major Projects Report (MPR)', shortTitle: 'Major Projects Report', group: SUBJECTS['audit-and-inquiries'] },
	{ name: 'defence-budget', title: 'Defence Budget (PBS and ASPI Cost of Defence)', shortTitle: 'Defence budget', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'export-control-regimes', title: 'Defence Export Controls and Foreign Military Sales', shortTitle: 'Export controls and FMS', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'aukus-pillar-ii', title: 'AUKUS Pillar II', shortTitle: 'AUKUS Pillar II', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'pspf-dspf', title: 'Protective Security Policy Framework (PSPF) and DSPF', shortTitle: 'PSPF and DSPF', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'asd-cyber-security', title: 'ASD Cyber Security Guidance (ISM and Essential Eight)', shortTitle: 'ISM and Essential Eight', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'disp', title: 'Defence Industry Security Program (DISP)', shortTitle: 'DISP', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'defence-organisation', title: 'Defence Organisation and Groups', shortTitle: 'Defence organisation', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'defence-industry-policy', title: 'Defence Industry Policy (DIDS, SDIP and AIC)', shortTitle: 'Defence industry policy', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'national-defence-strategy', title: 'National Defence Strategy and White Papers', shortTitle: 'Defence strategy', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'autonomous-systems-strategy-doctrine', title: 'Autonomous Systems Strategy and Doctrine', shortTitle: 'Autonomous systems', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'responsible-ai', title: 'Responsible AI in Defence', shortTitle: 'Responsible AI', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'uk-defence-strategy-acquisition', title: 'UK Defence Strategy and Acquisition', shortTitle: 'UK defence acquisition', group: SUBJECTS['strategy-and-industry-policy'] },
	{ name: 'us-defence-acquisition', title: 'US Defence Acquisition, Budget and Industrial Base', shortTitle: 'US defence acquisition', group: SUBJECTS['procurement'] },
	{ name: 'test-and-evaluation', title: 'Test and Evaluation Guidance (DOT&E and CDAO)', shortTitle: 'Test and evaluation', group: SUBJECTS['programme-and-acp'] },
	{ name: 'overseas-audit-reports', title: 'Overseas and State Audit Reports (GAO, NAO, NSW, NATO)', shortTitle: 'Overseas audit reports', group: SUBJECTS['audit-and-inquiries'] },
	{ name: 'defence-innovation-marketplaces', title: 'Defence Innovation Marketplaces (Tradewinds, DIU, SBIR)', shortTitle: 'Innovation marketplaces', group: SUBJECTS['procurement'] },
	{ name: 'secure-software-devsecops', title: 'Secure Software and DevSecOps (Platform One, Iron Bank)', shortTitle: 'Secure software', group: SUBJECTS['programme-and-acp'] },
	{ name: 'wog-panels-buyict', title: 'Whole-of-Government Panels and BuyICT', shortTitle: 'WoG panels and BuyICT', group: SUBJECTS['procurement'] },
	{ name: 'other-governments-panels', title: 'Other Governments\' Panels and Schedules (US, UK, NZ, NSW)', shortTitle: 'Other panels', group: SUBJECTS['procurement'] },
	{ name: 'standards-conformance', title: 'Standards Conformance and Certification Programmes', shortTitle: 'Standards conformance', group: SUBJECTS['procurement'] },
	{ name: 'market-makers', title: 'Market Makers and Exchange Liquidity', shortTitle: 'Market makers', group: SUBJECTS['procurement'] },
	{ name: 'platform-markets', title: 'Platform Markets: Economics and Competition Cases', shortTitle: 'Platform markets', group: SUBJECTS['procurement'] },
	{ name: 'air-power-autonomy-research', title: 'Air Power and Autonomy Research', shortTitle: 'Air power research', group: SUBJECTS['programme-and-acp'] },
	{ name: 'digital-engineering', title: 'Digital Engineering', shortTitle: 'Digital engineering', group: SUBJECTS['materiel-engineering'] },
	{ name: 'istari', title: 'Istari Digital Platform', shortTitle: 'Istari', group: SUBJECTS['programme-and-acp'] },
	{ name: 'mosa-open-standards', title: 'Modular Open Systems and Open Standards (MOSA, FACE, SOSA)', shortTitle: 'MOSA and open standards', group: SUBJECTS['programme-and-acp'] },
	{ name: 'civil-international-aviation-guidance', title: 'Civil and International Aviation Safety Guidance (FAA, EASA, CASA, JARUS)', shortTitle: 'Civil aviation safety', group: SUBJECTS['airworthiness'] },
	{ name: 'dasr-dasp-manual', title: 'Defence Aviation Safety Regulation (DASR) and DASP Manual', shortTitle: 'DASR', group: SUBJECTS['airworthiness'] },
	{ name: 'dasdrm', title: 'Defence Aviation Safety Design Requirements Manual (DASDRM)', shortTitle: 'DASDRM', group: SUBJECTS['airworthiness'] },
	{ name: 'modelling-and-simulation', title: 'Simulation and Synthetic Environments (JSE, AFSIM)', shortTitle: 'Simulation', group: SUBJECTS['programme-and-acp'] },
	{ name: 'air-force-open-architectures', title: 'Air Force Open Architectures (A-GRA, OMS, UCI)', shortTitle: 'Open architectures', group: SUBJECTS['programme-and-acp'] },
	{ name: 'cca-overseas', title: 'Collaborative Combat Aircraft Overseas', shortTitle: 'CCA overseas', group: SUBJECTS['programme-and-acp'] },
	{ name: 'ghost-bat', title: 'MQ-28A Ghost Bat (AIR 6015)', shortTitle: 'MQ-28A Ghost Bat', group: SUBJECTS['programme-and-acp'] },
	{ name: 'asdefcon-contracting', title: 'ASDEFCON Contracting Templates', shortTitle: 'ASDEFCON templates', group: SUBJECTS['procurement'] },
	{ name: 'contractor-insurance-acip', title: 'Contractor Insurance (ACIP and ASDEFCON Insurance Handbook)', shortTitle: 'Contractor insurance', group: SUBJECTS['procurement'] },
	{ name: 'commonwealth-contracting-suite', title: 'Commonwealth Contracting Suite', shortTitle: 'Contracting suite', group: SUBJECTS['procurement'] },
	{ name: 'pgpa-finance-rmgs', title: 'PGPA Act and Finance Resource Management Guides', shortTitle: 'PGPA and finance guides', group: SUBJECTS['procurement'] },
	{ name: 'integrity-conduct-fraud', title: 'Integrity, Conduct and Fraud Control', shortTitle: 'Integrity and fraud', group: SUBJECTS['procurement'] },
	{ name: 'procurement-rules-manuals', title: 'Procurement Rules and Manuals (CPRs and DPPM)', shortTitle: 'CPRs and DPPM', group: SUBJECTS['procurement'] },
	{ name: 'records-privacy-whs', title: 'Records, Privacy and Work Health and Safety', shortTitle: 'Records, privacy and WHS', group: SUBJECTS['procurement'] },
	{ name: 'anao-audits', title: 'ANAO Audits', shortTitle: 'ANAO audits', group: SUBJECTS['audit-and-inquiries'] },
	{ name: 'parliamentary-inquiries', title: 'Parliamentary Committee Inquiries', shortTitle: 'Parliamentary inquiries', group: SUBJECTS['audit-and-inquiries'] },
	{ name: 'naval-seaworthiness', title: 'Naval Seaworthiness and Classification Rules', shortTitle: 'Naval seaworthiness', group: SUBJECTS['materiel-engineering'] },
	{ name: 'packaging-standard', title: 'ADF Packaging Standard (DEF(AUST)1000C)', shortTitle: 'ADF packaging standard', group: SUBJECTS['materiel-engineering'] },
	{ name: 'other-materiel-manuals', title: 'Other Materiel Manuals (IPS, Explosive Ordnance, Land Vehicles)', shortTitle: 'Other materiel manuals', group: SUBJECTS['materiel-engineering'] },
	{ name: 'hosting-certification-framework', title: 'Hosting Certification Framework', shortTitle: 'Hosting certification', group: SUBJECTS['procurement'] },
	{ name: 'defence-ictpa', title: 'Defence ICT Procurement Arrangements (ICTPA)', shortTitle: 'Defence ICTPA', group: SUBJECTS['procurement'] }
];

/** The same collections before the library has given any a short title: the
 *  full titles are the rows, and every one must be read to its last word. */
export const COLLECTIONS_LONG: CollectionChoice[] = COLLECTIONS.map(({ shortTitle: _short, ...rest }) => rest);

const at = (n: number) => new Date(minutes(n)).toISOString();

/** A person's past conversations, as the chat slice lists them. */
export const PAST: ConversationSummary[] = [
	{ id: 'past-1', title: 'Recreation leave each year', last_activity_at: at(0) },
	{ id: 'past-2', title: 'Field allowance while deployed', last_activity_at: at(-90) },
	{ id: 'past-3', title: 'Carrying leave over when I post', last_activity_at: at(-2000) },
	{ id: 'past-4', title: 'Long service leave after fifteen years of continuous service', last_activity_at: at(-9000) },
	{ id: 'past-5', title: 'Reunion travel for a member with dependants', last_activity_at: at(-20000) }
];

export function scene(state: LabState): LabScene {
	const base: LabScene = { turns: [], running: false, value: '', files: [], name: 'Outrider' };

	if (state === 'empty') return base;

	if (state === 'live') return { ...base, live: true };

	// The composer's picker: every collection this person may read, by the
	// words each is known by, never by its name.
	if (state === 'collections') {
		return { ...base, collections: COLLECTIONS, turns: [settled()] };
	}
	if (state === 'collections-long') {
		return { ...base, collections: COLLECTIONS_LONG, turns: [settled()] };
	}

	// The answer footer's cost line: an answer that actually cost something,
	// and enough turns behind it that the long-conversation banner is up too.
	if (state === 'cost') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question(
						'Can a reservist claim recreation leave, and does it accrue the same way as for a permanent member?'
					),
					blocks: [...ACTIVITY, text(3, SHORT)],
					outcome: { turns: 3, durationMs: 56_000, costUsd: 0.23 },
					citations: CITATIONS.slice(0, 2),
					at: minutes(0)
				}
			]
		};
	}

	// Reopened from its link on another device while its answer is still
	// being written: the question, and the clock since it was asked.
	if (state === 'answering') {
		return {
			...base,
			running: true,
			answeringFor: 95_000,
			turns: [
				settled(),
				{ id: 'turn-2', question: 'Does it accrue while I am on leave without pay?', blocks: [], outcome: null, at: minutes(4) }
			]
		};
	}

	if (state === 'mark') return { ...base, mark: true, turns: [settled()] };

	if (state === 'fair-use') return { ...base, quota: QUOTA, turns: [settled()] };

	if (state === 'limit') {
		return { ...base, quota: { ...QUOTA, remaining: 0, reached: true }, turns: [settled()] };
	}

	if (state === 'past') return { ...base, past: PAST, current: 'past-1', turns: [settled()] };

	// A session somebody else started, whole: three runs, the reading carded
	// under the first answer, and what it read listed under that.
	if (state === 'job' || state === 'job-showing') {
		const turns = job(JOB);
		return {
			...base,
			name: 'clerk',
			job: true,
			turns,
			showing: state === 'job-showing' ? turns[0].id : undefined
		};
	}

	// Under a schema: each run's card comes from what it handed in, and the
	// second run's few lines stay its answer.
	if (state === 'job-schema') {
		const session = new Session();
		for (const event of SCHEMA) session.apply(event);
		return {
			...base,
			name: 'clerk',
			job: true,
			turns: session.turns.map((turn) => ({
				...turn,
				artefact: handedIn(turn.outcome?.structuredOutput)
			}))
		};
	}

	// The same session caught mid-run: the sum is still being checked.
	if (state === 'job-live') {
		const firstResult = JOB.findIndex((event) => event.type === 'result');
		const lastCall = JOB.slice(0, firstResult).findLastIndex((event) => event.type === 'user');
		return { ...base, name: 'clerk', job: true, running: true, turns: job(JOB.slice(0, lastCall)) };
	}

	// Everything the persona did, and not one word of the answer yet: the ONE quiet
	// line with a disclosure that replaced a stack of tool rows.
	if (state === 'working') {
		return {
			...base,
			running: true,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: ACTIVITY.slice(0, 2),
					outcome: null
				}
			]
		};
	}

	if (state === 'streaming') {
		return {
			...base,
			running: true,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: [...ACTIVITY, text(3, SHORT.slice(0, 210))],
					outcome: null
				}
			]
		};
	}

	// The TAIL of a settled answer: the source list with its trust marks. The long answer's tail is 900px below the fold,
	// so the shot that proves it is its own short scene rather than a
	// scroll position the driver has to hold.
	if (state === 'sources') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: [...ACTIVITY, text(3, SHORT)],
					outcome: { turns: 3, durationMs: 8400 },
					citations: CITATIONS,
				}
			]
		};
	}

	if (state === 'attachments') {
		return {
			...base,
			value: 'Does this posting order change my leave balance?',
			files: [
				fakeFile('posting-order.pdf', 'application/pdf', 842_000),
				fakeFile('payslip-2026-08.png', 'image/png', 214_000),
				fakeFile('notes.md', 'text/markdown', 3_200)
			],
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: [...ACTIVITY, text(3, SHORT)],
					outcome: { turns: 3, durationMs: 8400 },
					citations: CITATIONS.slice(0, 2)
				}
			]
		};
	}

	// An answer the persona gave without citing anything. The one state where the
	// "there may be no document here that covers it" line is the point of the shot.
	if (state === 'not-held') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question('Does my unit run its own leave calendar?'),
					blocks: [
						tool(0, 'Grep', { pattern: 'unit leave calendar' }),
						text(1, UNCITED)
					],
					outcome: { turns: 2, durationMs: 5200 }
				}
			]
		};
	}

	// The persona goes back to its tools part-way through, saying so as it goes. The
	// sentence is its working-out, not its answer, and the shot is of it
	// folded into the activity line with the answer whole underneath.
	if (state === 'narration') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: [
						...ACTIVITY,
						text(3, NARRATION),
						tool(4, 'Read', { file_path: '/data/staged/pacman-division-2/page-031.md' }),
						text(5, SHORT)
					],
					outcome: { turns: 4, durationMs: 9700 },
					citations: CITATIONS.slice(0, 2)
				}
			]
		};
	}

	// The session expired mid-conversation: the ask was redirected and blocked,
	// so the stream never opened. The turn says so in the persona's own voice
	// and settles, which is what re-enables Send — the shot to check is the
	// composer, which carries a live send button rather than a stop square.
	if (state === 'error') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: ACTIVITY,
					outcome: { isError: true, unreachable: true },
					at: minutes(0)
				}
			]
		};
	}

	// Three turns, which is the state the director was actually looking at and
	// the one no single-turn shot can make a claim about: whether a
	// conversation reads AS a conversation — bounded cards, one voice against
	// the other, a measure a line of prose can be read across.
	if (state === 'chat') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: [...ACTIVITY, text(3, SHORT)],
					outcome: { turns: 3, durationMs: 8400 },
					citations: CITATIONS.slice(0, 2),
					at: minutes(0)
				},
				{
					id: 'turn-2',
					question: question('Does my unit run its own leave calendar?'),
					blocks: [tool(0, 'Grep', { pattern: 'unit leave calendar' }), text(1, UNCITED)],
					outcome: { turns: 2, durationMs: 5200 },
					at: minutes(3)
				},
				{
					id: 'turn-3',
					question: question('Show me the carry-over caps by service category.'),
					blocks: [...ACTIVITY, text(3, splitAt(LONG, '## Carrying leave over')[0])],
					outcome: { turns: 4, durationMs: 11_200 },
					citations: CITATIONS,
					at: minutes(5)
				}
			]
		};
	}

	// The same surface, answering as somebody else. Nothing in the package
	// names a persona any more, so every word here — the working line, the
	// uncited note, the scope label, the placeholder — follows this one prop.
	if (state === 'persona') {
		return {
			...base,
			name: 'penny',
			turns: [
				{
					id: 'turn-1',
					question: 'Which bills are waiting on my approval?',
					blocks: [tool(0, 'Grep', { pattern: 'pending approvals' }), text(1, PENNY)],
					outcome: { turns: 2, durationMs: 4100 },
					at: minutes(0)
				},
				{
					id: 'turn-2',
					question: 'And the one from the concrete supplier?',
					blocks: ACTIVITY.slice(0, 2),
					outcome: null,
					at: minutes(2)
				}
			],
			running: true
		};
	}

	if (state === 'stopped') {
		return {
			...base,
			turns: [
				{
					id: 'turn-1',
					question: question('How much recreation leave do I get each year?'),
					blocks: [...ACTIVITY, text(3, SHORT.slice(0, 120))],
					outcome: { turns: 2, durationMs: 3100 }
				}
			]
		};
	}

	// `answer` and `citations` render the same turn; the difference is whether
	// the source pane has been opened, which is a click the driver makes.
	//
	// Deliberately TWO text blocks, which catches a Sources block being lifted
	// off the joined answer rather than off the block that carries it. Both sit
	// AFTER the last tool call: a text block with a tool call still to come is
	// narration now, and an answer written around one would fold its own first
	// half away. The `narration` scene is that shape, on purpose.
	const [opening, rest] = splitAt(LONG, '## Carrying leave over');
	return {
		...base,
		turns: [
			{
				id: 'turn-1',
				question: question('How much recreation leave do I get each year?'),
				blocks: [
					...ACTIVITY,
					tool(3, 'Read', { file_path: '/data/staged/pacman-division-1/page-002.md' }),
					text(4, opening),
					text(5, rest)
				],
				outcome: { turns: 4, durationMs: 12_600 },
				citations: CITATIONS,
			}
		]
	};
}

const CHAT = events(chatStream);

function pause(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, ms);
		signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
	});
}

/**
 * The chat routes, faked in the browser for the `live` scene, which the
 * package's own `Chat` drives: every answer is the real CLI's captured
 * stream, the allowance counts down, and "Field allowance while deployed" is
 * still being answered for its first two reads.
 */
export function labChat(): ChatTransport {
	let asked = 0;
	let reads = 0;
	const listed = PAST.map((c) => ({ ...c }));
	const first = {
		question: 'Is the field allowance paid while deployed?',
		answer: SHORT,
		at: at(-91),
		citations: CITATIONS.slice(0, 2)
	};
	const conversation = (id: string, answering = false): ConversationRead => {
		const since = new Date(Date.now() - 40_000).toISOString();
		const summary = listed.find((c) => c.id === id) ?? listed[0];
		if (id !== 'past-2') return { ...summary, turns: [first] };
		const later = { question: 'And while I am in transit?', at: since };
		return answering
			? { ...summary, answering_since: since, turns: [first, { ...later, answer: '' }] }
			: { ...summary, turns: [first, { ...later, answer: UNCITED }] };
	};
	return {
		async *ask({ signal }) {
			asked += 1;
			for (const event of CHAT) {
				if (signal.aborted) return;
				await pause(60, signal);
				yield event;
			}
		},
		read: async (id) => {
			if (id === 'past-2') reads += 1;
			return conversation(id, id === 'past-2' && reads <= 2);
		},
		stop: async () => undefined,
		quota: async () => ({ ...QUOTA, remaining: 40 - asked, limit: 40 }),
		list: async () => listed.map((c) => ({ ...c })),
		rename: async (id, title) => {
			const row = listed.find((c) => c.id === id);
			if (row) row.title = title;
		},
		remove: async (id) => {
			listed.splice(listed.findIndex((c) => c.id === id), 1);
		},
		download: async () => ({ name: 'conversation.md', body: new Blob(['# Conversation']) }),
		mark: async () => undefined
	};
}
