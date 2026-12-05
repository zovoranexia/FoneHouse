import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { resolveLocalized, type Locale } from '@fonehaus/shared';
import { AuditService } from '../../audit/audit.service';
import { Ctx, Permissions, Public, RequestLocale } from '../../common/decorators';
import { LocalizedField } from '../../common/dto/localized.decorator';
import type { RequestContext } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';

export class CreateAnnouncementDto {
  @LocalizedField({ required: true, maxLength: 220 })
  message!: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^(\/(?!\/)[^\s]*|https:\/\/[^\s]+)$/, { message: 'linkUrl must be a site path or an https:// URL' })
  linkUrl?: string;

  @LocalizedField({ maxLength: 40 })
  linkLabel?: Record<string, string>;

  @ApiPropertyOptional({ enum: ['INFO', 'PROMO', 'WARNING'], default: 'INFO' })
  @IsOptional()
  @IsIn(['INFO', 'PROMO', 'WARNING'])
  style?: 'INFO' | 'PROMO' | 'WARNING';

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startsAt?: Date | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endsAt?: Date | null;
}
export class UpdateAnnouncementDto extends PartialType(CreateAnnouncementDto) {}

@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async publicList(locale: Locale) {
    const now = new Date();
    const rows = await this.prisma.announcement.findMany({
      where: { isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map((a) => ({ id: a.id, message: resolveLocalized(a.message, locale), linkUrl: a.linkUrl, linkLabel: resolveLocalized(a.linkLabel, locale), style: a.style }));
  }

  adminList() {
    return this.prisma.announcement.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }] });
  }

  async adminGet(id: string) {
    const row = await this.prisma.announcement.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Announcement not found');
    return row;
  }

  async create(dto: CreateAnnouncementDto, ctx: RequestContext) {
    this.assertWindow(dto.startsAt, dto.endsAt);
    const row = await this.prisma.announcement.create({ data: { ...dto, sortOrder: dto.sortOrder ?? 0 } });
    await this.audit.record(ctx, { action: 'announcement.create', entityType: 'Announcement', entityId: row.id, summary: 'Created announcement', after: { message: row.message } });
    return row;
  }

  async update(id: string, dto: UpdateAnnouncementDto, ctx: RequestContext) {
    const before = await this.adminGet(id);
    this.assertWindow(dto.startsAt === undefined ? before.startsAt : dto.startsAt, dto.endsAt === undefined ? before.endsAt : dto.endsAt);
    const row = await this.prisma.announcement.update({ where: { id }, data: dto });
    await this.audit.record(ctx, { action: 'announcement.update', entityType: 'Announcement', entityId: id, summary: 'Updated announcement', before: { message: before.message, isActive: before.isActive }, after: { message: row.message, isActive: row.isActive } });
    return row;
  }

  async remove(id: string, ctx: RequestContext): Promise<void> {
    await this.adminGet(id);
    await this.prisma.announcement.delete({ where: { id } });
    await this.audit.record(ctx, { action: 'announcement.delete', entityType: 'Announcement', entityId: id, summary: 'Deleted announcement' });
  }

  private assertWindow(start?: Date | null, end?: Date | null) {
    if (start && end && end <= start) throw new BadRequestException('endsAt must be after startsAt');
  }
}

@ApiTags('Storefront · Announcements')
@Controller('announcements')
export class PublicAnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Public()
  @Get()
  list(@RequestLocale() locale: Locale) {
    return this.announcements.publicList(locale);
  }
}

@ApiTags('Admin · Announcements')
@ApiBearerAuth()
@Controller('admin/announcements')
export class AdminAnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  @Permissions('announcements:read')
  list() {
    return this.announcements.adminList();
  }

  @Get(':id')
  @Permissions('announcements:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.announcements.adminGet(id);
  }

  @Post()
  @Permissions('announcements:create')
  create(@Body() dto: CreateAnnouncementDto, @Ctx() ctx: RequestContext) {
    return this.announcements.create(dto, ctx);
  }

  @Patch(':id')
  @Permissions('announcements:update')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAnnouncementDto, @Ctx() ctx: RequestContext) {
    return this.announcements.update(id, dto, ctx);
  }

  @Delete(':id')
  @HttpCode(204)
  @Permissions('announcements:delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Ctx() ctx: RequestContext) {
    return this.announcements.remove(id, ctx);
  }
}
