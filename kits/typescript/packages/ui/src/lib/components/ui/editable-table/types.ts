export type EditorOption = { value: string | number; label: string };

/** One column. Every column a person edits is a column: a field with no column is edited on the record's own page. */
export type EditableColumn<T> = {
	/** The record's field this column shows and edits. */
	key: keyof T & string;
	header: string;
	/** The editor and the format. Default `text`. */
	type?: 'text' | 'number' | 'money' | 'date' | 'select' | 'checkbox';
	/** `select` only. */
	options?: EditorOption[];
	/** `money` only: the field holds integer cents, the editor shows dollars. */
	cents?: boolean;
	/** Shown, never edited (a computed figure). */
	readonly?: boolean;
	/** A blank value is refused and the error comes back to the row. */
	required?: boolean;
	placeholder?: string;
	/** Replaces the formatted value of a cell that is not being edited. */
	display?: (row: T) => string;
	/** Tailwind classes on the column's header and cells, e.g. a width. */
	class?: string;
};

export type EditableValues<T> = Partial<T>;
