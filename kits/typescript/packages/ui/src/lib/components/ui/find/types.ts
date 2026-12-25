export interface FindFilter {
	key: string;
	label: string;
	/** Whether the filter is on. */
	active: boolean;
	/** How many rows it holds, shown beside the label. */
	count?: number;
}

/** A field with many values, picked from a searchable list; several may be on. */
export interface FindField {
	key: string;
	label: string;
	options: FindFilter[];
}

/** A filter that is on and that no control of Find shows, in words. */
export interface FindApplied {
	key: string;
	label: string;
}

export interface FindSaved {
	id: string;
	label: string;
	/** Whether this is the search showing now. */
	active?: boolean;
}
