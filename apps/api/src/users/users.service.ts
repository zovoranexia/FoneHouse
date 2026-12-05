import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../auth/auth.service';
import { PrincipalService } from '../auth/principal.service';
import { hashPassword } from '../common/password';
import type { Paginated, Principal, RequestContext } from '../common/types';
import { changedFields, paginated } from '../common/utils';
import { PrismaService } from '../prisma/prisma.service';
import type { AssignRoleDto, CreateUserDto, ListUsersQuery, UpdateUserDto } from './users.dto';

const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  locale: true,
  status: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  lockedUntil: true,
  createdAt: true,
  updatedAt: true,
  role: { select: { id: true, key: true, name: true, isStaff: true } },
} satisfies Prisma.UserSelect;

export type UserView = Prisma.UserGetPayload<{ select: typeof userSelect }>;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly principals: PrincipalService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQuery): Promise<Paginated<UserView>> {
    const where: Prisma.UserWhereInput = { deletedAt: null };
    if (query.roleId) where.roleId = query.roleId;
    if (query.status) where.status = query.status as Prisma.EnumUserStatusFilter['equals'];
    if (query.isStaff !== undefined) where.role = { isStaff: query.isStaff };
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
      ];
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({ where, select: userSelect, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.limit }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(items, total, query.page, query.limit);
  }

  async get(id: string): Promise<UserView> {
    const user = await this.prisma.user.findFirst({ where: { id, deletedAt: null }, select: userSelect });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(dto: CreateUserDto, ctx: RequestContext): Promise<UserView> {
    const actor = this.requireActor(ctx);
    await this.assertCanGrantRole(actor, dto.roleId);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash: await hashPassword(dto.password),
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        locale: dto.locale ?? 'en',
        roleId: dto.roleId,
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
      select: userSelect,
    });
    await this.audit.record(ctx, { action: 'user.create', entityType: 'User', entityId: user.id, summary: `Created ${user.email} as ${user.role.key}`, after: { email: user.email, role: user.role.key } });
    return user;
  }

  async update(id: string, dto: UpdateUserDto, ctx: RequestContext): Promise<UserView> {
    const actor = this.requireActor(ctx);
    const before = await this.get(id);
    await this.assertCanManageTarget(actor, before);

    if (id === actor.id && dto.password) throw new ForbiddenException('Change your own password from your profile (it asks for the current one)');
    if (id === actor.id && dto.status === 'SUSPENDED') throw new ForbiddenException('You cannot suspend your own account');
    if (dto.status === 'SUSPENDED' && before.role.key === 'SUPER_ADMIN') await this.assertNotLastSuperAdmin(id);

    const data: Prisma.UserUpdateInput = {
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone,
      locale: dto.locale,
      status: dto.status,
      // An admin activating an account that was waiting for e-mail confirmation vouches for the address.
      ...(dto.status === 'ACTIVE' && before.status === 'PENDING_VERIFICATION' ? { emailVerifiedAt: new Date() } : {}),
    };
    if (dto.password) {
      data.passwordHash = await hashPassword(dto.password);
      data.failedLoginAttempts = 0;
      data.lockedUntil = null;
    }
    const after = await this.prisma.user.update({ where: { id }, data, select: userSelect });

    // Suspension or a password reset must end existing sessions right away.
    if (dto.status === 'SUSPENDED' || dto.password) await this.auth.revokeAllSessions(id);
    else await this.principals.invalidateUser(id);

    const diff = changedFields(
      { firstName: before.firstName, lastName: before.lastName, phone: before.phone, locale: before.locale, status: before.status },
      { firstName: after.firstName, lastName: after.lastName, phone: after.phone, locale: after.locale, status: after.status },
    );
    const action = dto.status && dto.status !== before.status ? (dto.status === 'SUSPENDED' ? 'user.suspend' : 'user.reactivate') : dto.password ? 'user.password_reset' : 'user.update';
    await this.audit.record(ctx, { action, entityType: 'User', entityId: id, summary: `${action} ${after.email}`, before: diff.before, after: dto.password ? { ...diff.after, passwordReset: true } : diff.after });
    return after;
  }

  async assignRole(id: string, dto: AssignRoleDto, ctx: RequestContext): Promise<UserView> {
    const actor = this.requireActor(ctx);
    const before = await this.get(id);
    await this.assertCanManageTarget(actor, before);
    if (id === actor.id) throw new ForbiddenException('You cannot change your own role');
    if (before.role.id === dto.roleId) return before;

    await this.assertCanGrantRole(actor, dto.roleId);
    if (before.role.key === 'SUPER_ADMIN') await this.assertNotLastSuperAdmin(id);

    const after = await this.prisma.user.update({ where: { id }, data: { roleId: dto.roleId }, select: userSelect });
    await this.auth.revokeAllSessions(id); // forces re-login with the new permission set
    await this.audit.record(ctx, {
      action: 'user.role_change',
      entityType: 'User',
      entityId: id,
      summary: `${after.email}: ${before.role.key} → ${after.role.key}`,
      before: { role: before.role.key },
      after: { role: after.role.key },
    });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const actor = this.requireActor(ctx);
    const user = await this.get(id);
    await this.assertCanManageTarget(actor, user);
    if (id === actor.id) throw new ForbiddenException('You cannot delete your own account');
    if (user.role.key === 'SUPER_ADMIN') await this.assertNotLastSuperAdmin(id);

    // Soft delete + anonymise PII so the email can be re-registered and order history stays intact.
    // The account also drops to the unprivileged CUSTOMER role so it never pins a staff role in place.
    const customerRole = await this.prisma.role.findUniqueOrThrow({ where: { key: 'CUSTOMER' }, select: { id: true } });
    await this.prisma.user.update({
      where: { id },
      data: {
        roleId: customerRole.id,
        deletedAt: new Date(),
        status: 'SUSPENDED',
        email: `deleted+${id}@deleted.invalid`,
        firstName: 'Deleted',
        lastName: 'User',
        phone: null,
        passwordHash: null,
      },
    });
    await this.prisma.address.deleteMany({ where: { userId: id } });
    await this.auth.revokeAllSessions(id);
    await this.audit.record(ctx, { action: 'user.delete', entityType: 'User', entityId: id, summary: `Deleted ${user.email}`, before: { email: user.email, role: user.role.key } });
  }

  // ─── guard rails ─────────────────────────────────────────────────────────

  private requireActor(ctx: RequestContext): Principal {
    if (!ctx.actor) throw new ForbiddenException();
    return ctx.actor;
  }

  /**
   * Only a SUPER_ADMIN may modify another SUPER_ADMIN, and nobody may modify an account whose role carries permissions they
   * do not hold themselves (otherwise a "users:update" holder could reset the password of a more powerful colleague and sign in as them).
   */
  private async assertCanManageTarget(actor: Principal, target: UserView): Promise<void> {
    if (actor.roleKey === 'SUPER_ADMIN') return;
    if (target.role.key === 'SUPER_ADMIN') throw new ForbiddenException('Only a Super Admin can modify a Super Admin account');
    if (target.id === actor.id) return;
    const role = await this.prisma.role.findUnique({ where: { id: target.role.id }, include: { permissions: { include: { permission: { select: { key: true } } } } } });
    const held = new Set(actor.permissions);
    if (role?.permissions.some((rp) => !held.has(rp.permission.key))) {
      throw new ForbiddenException('You cannot modify an account whose role has permissions you do not hold');
    }
  }

  /**
   * Privilege-escalation guard: you may only hand out a role whose permissions you hold yourself.
   * SUPER_ADMIN may assign anything.
   */
  private async assertCanGrantRole(actor: Principal, roleId: string): Promise<void> {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: { select: { key: true } } } } },
    });
    if (!role) throw new BadRequestException('Unknown role');
    if (actor.roleKey === 'SUPER_ADMIN') return;
    if (role.key === 'SUPER_ADMIN') throw new ForbiddenException('Only a Super Admin can grant the Super Admin role');
    const held = new Set(actor.permissions);
    const missing = role.permissions.map((rp) => rp.permission.key).filter((k) => !held.has(k));
    if (missing.length > 0) {
      throw new ForbiddenException(`You cannot assign a role with permissions you do not hold (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''})`);
    }
  }

  private async assertNotLastSuperAdmin(excludingUserId: string): Promise<void> {
    const others = await this.prisma.user.count({
      where: { id: { not: excludingUserId }, deletedAt: null, status: 'ACTIVE', role: { key: 'SUPER_ADMIN' } },
    });
    if (others === 0) throw new ConflictException('This is the last active Super Admin — create or promote another one first');
  }
}
