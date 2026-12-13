export interface FeatureFlagOption<T extends string = string> {
	value: T;
	label: string;
}

export interface FeatureFlagConfig<T extends string> {
	/** Kebab-case, unique in the app. */
	key: string;
	/** The switch's accessible name. */
	label: string;
	options: readonly FeatureFlagOption<T>[];
	default: NoInfer<T>;
	/** Who decides and removes it. */
	owner: string;
	/** ISO date (YYYY-MM-DD) the flag is meant to be gone by. */
	until: string;
}

export interface FeatureFlag<T extends string = string> {
	value: T;
	readonly key: string;
	readonly label: string;
	readonly options: readonly FeatureFlagOption<T>[];
	readonly owner: string;
	readonly until: string;
	readonly overdue: boolean;
}

const storageKey = (key: string) => `ds-flag:${key}`;

function today(): string {
	const d = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * A screen or feature in two or more versions a person switches between. Call
 * during component init. The start is `?flag.<key>=<value>`, else the choice
 * kept in this browser, else `default`; a value that is not an option is ignored.
 */
export function featureFlag<const T extends string>(config: FeatureFlagConfig<T>): FeatureFlag<T> {
	const { key, options } = config;
	const valid = (v: string | null | undefined): v is T =>
		v != null && options.some((o) => o.value === v);
	const keep = (v: T) => {
		try {
			localStorage.setItem(storageKey(key), v);
		} catch {
			// Private window: the choice holds for the visit only.
		}
	};

	let linked: string | null = null;
	let stored: string | null = null;
	try {
		linked = new URLSearchParams(location.search).get(`flag.${key}`);
	} catch {
		// No window: the default.
	}
	try {
		stored = localStorage.getItem(storageKey(key));
	} catch {
		// Blocked storage: nothing kept.
	}

	let value = $state<T>(
		valid(linked) ? linked : valid(stored) ? stored : config.default
	);
	if (valid(linked)) keep(linked);
	const overdue = today() > config.until;

	return {
		get value() {
			return value;
		},
		set value(v: T) {
			value = v;
			keep(v);
		},
		key,
		label: config.label,
		options,
		owner: config.owner,
		until: config.until,
		overdue
	};
}
