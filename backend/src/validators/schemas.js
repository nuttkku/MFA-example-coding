import { z } from 'zod';

// bcrypt ignores everything after the 72nd byte, so a longer password would be
// accepted with any ending. Bytes, not characters: one Thai letter is 3 bytes.
// Only for passwords being set - login still accepts longer input, or accounts
// that already have such a password could no longer sign in.
const BCRYPT_MAX_BYTES = 72;

const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= BCRYPT_MAX_BYTES, 'Password must be at most 72 bytes long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

export const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
});

export const twoFaCodeSchema = z.object({
  code: z.string().max(64).trim().min(6).max(9),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: password,
});

export const createUserSchema = z.object({
  email: z.string().email().max(255),
  fullName: z.string().trim().min(1).max(255),
  role: z.enum(['admin', 'manager', 'user']),
  temporaryPassword: password,
});

export const uuidSchema = z.string().uuid();
export const userIdParamSchema = uuidSchema;

export const updateUserSchema = z
  .object({
    role: z.enum(['admin', 'manager', 'user']).optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .refine((v) => v.role !== undefined || v.status !== undefined, 'Provide a role or a status to change');

export const resetPasswordSchema = z.object({
  temporaryPassword: password,
});

export const listUsersQuerySchema = z.object({
  search: z.string().max(255).optional(),
});

// Shape-only check of a PublicKeyCredential serialised by @simplewebauthn/browser
// (RegistrationResponseJSON / AuthenticationResponseJSON). Everything inside
// `response` is verified cryptographically by @simplewebauthn/server; this just
// rejects obviously malformed bodies before they reach it.
const base64url = z
  .string()
  .max(4096)
  .regex(/^[A-Za-z0-9_-]*$/);
const publicKeyCredential = z.object({
  id: base64url.min(1).max(1024),
  rawId: base64url.min(1).max(1024),
  type: z.literal('public-key'),
  response: z.record(z.string(), z.unknown()),
  clientExtensionResults: z.record(z.string(), z.unknown()).default({}),
  authenticatorAttachment: z.string().max(32).optional(),
});

export const passkeyRegisterSchema = z.object({
  name: z.string().trim().min(1).max(64),
  credential: publicKeyCredential,
});

export const passkeyAssertionSchema = z.object({
  credential: publicKeyCredential,
});
