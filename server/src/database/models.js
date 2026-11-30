// Every Mongoose model, for index management scripts and tests.
import { User } from '../modules/users/user.model.js';
import { Session } from '../modules/auth/session.model.js';
import { PasswordResetToken } from '../modules/auth/passwordResetToken.model.js';
import { AuditLog } from '../modules/audit-logs/auditLog.model.js';

export const models = [User, Session, PasswordResetToken, AuditLog];
