import { z } from 'zod';

export const feedbackSchema = z.object({
	message: z.string().refine((value) => value.trim().length > 0, 'Describe what happened.'),
	includeScreenshot: z.boolean().default(true)
});
