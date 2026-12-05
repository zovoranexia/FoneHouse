import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { TL_MUNICIPALITIES, type Locale } from '@fonehaus/shared';
import { PHONE_RULE } from '../auth/auth.dto';
import { CatalogModule } from '../catalog/catalog.module';
import { ProductsPublicService } from '../catalog/products/products-public.service';
import { CurrentUser, RequestLocale } from '../common/decorators';
import type { Principal } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MUNICIPALITY_CODES = TL_MUNICIPALITIES.map((m) => m.code);
const MAX_ADDRESSES = 10;

// ─── addresses ──────────────────────────────────────────────────────────────

export class CreateAddressDto {
  @ApiPropertyOptional({ example: 'Home' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  label?: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  recipientName!: string;

  @ApiProperty()
  @Transform(trim)
  @Matches(PHONE_RULE, { message: 'phone must be a valid phone number' })
  phone!: string;

  @ApiProperty({ enum: MUNICIPALITY_CODES })
  @IsIn(MUNICIPALITY_CODES)
  municipality!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  administrativePost?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  suco?: string;

  @ApiProperty()
  @Transform(trim)
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  addressLine!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  landmark?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
export class UpdateAddressDto extends PartialType(CreateAddressDto) {}

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
  }

  private async mine(userId: string, id: string) {
    const address = await this.prisma.address.findFirst({ where: { id, userId } });
    if (!address) throw new NotFoundException('Address not found');
    return address;
  }

  async create(userId: string, dto: CreateAddressDto) {
    const count = await this.prisma.address.count({ where: { userId } });
    if (count >= MAX_ADDRESSES) throw new BadRequestException(`You can save up to ${MAX_ADDRESSES} addresses`);
    const makeDefault = dto.isDefault || count === 0;
    return this.prisma.$transaction(async (tx) => {
      if (makeDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      return tx.address.create({ data: { ...dto, userId, isDefault: makeDefault } });
    });
  }

  async update(userId: string, id: string, dto: UpdateAddressDto) {
    await this.mine(userId, id);
    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) await tx.address.updateMany({ where: { userId, isDefault: true, id: { not: id } }, data: { isDefault: false } });
      return tx.address.update({ where: { id }, data: dto });
    });
  }

  async remove(userId: string, id: string) {
    const address = await this.mine(userId, id);
    await this.prisma.address.delete({ where: { id } });
    if (address.isDefault) {
      const next = await this.prisma.address.findFirst({ where: { userId }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  }
}

@ApiTags('Account · Addresses')
@ApiBearerAuth()
@Controller('account/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@CurrentUser() user: Principal) {
    return this.addresses.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: Principal, @Body() dto: CreateAddressDto) {
    return this.addresses.create(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: Principal, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAddressDto) {
    return this.addresses.update(user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: Principal, @Param('id', ParseUUIDPipe) id: string) {
    return this.addresses.remove(user.id, id);
  }
}

// ─── wishlist ───────────────────────────────────────────────────────────────

@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsPublicService,
  ) {}

  async list(userId: string, locale: Locale) {
    const rows = await this.prisma.wishlistItem.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { productId: true } });
    return this.products.cardsByIds(rows.map((r) => r.productId), locale);
  }

  /** Product ids only — lets the storefront fill in the heart icons cheaply. */
  async ids(userId: string): Promise<string[]> {
    return (await this.prisma.wishlistItem.findMany({ where: { userId }, select: { productId: true } })).map((r) => r.productId);
  }

  async add(userId: string, productId: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, status: 'ACTIVE', deletedAt: null }, select: { id: true } });
    if (!product) throw new NotFoundException('Product not found');
    const count = await this.prisma.wishlistItem.count({ where: { userId } });
    if (count >= 200) throw new ConflictException('Your wishlist is full');
    await this.prisma.wishlistItem.upsert({ where: { userId_productId: { userId, productId } }, create: { userId, productId }, update: {} });
  }

  async remove(userId: string, productId: string) {
    await this.prisma.wishlistItem.deleteMany({ where: { userId, productId } });
  }
}

@ApiTags('Account · Wishlist')
@ApiBearerAuth()
@Controller('account/wishlist')
export class WishlistController {
  constructor(private readonly wishlist: WishlistService) {}

  @Get()
  list(@CurrentUser() user: Principal, @RequestLocale() locale: Locale) {
    return this.wishlist.list(user.id, locale);
  }

  @Get('ids')
  ids(@CurrentUser() user: Principal) {
    return this.wishlist.ids(user.id);
  }

  @Put(':productId')
  @HttpCode(204)
  add(@CurrentUser() user: Principal, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.wishlist.add(user.id, productId);
  }

  @Delete(':productId')
  @HttpCode(204)
  remove(@CurrentUser() user: Principal, @Param('productId', ParseUUIDPipe) productId: string) {
    return this.wishlist.remove(user.id, productId);
  }
}

@Module({
  imports: [CatalogModule],
  controllers: [AddressesController, WishlistController],
  providers: [AddressesService, WishlistService],
})
export class AccountModule {}
