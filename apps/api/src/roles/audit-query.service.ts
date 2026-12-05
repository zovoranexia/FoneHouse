import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { Paginated } from '../common/types';
import { paginated } from '../common/utils';
import { PrismaService } from '../prisma/prisma.service';
import type { ListAuditLogsQuery } from '../users/users.dto';

@Injectable()
export class AuditQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListAuditLogsQuery): Promise<Paginated<unknown>> {
    const where: Prisma.AuditLogWhereInput = {
      action: query.action,
      entityType: query.entityType,
      entityId: query.entityId,
      actorId: query.actorId,
      createdAt: query.from || query.to ? { gte: query.from, lt: query.to } : undefined,
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: query.skip, take: query.limit }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginated(items, total, query.page, query.limit);
  }
}
