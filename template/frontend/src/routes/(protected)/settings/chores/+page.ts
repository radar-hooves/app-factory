import type { PageLoad } from './$types';

// A tool page, not the panel its settings siblings are: the table takes the
// frame. A panel's column stops at its measure, since the table's container
// query wrapper asks it for no width.
export const load: PageLoad = () => ({ title: 'Chores', pageType: 'tool' });
