import { verifyAccessCookie, verifyPreAuthCookie } from '../services/token.service.js';
import { findById } from '../services/user.service.js';
import { SessionExpiredError, ForbiddenError, PasswordChangeRequiredError } from '../utils/errors.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function authenticate({ allowPasswordChangePending = false } = {}) {
  return asyncHandler(async (req, res, next) => {
    const payload = verifyAccessCookie(req);
    const user = await findById(payload.sub);

    if (!user) throw new SessionExpiredError('Not authenticated');
    if (user.status === 'disabled') throw new ForbiddenError('Account disabled');
    // Enforced here, not only by the SPA's redirect: a temporary password an
    // admin handed out must not be enough to use the API directly.
    if (user.must_change_password && !allowPasswordChangePending) throw new PasswordChangeRequiredError();

    req.user = user;
    next();
  });
}

export const requireAuth = authenticate();

// Only for the few routes someone holding a temporary password needs: seeing who
// they are and changing the password (logout and refresh use the refresh cookie).
export const requireAuthAllowingPasswordChange = authenticate({ allowPasswordChangePending: true });

export function requirePreAuth(stage) {
  return (req, res, next) => {
    const payload = verifyPreAuthCookie(req, stage);
    req.preAuthUserId = payload.sub;
    next();
  };
}
