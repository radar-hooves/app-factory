/** DOM measurements shared by the layout gate and its browser fixtures. */
export function measureLayout() {
	const main = document.querySelector('.ds-page-main') ?? document.querySelector('#ds-main');
	if (!main) return [];
	/** @type {string[]} */
	const findings = [];
	const reading = main.closest('[data-page]')?.getAttribute('data-page') === 'reading';
	/** @param {Element} el */
	const name = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '');
	/** The screen-reader-only idiom: at most 1 px each way, overflow hidden, fully clipped. Never content a reader sees. */
	/** @param {HTMLElement} el */
	const srOnly = (el) => {
		const r = el.getBoundingClientRect();
		const s = getComputedStyle(el);
		return (
			r.width <= 1 &&
			r.height <= 1 &&
			/hidden|clip/.test(s.overflowX) &&
			/hidden|clip/.test(s.overflowY) &&
			(s.clip === 'rect(0px, 0px, 0px, 0px)' || /^inset\(50%/.test(s.clipPath))
		);
	};
	/** @param {Element} el */
	const visible = (el) => {
		const r = el.getBoundingClientRect();
		const style = getComputedStyle(el);
		return (
			r.width > 0 &&
			r.height > 0 &&
			style.visibility === 'visible' &&
			!(el instanceof HTMLElement && srOnly(el))
		);
	};
	/** @param {Element} el */
	const content = (el) => {
		const r = el.getBoundingClientRect();
		const s = getComputedStyle(el);
		const left = r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
		const right = r.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
		return { left, right, width: right - left };
	};
	for (const el of main.querySelectorAll('p, blockquote, pre')) {
		if (!(el instanceof HTMLElement) || !visible(el) || !el.textContent?.trim()) continue;
		const style = getComputedStyle(el);
		if (el.scrollWidth > el.clientWidth + 1 && /hidden|clip/.test(style.overflowX)) {
			findings.push(`clipped text in ${name(el)} (by ${el.scrollWidth - el.clientWidth} px)`);
		}
		const parent = el.parentElement;
		if (reading || !parent) continue;
		const parentStyle = getComputedStyle(parent);
		if (
			parentStyle.display.includes('grid') ||
			(parentStyle.display.includes('flex') && parentStyle.flexDirection.startsWith('row'))
		)
			continue;
		const box = content(parent);
		const rect = el.getBoundingClientRect();
		const range = document.createRange();
		range.selectNodeContents(el);
		const lines = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top)));
		if (
			lines.size > 1 &&
			Math.abs(rect.left - box.left) <= 2 &&
			box.right - rect.right > box.width * 0.15
		) {
			findings.push(
				`capped text in ${name(el)} (${Math.round(box.right - rect.right)} px short of its container)`
			);
		}
	}
	// Compare stacked blocks in one column, never side-by-side grid or flex cells.
	// A wrapping flex row or grid places its cells by design; only block flow or a flex column stacks.
	// A kit dashboard card is placed by the grid's own offsets, never stacked.
	for (const parent of [main, ...main.querySelectorAll('div, section, article')]) {
		const display = getComputedStyle(parent);
		if (
			display.display.includes('grid') ||
			(display.display.includes('flex') && display.flexDirection.startsWith('row'))
		)
			continue;
		const blocks = Array.from(parent.children).filter(
			(el) =>
				/^(DIV|SECTION|ARTICLE|TABLE|UL|OL)$/.test(el.tagName) &&
				el.getAttribute('data-slot') !== 'dashboard-card' &&
				visible(el)
		);
		for (const el of blocks) {
			const rect = el.getBoundingClientRect();
			const wider = blocks.find((other) => {
				if (other === el) return false;
				const r = other.getBoundingClientRect();
				return (
					Math.abs(r.left - rect.left) <= 2 &&
					(rect.bottom <= r.top || r.bottom <= rect.top) &&
					r.right - rect.right > r.width * 0.15
				);
			});
			if (wider)
				findings.push(
					`short section ${name(el)} (${Math.round(wider.getBoundingClientRect().right - rect.right)} px short of its widest sibling)`
				);
		}
	}
	return findings;
}
