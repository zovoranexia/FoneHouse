import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

export interface FlatCategory {
  id: string;
  slug: string;
  parentId: string | null;
  name: unknown;
  description: unknown;
  imageUrl: string | null;
  iconKey: string | null;
  sortOrder: number;
  showOnHome: boolean;
  homeOrder: number;
}

const FLAT_KEY = 'catalog:categories:flat';
const FLAT_TTL = 300;

/** Small, rarely-changing catalog data cached in Redis. Admin writes call invalidate(). */
@Injectable()
export class CatalogCacheService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** All active, non-deleted categories (raw localized JSON). */
  activeCategories(): Promise<FlatCategory[]> {
    return this.redis.remember(FLAT_KEY, FLAT_TTL, () =>
      this.prisma.category.findMany({
        where: { isActive: true, deletedAt: null },
        select: { id: true, slug: true, parentId: true, name: true, description: true, imageUrl: true, iconKey: true, sortOrder: true, showOnHome: true, homeOrder: true },
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      }),
    );
  }

  /** A category id plus the ids of all its descendants. */
  async categoryAndDescendantIds(rootId: string): Promise<string[]> {
    const all = await this.activeCategories();
    const ids = new Set([rootId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of all) {
        if (c.parentId && ids.has(c.parentId) && !ids.has(c.id)) {
          ids.add(c.id);
          grew = true;
        }
      }
    }
    return [...ids];
  }

  async invalidateCategories(): Promise<void> {
    await this.redis.del(FLAT_KEY).catch(() => undefined);
  }
}
