import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** Our own uploads, bundled seed assets, or an https:// URL — never javascript:, data: or http: URLs. */
export const ASSET_URL_RULE = /^(\/uploads\/|\/seed\/|https:\/\/)[^\s"'<>]+$/;

/** Image/asset URL field (optional unless `required`). */
export function AssetUrl(required = false) {
  const schema = { example: '/uploads/product/2026/11/abc.webp' };
  return applyDecorators(
    required ? ApiProperty(schema) : ApiPropertyOptional(schema),
    ...(required ? [] : [IsOptional()]),
    IsString(),
    MaxLength(500),
    Matches(ASSET_URL_RULE, { message: 'must be an uploaded file path (/uploads/…) or an https:// URL' }),
  );
}
