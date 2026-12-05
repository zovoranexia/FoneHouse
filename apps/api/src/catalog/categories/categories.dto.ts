import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { LOCALES } from '@fonehaus/shared';
import { AssetUrl } from '../../common/dto/asset-url.decorator';
import { LocalizedField } from '../../common/dto/localized.decorator';

export const SLUG_RULE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const bool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class SeoDto {
  @LocalizedField({ maxLength: 70 })
  title?: Record<string, string>;

  @LocalizedField({ maxLength: 200 })
  description?: Record<string, string>;
}

export class CreateCategoryDto {
  @LocalizedField({ required: true, maxLength: 80 })
  name!: Record<string, string>;

  @LocalizedField({ maxLength: 300 })
  description?: Record<string, string>;

  @ApiPropertyOptional({ description: 'URL slug; generated from the English name when omitted' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_RULE, { message: 'slug may only contain lowercase letters, numbers and hyphens' })
  slug?: string;

  @ApiPropertyOptional({ nullable: true, description: 'Parent category id (null = top level)' })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @AssetUrl()
  imageUrl?: string;

  @ApiPropertyOptional({ description: 'Lucide icon key used by the mega-menu' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  iconKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Show in the homepage "Shop by Category" grid' })
  @IsOptional()
  @IsBoolean()
  showOnHome?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  homeOrder?: number;
}

export class UpdateCategoryDto {
  @LocalizedField({ maxLength: 80 })
  name?: Record<string, string>;

  @LocalizedField({ maxLength: 300 })
  description?: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(SLUG_RULE, { message: 'slug may only contain lowercase letters, numbers and hyphens' })
  slug?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @AssetUrl()
  imageUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  iconKey?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  sortOrder?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  showOnHome?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(99)
  homeOrder?: number;
}

/** Translators / content editors: text only. */
export class CategoryTranslationsDto {
  @LocalizedField({ maxLength: 80 })
  name?: Record<string, string>;

  @LocalizedField({ maxLength: 300 })
  description?: Record<string, string>;
}

export class PublicCategoriesQuery {
  @ApiPropertyOptional({ enum: LOCALES, description: 'Content language (also accepted via X-Locale / Accept-Language headers)' })
  @IsOptional()
  @IsIn(LOCALES as readonly string[])
  locale?: string;

  @ApiPropertyOptional({ description: 'true = only categories shown on the homepage, flat and ordered' })
  @IsOptional()
  @Transform(bool)
  @IsBoolean()
  home?: boolean;
}
