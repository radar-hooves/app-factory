/**
 * Which citation is being previewed, and every way of asking for one: hover,
 * keyboard focus, and a long press on touch. `Conversation` holds one; the
 * marks and the source rows under it attach to it.
 */
import { getContext, setContext } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import type { Citation, LoadDocument, LoadedDocument } from '../../citations';

const HOVER_MS = 300;
/** Long enough to cross the gap from a mark to its preview. */
const LEAVE_MS = 200;
/** Under the platforms' own long press, so theirs finds the preview already open. */
const PRESS_MS = 450;
const KEY = Symbol('citation-previews');

interface Hit {
	element: HTMLElement;
	citation: Citation;
}

export class CitationPreviews {
	shown = $state.raw<{ citation: Citation; anchor: HTMLElement } | null>(null);
	/** Whether the last thing the reader did was Tab: focus handed back by a
	 *  closing pane is not the reader asking. */
	tabbed = false;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#reads = new Map<string, Promise<LoadedDocument | null>>();
	#load: () => LoadDocument | undefined;

	constructor(load: () => LoadDocument | undefined) {
		this.#load = load;
	}

	/** One read a document, kept; a failed or refused one is `null`. */
	read(citation: Citation): Promise<LoadedDocument | null> {
		const id = citation.document_id;
		const load = this.#load();
		if (!id || !load) return Promise.resolve(null);
		let read = this.#reads.get(id);
		if (!read) {
			read = new Promise<LoadedDocument>((resolve) => resolve(load(id))).then(
				(document) => document,
				() => null
			);
			this.#reads.set(id, read);
		}
		return read;
	}

	#later(ms: number, run: () => void) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(run, ms);
	}

	show(citation: Citation, anchor: HTMLElement) {
		clearTimeout(this.#timer);
		// A citation read off the prose may carry nothing to show.
		if (citation.snippet || (citation.document_id && this.#load())) this.shown = { citation, anchor };
	}

	hide = () => {
		clearTimeout(this.#timer);
		this.shown = null;
	};

	/** The pointer is over the preview, or back on its mark. */
	stay = () => clearTimeout(this.#timer);

	leave = () => this.#later(LEAVE_MS, this.hide);

	/** Listen on a container for the citations in it: `find` names the one an
	 *  element matching `selector` stands for. */
	on(selector: string, find: (element: HTMLElement) => Citation | undefined): Attachment<HTMLElement> {
		return (node) => {
			/** A finger down and not yet long enough; then, whether it was. */
			let press: (Hit & { x: number; y: number }) | null = null;
			let held = false;
			const at = (target: EventTarget | null): Hit | null => {
				const element = (target as Element | null)?.closest?.<HTMLElement>(selector);
				const citation = element && find(element);
				return element && citation ? { element, citation } : null;
			};
			// A mouse moving within one mark is neither arriving nor leaving.
			const crossing = (event: PointerEvent): Hit | null => {
				const hit = at(event.target);
				if (!hit || event.pointerType === 'touch') return null;
				return hit.element.contains(event.relatedTarget as Node | null) ? null : hit;
			};
			const cancel = () => {
				if (press) clearTimeout(this.#timer);
				press = null;
			};
			const long = () => {
				if (!press) return;
				const { citation, element } = press;
				press = null;
				held = true;
				this.show(citation, element);
			};
			const listeners = {
				pointerover: (event: PointerEvent) => {
					const hit = crossing(event);
					if (!hit) return;
					if (this.shown?.anchor === hit.element) this.stay();
					else this.#later(HOVER_MS, () => this.show(hit.citation, hit.element));
				},
				pointerout: (event: PointerEvent) => {
					if (crossing(event)) this.leave();
				},
				pointerdown: (event: PointerEvent) => {
					held = false;
					const hit = at(event.target);
					if (!hit || event.pointerType !== 'touch') return;
					press = { ...hit, x: event.clientX, y: event.clientY };
					this.#later(PRESS_MS, long);
				},
				pointermove: (event: PointerEvent) => {
					if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancel();
				},
				pointerup: cancel,
				pointercancel: cancel,
				contextmenu: (event: MouseEvent) => {
					if (!(press || held) || !at(event.target)) return;
					event.preventDefault();
					if (press) clearTimeout(this.#timer);
					long();
				},
				// Captured, so the click that ends a long press opens nothing.
				click: (event: MouseEvent) => {
					if (!at(event.target)) return;
					if (!held) return this.hide();
					held = false;
					event.preventDefault();
					event.stopPropagation();
				},
				keydown: (event: KeyboardEvent) => {
					held = false;
					if ((event.key === 'Enter' || event.key === ' ') && at(event.target)) this.hide();
				},
				focusin: (event: FocusEvent) => {
					const hit = at(event.target);
					if (hit && this.tabbed) this.show(hit.citation, hit.element);
				},
				focusout: (event: FocusEvent) => {
					if (at(event.target)) this.leave();
				}
			};
			const all = Object.entries(listeners) as [string, EventListener][];
			for (const [type, listener] of all) node.addEventListener(type, listener, type === 'click');
			// A re-rendered answer replaces its marks: a preview of a gone one closes.
			const gone = new MutationObserver(() => {
				if (this.shown && !this.shown.anchor.isConnected) this.hide();
			});
			gone.observe(node, { childList: true, subtree: true });
			return () => {
				gone.disconnect();
				for (const [type, listener] of all) node.removeEventListener(type, listener, type === 'click');
				if (this.shown && node.contains(this.shown.anchor)) this.hide();
			};
		};
	}
}

export function providePreviews(load: () => LoadDocument | undefined): CitationPreviews {
	return setContext(KEY, new CitationPreviews(load));
}

/** Absent outside a `Conversation`, where nothing is previewed. */
export function usePreviews(): CitationPreviews | undefined {
	return getContext<CitationPreviews | undefined>(KEY);
}
