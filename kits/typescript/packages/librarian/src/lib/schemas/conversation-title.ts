import { z } from 'zod';

export const conversationTitleSchema = z.object({
	title: z.string().trim().min(1, 'Enter a title.').max(120)
});
