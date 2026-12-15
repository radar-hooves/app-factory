/** Field messages from FastAPI; other failures still use the API toast helper. */
export function apiValidationErrors(error: unknown): { field: string; message: string }[] {
	if (!error || typeof error !== 'object' || !('detail' in error) || !Array.isArray(error.detail))
		return [];
	return error.detail.flatMap((entry: unknown) => {
		if (
			!entry ||
			typeof entry !== 'object' ||
			!('loc' in entry) ||
			!Array.isArray(entry.loc) ||
			!('msg' in entry) ||
			typeof entry.msg !== 'string'
		)
			return [];
		const field = entry.loc.at(-1);
		return typeof field === 'string' ? [{ field, message: entry.msg }] : [];
	});
}
