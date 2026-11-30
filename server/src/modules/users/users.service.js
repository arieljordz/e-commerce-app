import { User } from './user.model.js';
import { hashPassword } from '../auth/password.js';
import { ApiError } from '../../utils/ApiError.js';

export function createUsersService({ auditLogs }) {
  async function updateProfile(userId, { name, phone }) {
    const set = {};
    const unset = {};
    if (name !== undefined) set.name = name;
    if (phone !== undefined) {
      if (phone === null) unset.phone = 1;
      else set.phone = phone;
    }
    const update = {};
    if (Object.keys(set).length) update.$set = set;
    if (Object.keys(unset).length) update.$unset = unset;

    const user = await User.findByIdAndUpdate(userId, update, {
      returnDocument: 'after',
      runValidators: true,
    });
    if (!user) throw ApiError.notFound('User not found');
    return user;
  }

  /**
   * Creates an admin account (used by the CLI seed script until the admin
   * management screen exists in Phase 6). An existing customer is promoted only
   * when `promote` is set.
   */
  async function createAdmin({ name, email, password }, { actor, promote = false } = {}) {
    const existing = await User.findOne({ email });
    if (existing) {
      if (existing.role === 'admin') {
        throw ApiError.conflict('ADMIN_EXISTS', `${email} is already an admin`);
      }
      if (!promote) {
        throw ApiError.conflict(
          'EMAIL_TAKEN',
          `${email} already has a customer account. Re-run with --promote to make it an admin.`,
        );
      }
      await User.updateOne({ _id: existing._id }, { $set: { role: 'admin', isActive: true } });
      await auditLogs.record({
        actor,
        action: 'user.promoted_to_admin',
        entityType: 'user',
        entityId: existing._id,
        summary: `Promoted ${email} to admin`,
        changes: { before: { role: 'customer' }, after: { role: 'admin' } },
      });
      return { user: await User.findById(existing._id), promoted: true };
    }

    const user = await User.create({
      name,
      email,
      passwordHash: await hashPassword(password),
      role: 'admin',
    });
    await auditLogs.record({
      actor,
      action: 'admin.created',
      entityType: 'user',
      entityId: user._id,
      summary: `Created admin ${email}`,
      changes: { after: { role: 'admin', email } },
    });
    return { user, promoted: false };
  }

  return { updateProfile, createAdmin };
}
