"""What a chore refuses, each carrying the household error body's status and code."""


class ChoresError(Exception):
    status_code = 500
    error_code = "internal_error"


class NotFoundError(ChoresError):
    status_code = 404
    error_code = "not_found"


class ConflictError(ChoresError):
    status_code = 409
    error_code = "conflict"
