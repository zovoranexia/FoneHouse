import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  /** Dotted verb, e.g. "product.price_change", "role.permissions_update", "auth.login_failed". */
  action: string;
  entityType: string;
  entityId?: string | null;
  summary?: string;
  before?: unknown;
  after?: unknown;
  /** Override for events with no signed-in actor (failed logins). */
  actorEmail?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Record an audit entry. Never throws: a failing audit write is logged but must not roll back or
   * block the action it describes. Pass `tx` to write inside the caller's transaction instead.
   */
  async record(ctx: RequestContext, entry: AuditEntry, tx?: Prisma.TransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          actorId: ctx.actor?.id ?? null,
          actorEmail: ctx.actor?.email ?? entry.actorEmail ?? null,
          actorRole: ctx.actor?.roleKey ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          summary: entry.summary?.slice(0, 500),
          before: entry.before === undefined ? undefined : (JSON.parse(JSON.stringify(entry.before)) as Prisma.InputJsonValue),
          after: entry.after === undefined ? undefined : (JSON.parse(JSON.stringify(entry.after)) as Prisma.InputJsonValue),
          ipAddress: ctx.ip,
          userAgent: ctx.userAgent,
        },
      });
    } catch (error) {
      this.logger.error(`Failed to write audit entry ${entry.action}: ${(error as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class AuditCoreModule {}
