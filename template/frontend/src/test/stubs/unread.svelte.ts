// A count in reactive state, as an app holds one for a nav row's badge.
export const unread = $state<{ count: number | undefined }>({ count: undefined });
