import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import { featureFlag, FeatureFlagSwitch } from '#lib/components/ui/feature-flag/index.js';

const options = [
	{ value: 'a', label: 'A' },
	{ value: 'b', label: 'B' }
] as const;

const make = (until = '2999-01-01') =>
	featureFlag({ key: 'orders-layout', label: 'Layout', options, default: 'a', owner: 'ops', until });

const KEY = 'ds-flag:orders-layout';

describe('featureFlag', () => {
	beforeEach(() => {
		localStorage.clear();
		history.replaceState(null, '', '/');
	});
	afterEach(() => vi.useRealTimers());

	it('starts at the default when nothing is kept', () => {
		expect(make().value).toBe('a');
	});

	it('takes the kept choice over the default', () => {
		localStorage.setItem(KEY, 'b');
		expect(make().value).toBe('b');
	});

	it('takes the link over the kept choice, and keeps it', () => {
		localStorage.setItem(KEY, 'a');
		history.replaceState(null, '', '/?flag.orders-layout=b');
		expect(make().value).toBe('b');
		expect(localStorage.getItem(KEY)).toBe('b');
	});

	it('ignores a value that is not an option', () => {
		history.replaceState(null, '', '/?flag.orders-layout=zz');
		localStorage.setItem(KEY, 'yy');
		expect(make().value).toBe('a');
		expect(localStorage.getItem(KEY)).toBe('yy');
	});

	it('keeps a value set on it', () => {
		const flag = make();
		flag.value = 'b';
		expect(flag.value).toBe('b');
		expect(localStorage.getItem(KEY)).toBe('b');
	});

	it('survives blocked storage, the choice lasting the visit', () => {
		const get = Storage.prototype.getItem;
		const set = Storage.prototype.setItem;
		Storage.prototype.getItem = () => {
			throw new Error('blocked');
		};
		Storage.prototype.setItem = () => {
			throw new Error('blocked');
		};
		try {
			const flag = make();
			expect(flag.value).toBe('a');
			flag.value = 'b';
			expect(flag.value).toBe('b');
		} finally {
			Storage.prototype.getItem = get;
			Storage.prototype.setItem = set;
		}
	});

	it('is overdue only after its end date, by the local date', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2027, 0, 30, 12));
		expect(make('2027-01-31').overdue).toBe(false);
		vi.setSystemTime(new Date(2027, 0, 31, 23, 59));
		expect(make('2027-01-31').overdue).toBe(false);
		vi.setSystemTime(new Date(2027, 1, 1, 0, 1));
		expect(make('2027-01-31').overdue).toBe(true);
	});
});

describe('FeatureFlagSwitch', () => {
	beforeEach(() => {
		localStorage.clear();
		history.replaceState(null, '', '/');
	});

	it('is a labelled switch whose options change the flag', async () => {
		const flag = make();
		const { container } = render(FeatureFlagSwitch, { flag });
		expect(screen.getByRole('group', { name: 'Layout' })).toBeInTheDocument();
		const wrapper = container.querySelector('[data-slot="feature-flag"]')!;
		expect(wrapper.getAttribute('title')).toContain('orders-layout');
		expect(wrapper.getAttribute('title')).toContain('ops');
		await fireEvent.click(screen.getByRole('radio', { name: 'B' }));
		expect(flag.value).toBe('b');
		expect(localStorage.getItem(KEY)).toBe('b');
	});

	it('marks an overdue flag and only that', () => {
		const fresh = render(FeatureFlagSwitch, { flag: make() });
		expect(fresh.container.querySelector('[data-overdue]')).toBeNull();
		expect(screen.queryByText('Overdue')).toBeNull();
		fresh.unmount();
		const late = render(FeatureFlagSwitch, { flag: make('2000-01-01') });
		expect(late.container.querySelector('[data-slot="feature-flag"]')).toHaveAttribute(
			'data-overdue'
		);
		expect(screen.getByText('Overdue')).toBeInTheDocument();
		expect(late.container.querySelector('[data-slot="feature-flag"]')!.getAttribute('title')).toContain(
			'meant to end on'
		);
	});
});
