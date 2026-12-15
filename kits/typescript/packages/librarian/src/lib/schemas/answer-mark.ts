import { z } from 'zod';

export const answerMarkSchema = z.object({
	note: z.string().trim().min(1, 'Enter a note.').max(500)
});
