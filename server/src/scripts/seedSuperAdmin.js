import { USER_ROLES } from '@cobuy/shared';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { User, AuditLog } from '../models/index.js';
import { hashPassword } from '../utils/tokens.js';

/**
 * CLI-only bootstrap script for creating the initial SUPER_ADMIN account.
 * Credentials are read strictly from environment variables — never hardcoded.
 *
 * Usage:
 *   SUPER_ADMIN_EMAIL=owner@example.com SUPER_ADMIN_PASSWORD=... SUPER_ADMIN_NAME="Owner" npm run seed:super-admin --workspace=server
 */
async function seedSuperAdmin() {
  const email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || '';
  const name = (process.env.SUPER_ADMIN_NAME || 'Super Admin').trim();

  if (!email || !password || password.length < 12) {
    throw new Error(
      'Provide SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (>= 12 chars) environment variables'
    );
  }

  const connected = await connectDatabase();
  if (!connected) {
    throw new Error('MONGODB_URI must be configured before running seed:super-admin');
  }

  const existing = await User.findOne({ email });
  if (existing) {
    console.log(`Super admin with email ${email} already exists (role: ${existing.role}).`);
    await disconnectDatabase();
    return;
  }

  const passwordHash = await hashPassword(password);
  const superAdmin = await User.create({
    name,
    email,
    passwordHash,
    role: USER_ROLES.SUPER_ADMIN,
    permissions: ['*'],
    isEmailVerified: true,
    isActive: true,
  });

  await AuditLog.create({
    actorId: superAdmin._id,
    actorRole: USER_ROLES.SUPER_ADMIN,
    action: 'SEED_SUPER_ADMIN',
    entityType: 'User',
    entityId: String(superAdmin._id),
    metadata: { email },
  });

  console.log(`Created SUPER_ADMIN account: ${email}`);
  await disconnectDatabase();
}

seedSuperAdmin().catch(async (err) => {
  console.error(err.message);
  await disconnectDatabase().catch(() => {});
  process.exit(1);
});
