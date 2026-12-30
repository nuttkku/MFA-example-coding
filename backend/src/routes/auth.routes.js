import { Router } from 'express';
import { requireAuth, requireAuthAllowingPasswordChange, requirePreAuth } from '../middleware/auth.middleware.js';
import { loginLimiter, twoFaLimiter, generalLimiter } from '../middleware/rateLimit.middleware.js';
import * as auth from '../controllers/auth.controller.js';

const router = Router();

// Ceiling for every auth route; the stricter per-route limiters below stack on top.
router.use(generalLimiter);

router.post('/login', loginLimiter, auth.login);

router.post('/2fa/setup', requirePreAuth('setup'), auth.startTwoFactorSetup);
router.post('/2fa/setup/confirm', twoFaLimiter, requirePreAuth('setup'), auth.confirmTwoFactorSetup);
router.post('/2fa/verify', twoFaLimiter, requirePreAuth('verify'), auth.verifyTwoFactor);

router.post('/refresh', auth.refresh);
router.post('/logout', auth.logout);

router.get('/me', requireAuthAllowingPasswordChange, auth.me);
// Rate-limited like login: it checks the current password, so an unlimited
// endpoint would let a stolen session brute-force that password.
router.post('/change-password', loginLimiter, requireAuthAllowingPasswordChange, auth.changePassword);
router.post('/2fa/backup-codes/regenerate', twoFaLimiter, requireAuth, auth.regenerateBackupCodes);

export default router;
