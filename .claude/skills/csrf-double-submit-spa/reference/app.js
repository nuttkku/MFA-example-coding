import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { env } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import ssoRoutes from './routes/sso.routes.js';
import passkeyRoutes from './routes/passkey.routes.js';
import { csrfProtection, csrfTokenHandler } from './middleware/csrf.middleware.js';
import { notFoundHandler, errorHandler } from './middleware/error.middleware.js';

// Snyk Code reports UseCsurfForExpress here: a name-based false positive (it only
// recognises the deprecated csurf package). CSRF is enforced by csrf-csrf +
// an Origin guard - see middleware/csrf.middleware.js and CLAUDE.md.
export const app = express();

function parseTrustProxy(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

app.set('trust proxy', parseTrustProxy(env.TRUST_PROXY));

// njsscan's "good_helmet_checks" rules report that helmet() IS setting these
// headers (a positive finding), but run as blocking under `--error`. Suppressed
// on this line only - see CLAUDE.md, scan round 4.
// nosemgrep
app.use(helmet());
app.use(
  cors({
    origin: env.FRONTEND_ORIGIN,
    credentials: true,
  }),
);
app.use(cookieParser());
app.get('/api/csrf-token', csrfTokenHandler);
app.use(csrfProtection);
app.use(express.json());
app.use(morgan(env.NODE_ENV === 'development' ? 'dev' : 'combined'));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

// The more specific prefixes come first: authRoutes applies generalLimiter to
// everything under /api/auth, so mounted first it would count these twice.
app.use('/api/auth/sso', ssoRoutes);
app.use('/api/auth/passkeys', passkeyRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
