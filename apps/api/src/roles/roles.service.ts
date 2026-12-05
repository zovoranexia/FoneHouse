import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { isPermissionKey } from '@fonehaus/shared';
import { AuditService } from '../audit/audit.service';
import { PrincipalService } from '../auth/principal.service';
import type { Principal, RequestContext } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateRoleDto, UpdateRoleDto } from './roles.dto';

const include = {
  permissions: { include: { permission: { select: { key: true } } } },
  _count: { select: { users: { where: { deletedAt: null } } } },
} as const;

type RoleRow = NonNullable<Awaited<ReturnType<RolesService['findRow']>>>;

export interface RoleView {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isStaff: boolean;
  userCount: number;
  permissions: string[];
  createdAt: Date;
  updatedAt: Date;
}

const view = (r: RoleRow): RoleView => ({
  id: r.id,
  key: r.key,
  name: r.name,
  description: r.description,
  isSystem: r.isSystem,
  isStaff: r.isStaff,
  userCount: r._count.users,
  permissions: r.permissions.map((p) => p.permission.key).sort(),
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly principals: PrincipalService,
    private readonly audit: AuditService,
  ) {}

  findRow(id: string) {
    return this.prisma.role.findUnique({ where: { id }, include });
  }

  async list(): Promise<RoleView[]> {
    const rows = await this.prisma.role.findMany({ include, orderBy: [{ isSystem: 'desc' }, { name: 'asc' }] });
    return rows.map(view);
  }

  async get(id: string): Promise<RoleView> {
    const row = await this.findRow(id);
    if (!row) throw new NotFoundException('Role not found');
    return view(row);
  }

  /** The permission catalogue grouped for the matrix editor. */
  async listPermissions() {
    const rows = await this.prisma.permission.findMany({ orderBy: [{ group: 'asc' }, { key: 'asc' }] });
    const groups = new Map<string, Array<{ key: string; resource: string; action: string; description: string | null }>>();
    for (const p of rows) {
      const list = groups.get(p.group) ?? [];
      list.push({ key: p.key, resource: p.resource, action: p.action, description: p.description });
      groups.set(p.group, list);
    }
    return [...groups.entries()].map(([group, permissions]) => ({ group, permissions }));
  }

  async create(dto: CreateRoleDto, ctx: RequestContext): Promise<RoleView> {
    const actor = this.requireActor(ctx);
    await this.assertPermissionKeysValid(dto.permissions);
    this.assertCanGrant(actor, dto.permissions);

    const key = await this.uniqueKey(dto.name);
    const permissionRows = await this.prisma.permission.findMany({ where: { key: { in: dto.permissions } }, select: { id: true } });
    const role = await this.prisma.role.create({
      data: {
        key,
        name: dto.name,
        description: dto.description,
        isStaff: dto.isStaff ?? true,
        isSystem: false,
        permissions: { create: permissionRows.map((p) => ({ permissionId: p.id })) },
      },
      include,
    });
    await this.audit.record(ctx, { action: 'role.create', entityType: 'Role', entityId: role.id, summary: `Created role ${role.key}`, after: { name: role.name, permissions: dto.permissions } });
    return view(role);
  }

  async update(id: string, dto: UpdateRoleDto, ctx: RequestContext): Promise<RoleView> {
    const actor = this.requireActor(ctx);
    const existing = await this.findRow(id);
    if (!existing) throw new NotFoundException('Role not found');
    const before = view(existing);

    if (existing.key === 'SUPER_ADMIN') throw new ForbiddenException('The Super Admin role cannot be modified');
    if (existing.isSystem && dto.isStaff !== undefined && dto.isStaff !== existing.isStaff) {
      throw new ForbiddenException('Staff access of a built-in role cannot be changed');
    }
    if (existing.isSystem && dto.name !== undefined && dto.name !== existing.name) throw new ForbiddenException('Built-in roles cannot be renamed');
    // Editing your own role would let you grant yourself more power, or lock yourself out.
    if (dto.permissions && actor.roleId === id && actor.roleKey !== 'SUPER_ADMIN') {
      throw new ForbiddenException('You cannot edit the permissions of your own role');
    }

    if (dto.permissions) {
      await this.assertPermissionKeysValid(dto.permissions);
      const added = dto.permissions.filter((k) => !before.permissions.includes(k));
      this.assertCanGrant(actor, added);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.role.update({ where: { id }, data: { name: dto.name, description: dto.description, isStaff: dto.isStaff } });
      if (dto.permissions) {
        const rows = await tx.permission.findMany({ where: { key: { in: dto.permissions } }, select: { id: true } });
        const wanted = rows.map((r) => r.id);
        await tx.rolePermission.deleteMany({ where: { roleId: id, permissionId: { notIn: wanted } } });
        await tx.rolePermission.createMany({ data: wanted.map((permissionId) => ({ roleId: id, permissionId })), skipDuplicates: true });
      }
    });
    await this.principals.invalidateRole(id);

    const after = await this.get(id);
    const added = after.permissions.filter((k) => !before.permissions.includes(k));
    const removed = before.permissions.filter((k) => !after.permissions.includes(k));
    await this.audit.record(ctx, {
      action: added.length || removed.length ? 'role.permissions_update' : 'role.update',
      entityType: 'Role',
      entityId: id,
      summary: `Updated role ${after.key}${added.length ? ` (+${added.length})` : ''}${removed.length ? ` (−${removed.length})` : ''}`,
      before: { name: before.name, description: before.description, isStaff: before.isStaff },
      after: { name: after.name, description: after.description, isStaff: after.isStaff, added, removed },
    });
    return after;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    const role = await this.findRow(id);
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new ForbiddenException('Built-in roles cannot be deleted');
    if (role._count.users > 0) throw new ConflictException(`${role._count.users} user(s) still have this role — reassign them first`);
    await this.prisma.role.delete({ where: { id } });
    await this.audit.record(ctx, { action: 'role.delete', entityType: 'Role', entityId: id, summary: `Deleted role ${role.key}`, before: view(role) });
  }

  // ─── helpers ─────────────────────────────────────────────────────────────

  private requireActor(ctx: RequestContext): Principal {
    if (!ctx.actor) throw new ForbiddenException();
    return ctx.actor;
  }

  private async assertPermissionKeysValid(keys: string[]): Promise<void> {
    const unknown = keys.filter((k) => !isPermissionKey(k));
    if (unknown.length > 0) throw new BadRequestException(`Unknown permission(s): ${unknown.join(', ')}`);
  }

  /** You can only grant permissions you hold. */
  private assertCanGrant(actor: Principal, keys: string[]): void {
    if (actor.roleKey === 'SUPER_ADMIN') return;
    const held = new Set(actor.permissions);
    const missing = keys.filter((k) => !held.has(k));
    if (missing.length > 0) throw new ForbiddenException(`You cannot grant permissions you do not hold: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''}`);
  }

  private async uniqueKey(name: string): Promise<string> {
    const base = name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    if (!base) throw new BadRequestException('Role name must contain letters or numbers');
    let key = base;
    for (let i = 2; await this.prisma.role.findUnique({ where: { key }, select: { id: true } }); i++) key = `${base}_${i}`;
    return key;
  }
}
