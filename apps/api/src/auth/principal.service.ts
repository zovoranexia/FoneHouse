import { Injectable } from '@nestjs/common';
import type { Principal } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const TTL_SECONDS = 60;
const key = (userId: string) => `principal:${userId}`;

/**
 * Loads the signed-in user's role and permissions. Cached briefly in Redis; any change to a user,
 * role or permission matrix invalidates the affected entries immediately, so edits in the admin
 * take effect on the next request rather than after token expiry.
 */
@Injectable()
export class PrincipalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  get(userId: string): Promise<Principal | null> {
    return this.redis.remember(key(userId), TTL_SECONDS, () => this.load(userId));
  }

  async invalidateUser(userId: string): Promise<void> {
    await this.redis.del(key(userId)).catch(() => undefined);
  }

  async invalidateRole(roleId: string): Promise<void> {
    const users = await this.prisma.user.findMany({ where: { roleId }, select: { id: true } });
    await this.redis.del(...users.map((u) => key(u.id))).catch(() => undefined);
  }

  private async load(userId: string): Promise<Principal | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null, status: 'ACTIVE' },
      include: { role: { include: { permissions: { include: { permission: { select: { key: true } } } } } } },
    });
    if (!user) return null;
    return toPrincipal(user);
  }
}

type UserWithRole = NonNullable<Awaited<ReturnType<PrismaService['user']['findFirst']>>> & {
  role: { id: string; key: string; name: string; isStaff: boolean; permissions: Array<{ permission: { key: string } }> };
};

export function toPrincipal(user: UserWithRole): Principal {
  const isSuper = user.role.key === 'SUPER_ADMIN';
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    locale: user.locale,
    roleId: user.role.id,
    roleKey: user.role.key,
    roleName: user.role.name,
    isStaff: user.role.isStaff,
    permissions: isSuper ? ['*'] : user.role.permissions.map((rp) => rp.permission.key).sort(),
  };
}
