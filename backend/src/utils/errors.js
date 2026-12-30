export class AppError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Unauthorized') {
    super(401, message);
  }
}

// A missing/expired/invalid access cookie - the one 401 the SPA answers by
// refreshing the session. Tagged `code: 'session'` (error.middleware.js) so a 401
// that is a real answer ("current password is incorrect", expired passkey
// challenge, ...) is never refreshed and replayed.
export class SessionExpiredError extends UnauthorizedError {
  constructor(message = 'Not authenticated') {
    super(message);
    this.code = 'session';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Forbidden') {
    super(403, message);
  }
}

// The account still holds a temporary password. Tagged so a client can tell it
// apart from an RBAC 403 and send the user to the change-password page.
export class PasswordChangeRequiredError extends ForbiddenError {
  constructor(message = 'You must change your password before continuing') {
    super(message);
    this.code = 'password_change_required';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found') {
    super(404, message);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Invalid request', details) {
    super(400, message, details);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Conflict') {
    super(409, message);
  }
}

// Postgres unique_violation: two requests passed the same "does it exist?" check
// at once and the constraint caught the second one.
export function isUniqueViolation(err) {
  return err?.code === '23505';
}
