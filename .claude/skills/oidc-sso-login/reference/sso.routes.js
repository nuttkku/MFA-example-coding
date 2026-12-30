import { Router } from 'express';
import { loginLimiter, generalLimiter } from '../middleware/rateLimit.middleware.js';
import * as sso from '../controllers/sso.controller.js';

const router = Router();

// Ceiling for every SSO route; loginLimiter stacks on top where a login happens.
router.use(generalLimiter);

router.get('/providers', sso.getProviders);
router.get('/:provider/start', loginLimiter, sso.startLogin);
router.get('/:provider/callback', loginLimiter, sso.handleCallback);

export default router;
