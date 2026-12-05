import { randomBytes } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import type { PrismaClient } from '@prisma/client';
import type { RoleKey } from '@fonehaus/shared';
// Same parameters as apps/api/src/common/password.ts (the runtime image ships prisma/ but not src/, so the seed cannot import it).
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

const generatePassword = () => randomBytes(18).toString('base64url');

export interface SeededCredential {
  email: string;
  role: RoleKey;
  /** Only set when a new account was created with a generated password. */
  generatedPassword?: string;
}

/**
 * Creates the SUPER_ADMIN account. Existing accounts are left untouched
 * (set SEED_ADMIN_RESET_PASSWORD=true to rotate the password).
 */
export async function seedSuperAdmin(prisma: PrismaClient, roleIds: Record<RoleKey, string>): Promise<SeededCredential> {
  const email = (process.env.SEED_ADMIN_EMAIL || 'admin@fonehaus.tl').trim().toLowerCase();
  const configured = process.env.SEED_ADMIN_PASSWORD?.trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (configured && configured.length < 12) {
    throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters.');
  }

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, emailVerifiedAt: true } });
  // An existing account whose address was never confirmed was registered through the public API, not created by a seed run:
  // do not promote it with a password the seed does not control.
  const reset = process.env.SEED_ADMIN_RESET_PASSWORD === 'true' || (!!existing && !existing.emailVerifiedAt);

  if (existing && !reset) {
    await prisma.user.update({ where: { email }, data: { roleId: roleIds.SUPER_ADMIN, status: 'ACTIVE', deletedAt: null } });
    return { email, role: 'SUPER_ADMIN' };
  }

  const password = configured || generatePassword();
  const passwordHash = await hash(password, ARGON2_OPTIONS);

  if (existing) {
    await prisma.user.update({
      where: { email },
      data: { passwordHash, roleId: roleIds.SUPER_ADMIN, status: 'ACTIVE', failedLoginAttempts: 0, lockedUntil: null, deletedAt: null },
    });
  } else {
    await prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName: 'FoneHaus',
        lastName: 'Administrator',
        roleId: roleIds.SUPER_ADMIN,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
  }

  if (isProd && !configured) {
    console.warn('  ⚠ No SEED_ADMIN_PASSWORD set in production — a random password was generated (shown below). Change it after first login.');
  }
  return { email, role: 'SUPER_ADMIN', generatedPassword: configured ? undefined : password };
}

/**
 * One demo account per remaining role so the RBAC matrix can be exercised end to end.
 * Skipped in production. All share one password (SEED_DEMO_PASSWORD or generated).
 */
export async function seedDemoUsers(prisma: PrismaClient, roleIds: Record<RoleKey, string>): Promise<SeededCredential[]> {
  if (process.env.NODE_ENV === 'production') return [];

  const password = process.env.SEED_DEMO_PASSWORD?.trim() || generatePassword();
  const generated = !process.env.SEED_DEMO_PASSWORD?.trim();
  const passwordHash = await hash(password, ARGON2_OPTIONS);

  const demo: Array<{ email: string; first: string; last: string; role: RoleKey; phone?: string }> = [
    { email: 'store.manager@fonehaus.tl', first: 'Maria', last: 'Soares', role: 'STORE_MANAGER' },
    { email: 'finance@fonehaus.tl', first: 'João', last: 'da Costa', role: 'FINANCE_OFFICER' },
    { email: 'inventory@fonehaus.tl', first: 'Ana', last: 'Guterres', role: 'INVENTORY_STAFF' },
    { email: 'editor@fonehaus.tl', first: 'Pedro', last: 'Ximenes', role: 'CONTENT_EDITOR' },
    { email: 'customer@example.com', first: 'Demo', last: 'Customer', role: 'CUSTOMER', phone: '+67077000000' },
  ];

  const out: SeededCredential[] = [];
  for (const d of demo) {
    const existing = await prisma.user.findUnique({ where: { email: d.email }, select: { id: true } });
    if (existing) {
      out.push({ email: d.email, role: d.role });
      continue;
    }
    await prisma.user.create({
      data: {
        email: d.email,
        phone: d.phone,
        passwordHash,
        firstName: d.first,
        lastName: d.last,
        roleId: roleIds[d.role],
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    out.push({ email: d.email, role: d.role, generatedPassword: generated ? password : undefined });
  }
  return out;
}
