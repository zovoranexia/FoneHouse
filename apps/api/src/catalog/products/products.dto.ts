import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { LOCALES, PRODUCT_STATUSES } from '@fonehaus/shared';
import { AssetUrl } from '../../common/dto/asset-url.decorator';
import { LocalizedField } from '../../common/dto/localized.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { SLUG_RULE, SeoDto } from '../categories/categories.dto';

const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const price = () => IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false });

// ─── public listing ────────────────────────────────────────────────────────

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc', 'rating', 'popular'] as const;

export class ProductListQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: LOCALES, description: 'Content language (also accepted via X-Locale / Accept-Language headers)' })
  @IsOptional()
  @IsIn(LOCALES as readonly string[])
  locale?: string;

  @ApiPropertyOptional({ default: 24, maximum: 48 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(48)
  override limit: number = 24;

  @ApiPropertyOptional({ description: 'Search text (name in any language, brand, SKU, tags)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ description: 'Category slug; includes sub-categories' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @ApiPropertyOptional({ description: 'Comma-separated brand slugs' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  brand?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Only products with at least one purchasable variant' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  minRating?: number;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS, default: 'newest' })
  @IsOptional()
  @IsIn(PRODUCT_SORTS as readonly string[])
  sort: (typeof PRODUCT_SORTS)[number] = 'newest';

  @ApiPropertyOptional({ description: 'Homepage "Featured Products" grid' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({ description: 'Homepage spotlight cards' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  spotlight?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  newArrival?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  hot?: boolean;

  @ApiPropertyOptional({ description: 'Only products currently in an active flash sale' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  flashSale?: boolean;
}

export class SuggestQuery {
  @ApiPropertyOptional({ enum: LOCALES, description: 'Content language (also accepted via X-Locale / Accept-Language headers)' })
  @IsOptional()
  @IsIn(LOCALES as readonly string[])
  locale?: string;

  @ApiProperty({ minLength: 2 })
  @Transform(trim)
  @IsString()
  @Matches(/^.{2,60}$/, { message: 'q must be 2–60 characters' })
  q!: string;
}

// ─── admin write models ────────────────────────────────────────────────────

export class VariantInput {
  @ApiPropertyOptional({ description: 'Existing variant id (omit to create a new variant)' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ example: 'CHX-PWX1-44-BLK' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9._-]{2,39}$/, { message: 'sku must be 3–40 characters: letters, numbers, dot, dash, underscore' })
  sku!: string;

  @LocalizedField({ maxLength: 120 })
  name?: Record<string, string>;

  @ApiPropertyOptional({ example: { color: 'Black', colorHex: '#111827', storage: '256GB' }, description: 'Option values (all strings)' })
  @IsOptional()
  @IsObject()
  attributes?: Record<string, string>;

  @ApiProperty({ example: 149.99 })
  @price()
  @Min(0)
  @Max(1_000_000)
  price!: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @price()
  @Min(0)
  @Max(1_000_000)
  compareAtPrice?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Internal cost; never exposed publicly' })
  @IsOptional()
  @price()
  @Min(0)
  @Max(1_000_000)
  costPrice?: number | null;

  @ApiPropertyOptional({ description: 'On-hand units. Only applied if the caller also has inventory:adjust' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock?: number;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  lowStockThreshold?: number;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  weightGrams?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  barcode?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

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
}

export class ImageInput {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  id?: string;

  @AssetUrl()
  url!: string;

  @LocalizedField({ maxLength: 200 })
  alt?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({ description: 'SKU of the variant this image belongs to (e.g. a colourway)' })
  @IsOptional()
  @IsString()
  variantSku?: string;
}

export class SpecInput {
  @LocalizedField({ required: true, maxLength: 80 })
  label!: Record<string, string>;

  @LocalizedField({ required: true, maxLength: 200 })
  value!: Record<string, string>;
}

export class CreateProductDto {
  @LocalizedField({ required: true, maxLength: 160 })
  name!: Record<string, string>;

  @LocalizedField({ maxLength: 300 })
  shortDescription?: Record<string, string>;

  @LocalizedField({ maxLength: 8000 })
  description?: Record<string, string>;

  @ApiPropertyOptional({ description: 'Generated from the English name when omitted' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_RULE, { message: 'slug may only contain lowercase letters, numbers and hyphens' })
  slug?: string;

  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  brandId?: string | null;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES, default: 'DRAFT' })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES as readonly string[])
  status?: (typeof PRODUCT_STATUSES)[number];

  @ApiPropertyOptional() @IsOptional() @IsBoolean() isFeatured?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isSpotlight?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isNewArrival?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isHot?: boolean;

  @ApiPropertyOptional({ type: [SpecInput] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => SpecInput)
  specs?: SpecInput[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @ApiPropertyOptional({ type: SeoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SeoDto)
  seo?: SeoDto;

  @ApiProperty({ type: [VariantInput], description: 'At least one variant. Simple products have a single default variant.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => VariantInput)
  variants!: VariantInput[];

  @ApiPropertyOptional({ type: [ImageInput] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ImageInput)
  images?: ImageInput[];
}

/**
 * On update every field is optional. When `variants` / `images` are sent they replace the whole set:
 * entries with an `id` are updated, entries without one are created, entries left out are removed
 * (variants are soft-deleted so order history stays intact).
 */
export class UpdateProductDto extends PartialType(CreateProductDto) {}

/** Text-only edit for translators (Content Editor role): no prices, stock, visibility or structure. */
export class ProductTranslationsDto {
  @LocalizedField({ maxLength: 160 })
  name?: Record<string, string>;

  @LocalizedField({ maxLength: 300 })
  shortDescription?: Record<string, string>;

  @LocalizedField({ maxLength: 8000 })
  description?: Record<string, string>;

  @ApiPropertyOptional({ type: [SpecInput], description: 'Replaces the specs table (same order = same rows)' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => SpecInput)
  specs?: SpecInput[];

  @ApiPropertyOptional({ type: SeoDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SeoDto)
  seo?: SeoDto;
}

export class AdminProductListQuery extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  search?: string;

  @ApiPropertyOptional({ enum: PRODUCT_STATUSES })
  @IsOptional()
  @IsIn(PRODUCT_STATUSES as readonly string[])
  status?: (typeof PRODUCT_STATUSES)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  brandId?: string;
}

export class AdjustStockDto {
  @ApiProperty({ example: 25, description: 'Units to add (positive) or remove (negative). Cannot be 0.' })
  @IsInt()
  @Min(-1_000_000)
  @Max(1_000_000)
  delta!: number;

  @ApiProperty({ enum: ['RECEIVED', 'ADJUSTMENT', 'RETURNED'] })
  @IsIn(['RECEIVED', 'ADJUSTMENT', 'RETURNED'])
  type!: 'RECEIVED' | 'ADJUSTMENT' | 'RETURNED';

  @ApiPropertyOptional({ description: 'Reason — required for ADJUSTMENT (stock take, damage, loss …)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class InventoryListQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches SKU or product name' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  search?: string;

  @ApiPropertyOptional({ description: 'Only variants at or below their low-stock threshold' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  lowStock?: boolean;
}
