import { z } from 'zod';

export const workspaceNameSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, 'Name is required')
		.refine((name) => Array.from(name).length <= 255, 'Use 255 characters or fewer')
});

export const workspaceInvitationSchema = z.object({
	user_id: z.uuid('Choose someone'),
	role: z.enum(['member', 'owner'])
});
