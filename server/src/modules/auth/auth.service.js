import { randomUUID } from 'node:crypto';
import { User } from '../users/user.model.js';
import { Session } from './session.model.js';
import { PasswordResetToken } from './passwordResetToken.model.js';
import { createAccessTokens } from './accessToken.js';
import { hashPassword, verifyAgainstDummy, verifyPassword } from './password.js';
import { hashIp, randomToken, sha256 } from '../../utils/crypto.js';
import { ApiError } from '../../utils/ApiError.js';
import { restoreInProgress } from '../backup/restoreLock.js';
import { passwordResetEmail } from '../../integrations/email/templates.js';

export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const RESET_TOKEN_TTL_MINUTES = 30;
// Two tabs refreshing at the same moment both present the same token. Within
// this window the second one is told to retry (its cookie is already updated)
// instead of being treated as a stolen-token replay.
export const ROTATION_GRACE_MS = 30 * 1000;

const invalidCredentials = () =>
  new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
const sessionInvalid = () =>
  new ApiError(401, 'UNAUTHORIZED', 'Your session has ended. Please sign in again.');
const resetTokenInvalid = () =>
  new ApiError(400, 'RESET_TOKEN_INVALID', 'This reset link is invalid or has expired');

/**
 * context: { ip, userAgent, requestId }
 * Every function that signs someone in returns { user, tokens } where tokens is
 * { accessToken, refreshToken, refreshExpiresAt } for authCookies.setAuthCookies.
 */
export function createAuthService({ config, emailService, logger, restoreLock }) {
  const accessTokens = createAccessTokens(config.accessTokenSecret);

  async function issueSession(user, context, { familyId, expiresAt } = {}) {
    const refreshToken = randomToken();
    const refreshExpiresAt = expiresAt ?? new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
    await Session.create({
      userId: user._id,
      familyId: familyId ?? randomUUID(),
      tokenHash: sha256(refreshToken),
      expiresAt: refreshExpiresAt,
      lastUsedAt: new Date(),
      userAgent: context.userAgent?.slice(0, 200),
      ipHash: hashIp(config.ipHashSecret, context.ip),
    });
    const accessToken = await accessTokens.sign(user);
    return { accessToken, refreshToken, refreshExpiresAt };
  }

  async function revokeFamily(familyId) {
    await Session.updateMany({ familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  async function revokeAllForUser(userId) {
    await Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  async function register({ name, email, password }, context) {
    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = await User.create({
        name,
        email,
        passwordHash,
        role: 'customer',
        privacyConsentAt: new Date(),
      });
    } catch (err) {
      if (err?.code === 11000) {
        throw ApiError.conflict('EMAIL_TAKEN', 'An account with this email already exists', [
          { path: 'email', message: 'An account with this email already exists' },
        ]);
      }
      throw err;
    }
    return { user, tokens: await issueSession(user, context) };
  }

  async function login({ email, password }, context) {
    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      await verifyAgainstDummy(password);
      throw invalidCredentials();
    }
    const ok = await verifyPassword(user.passwordHash, password);
    if (!ok || !user.isActive) throw invalidCredentials();

    await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
    return { user, tokens: await issueSession(user, context) };
  }

  async function refresh(rawToken, context) {
    if (!rawToken) throw sessionInvalid();
    const now = new Date();
    const session = await Session.findOne({ tokenHash: sha256(rawToken) });
    if (!session || session.revokedAt || session.expiresAt <= now) throw sessionInvalid();

    if (session.replacedAt) {
      if (now - session.replacedAt < ROTATION_GRACE_MS) {
        throw new ApiError(401, 'SESSION_ROTATED', 'Session was just refreshed; retry the request');
      }
      await revokeFamily(session.familyId);
      logger.warn(
        { userId: String(session.userId), familyId: session.familyId },
        'Refresh token reuse detected; session family revoked',
      );
      throw sessionInvalid();
    }

    // During a restore only admins stay signed in; customers' accounts are being replaced.
    if (await restoreLock?.isLocked()) {
      const owner = await User.findById(session.userId).select('role').lean();
      if (owner?.role !== 'admin') throw restoreInProgress();
    }

    // Claim the token atomically so two concurrent refreshes can't both rotate it.
    const claimed = await Session.findOneAndUpdate(
      { _id: session._id, replacedAt: null, revokedAt: null },
      { $set: { replacedAt: now, lastUsedAt: now } },
    );
    if (!claimed) {
      throw new ApiError(401, 'SESSION_ROTATED', 'Session was just refreshed; retry the request');
    }

    const user = await User.findById(session.userId);
    if (!user || !user.isActive) {
      await revokeFamily(session.familyId);
      throw sessionInvalid();
    }

    // Rotation keeps the family's absolute expiry: a login lasts 30 days at most.
    const tokens = await issueSession(user, context, {
      familyId: session.familyId,
      expiresAt: session.expiresAt,
    });
    return { user, tokens };
  }

  async function logout(rawToken) {
    if (!rawToken) return;
    const session = await Session.findOne({ tokenHash: sha256(rawToken) });
    if (session) await revokeFamily(session.familyId);
  }

  async function forgotPassword({ email }) {
    const user = await User.findOne({ email, isActive: true });
    // Same outcome for unknown emails: the caller always answers 202.
    if (!user) return;

    await PasswordResetToken.deleteMany({ userId: user._id, usedAt: null });
    const token = randomToken();
    await PasswordResetToken.create({
      userId: user._id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60 * 1000),
    });

    // The token travels in the URL fragment, which browsers never send to servers
    // or include in Referer headers.
    const resetUrl = `${config.appUrl}/reset-password#token=${token}`;
    const message = passwordResetEmail({
      to: user.email,
      name: user.name,
      resetUrl,
      expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
    });
    // Not awaited: waiting only for existing accounts would make response time reveal them.
    emailService
      .send(message)
      .catch((err) => logger.error({ err }, 'Failed to send password reset email'));
  }

  async function resetPassword({ token, password }) {
    const now = new Date();
    // Consume the token atomically so it can only ever be used once.
    const record = await PasswordResetToken.findOneAndUpdate(
      { tokenHash: sha256(token), usedAt: null, expiresAt: { $gt: now } },
      { $set: { usedAt: now } },
    );
    if (!record) throw resetTokenInvalid();

    const user = await User.findById(record.userId);
    if (!user || !user.isActive) throw resetTokenInvalid();

    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await hashPassword(password), passwordChangedAt: now } },
    );
    await revokeAllForUser(user._id);
  }

  /** Asks a signed-in user to confirm who they are. */
  async function isPasswordOf(userId, password) {
    const user = await User.findById(userId).select('+passwordHash').lean();
    return Boolean(user) && verifyPassword(user.passwordHash, password);
  }

  /** Changes the password, signs out every other session and returns fresh tokens for this one. */
  async function changePassword(userId, { currentPassword, newPassword }, context) {
    const user = await User.findById(userId).select('+passwordHash');
    if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
      throw new ApiError(400, 'INVALID_PASSWORD', 'Current password is incorrect', [
        { path: 'currentPassword', message: 'Current password is incorrect' },
      ]);
    }
    await User.updateOne(
      { _id: user._id },
      { $set: { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date() } },
    );
    await revokeAllForUser(user._id);
    return { user, tokens: await issueSession(user, context) };
  }

  return {
    accessTokens,
    register,
    login,
    refresh,
    logout,
    forgotPassword,
    resetPassword,
    changePassword,
    isPasswordOf,
    // Admin deactivation signs the account out everywhere.
    revokeAllForUser,
  };
}
