import type { PrismaClient } from '@prisma/client';
import { PERMISSION_DEFINITIONS, SYSTEM_ROLES, isPermissionKey, parsePermissionKey, type RoleKey } from '@fonehaus/shared';

/**
 * Upserts the permission catalogue and the built-in roles.
 *
 * Policy:
 *  - The catalogue is authoritative: permissions removed from @fonehaus/shared are deleted
 *    (their role links cascade).
 *  - SUPER_ADMIN is always re-synced to the full catalogue.
 *  - Other system roles get their default permissions only when first created, so edits made
 *    in the admin Role editor survive a re-seed. SEED_SYNC_ROLES=true force-resets them.
 */
export async function seedRbac(prisma: PrismaClient): Promise<Record<RoleKey, string>> {
  const forceSync = process.env.SEED_SYNC_ROLES === 'true';

  // Fail fast on a typo in roles.ts that the compiler could not catch (e.g. via casts).
  for (const role of SYSTEM_ROLES) {
    for (const key of role.permissions) {
      if (!isPermissionKey(key)) throw new Error(`Role ${role.key} references unknown permission "${key}"`);
    }
  }

  // 1. Permissions
  for (const def of PERMISSION_DEFINITIONS) {
    const { resource, action } = parsePermissionKey(def.key);
    await prisma.permission.upsert({
      where: { key: def.key },
      create: { key: def.key, resource, action, group: def.group, description: def.description },
      update: { resource, action, group: def.group, description: def.description },
    });
  }
  const stale = await prisma.permission.deleteMany({ where: { key: { notIn: PERMISSION_DEFINITIONS.map((p) => p.key) } } });
  if (stale.count > 0) console.log(`  removed ${stale.count} obsolete permission(s)`);

  const permissions = await prisma.permission.findMany({ select: { id: true, key: true } });
  const permissionId = new Map(permissions.map((p) => [p.key, p.id]));

  // 2. Roles + role permissions
  const roleIds = {} as Record<RoleKey, string>;
  for (const def of SYSTEM_ROLES) {
    const existing = await prisma.role.findUnique({ where: { key: def.key }, select: { id: true } });
    const role = await prisma.role.upsert({
      where: { key: def.key },
      create: { key: def.key, name: def.name, description: def.description, isSystem: true, isStaff: def.isStaff },
      update: { isSystem: true, isStaff: def.isStaff },
    });
    roleIds[def.key] = role.id;

    const shouldSync = !existing || def.key === 'SUPER_ADMIN' || forceSync;
    if (!shouldSync) continue;

    const desired = def.permissions.map((key) => {
      const id = permissionId.get(key);
      if (!id) throw new Error(`Permission ${key} missing after upsert`);
      return id;
    });

    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: role.id, permissionId: { notIn: desired } } }),
      prisma.rolePermission.createMany({
        data: desired.map((id) => ({ roleId: role.id, permissionId: id })),
        skipDuplicates: true,
      }),
    ]);
    console.log(`  role ${def.key.padEnd(16)} ${desired.length} permission(s)`);
  }

  return roleIds;
}
