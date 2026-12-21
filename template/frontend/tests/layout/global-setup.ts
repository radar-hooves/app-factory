import type { FullConfig } from '@playwright/test';

import { assertLocalOrAbsent } from '../../database-guard';
import { apiPrefix } from '../e2e/app-web-server';

/** The gate renders pages that can write (a seeded fixture, a form); it refuses a backend that is not a throwaway. */
export default async function globalSetup(config: FullConfig): Promise<void> {
	const baseURL = config.projects[0]?.use.baseURL;
	if (!baseURL) throw new Error('No baseURL configured; playwright.layout.config.ts sets one.');
	await assertLocalOrAbsent(baseURL, apiPrefix, 'layout gate');
}
