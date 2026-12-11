/** An element whose own browser menu is worth more than the app's: a link, an editable field, selected text. */
export function keepsBrowserMenu(target: Element | null): boolean {
	if (!target?.closest) return false;
	if (target.closest('a[href], input, textarea, select, [contenteditable=""], [contenteditable="true"]')) {
		return true;
	}
	const selection = window.getSelection();
	return !!selection && !selection.isCollapsed && selection.getRangeAt(0).intersectsNode(target);
}

/**
 * The ContextMenu key and Shift+F10 open the menu on the focused element. Browsers
 * disagree on whether (and where) they raise `contextmenu` for these, so raise one
 * ourselves at the focused element's top-left, which bits-ui opens the menu from.
 */
export function openAtFocus(e: KeyboardEvent) {
	if (e.key !== 'ContextMenu' && !(e.key === 'F10' && e.shiftKey)) return;
	const target = e.target as Element;
	if (keepsBrowserMenu(target)) return;
	e.preventDefault();
	const { left, bottom } = target.getBoundingClientRect();
	target.dispatchEvent(
		new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left, clientY: bottom })
	);
}
