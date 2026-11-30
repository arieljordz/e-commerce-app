import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { createUsersService } from '../src/modules/users/users.service.js';
import { createAuditLogService } from '../src/modules/audit-logs/auditLogs.service.js';
import { AuditLog } from '../src/modules/audit-logs/auditLog.model.js';
import { User } from '../src/modules/users/user.model.js';
import { verifyPassword } from '../src/modules/auth/password.js';

useTestDatabase();

const auditLogs = createAuditLogService({ ipHashSecret: 'x'.repeat(32) });
const users = createUsersService({ auditLogs });
const cli = { actor: { type: 'cli' } };
const admin = { name: 'Store Owner', email: 'owner@example.com', password: 'owner password' };

describe('createAdmin (seed script)', () => {
  it('creates an admin with a hashed password and an audit entry', async () => {
    const { user, promoted } = await users.createAdmin(admin, cli);

    expect(promoted).toBe(false);
    expect(user.role).toBe('admin');
    const stored = await User.findById(user._id).select('+passwordHash');
    expect(await verifyPassword(stored.passwordHash, admin.password)).toBe(true);

    const [entry] = await AuditLog.find();
    expect(entry).toMatchObject({ actorType: 'cli', action: 'admin.created', entityType: 'user' });
    expect(JSON.stringify(entry)).not.toContain(admin.password);
  });

  it('refuses duplicates and only promotes a customer when asked', async () => {
    await users.createAdmin(admin, cli);
    await expect(users.createAdmin(admin, cli)).rejects.toMatchObject({ code: 'ADMIN_EXISTS' });

    await User.create({
      name: 'Customer',
      email: 'cust@example.com',
      passwordHash: 'x',
      privacyConsentAt: new Date(),
    });
    await expect(
      users.createAdmin({ ...admin, email: 'cust@example.com' }, cli),
    ).rejects.toMatchObject({ code: 'EMAIL_TAKEN' });

    const { user, promoted } = await users.createAdmin(
      { email: 'cust@example.com' },
      { ...cli, promote: true },
    );
    expect(promoted).toBe(true);
    expect(user.role).toBe('admin');
    expect(await AuditLog.countDocuments({ action: 'user.promoted_to_admin' })).toBe(1);
  });
});

describe('audit log', () => {
  it('is append-only', async () => {
    await users.createAdmin(admin, cli);
    await expect(AuditLog.updateOne({}, { summary: 'changed' })).rejects.toThrow(/append-only/);
    await expect(AuditLog.deleteMany({})).rejects.toThrow(/append-only/);
  });
});
