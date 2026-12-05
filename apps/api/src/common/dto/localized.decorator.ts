import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, ValidationOptions, registerDecorator } from 'class-validator';
import { LOCALES } from '@fonehaus/shared';

export interface LocalizedOptions {
  /** `en` must be present and non-blank (use for names/titles; false for optional fields). */
  required?: boolean;
  /** Per-language character cap (default 500). */
  maxLength?: number;
}

/** Trim every language, drop blank non-English entries (a blank translation means "missing"). */
function normalise(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v !== 'string') {
      out[key] = v;
      continue;
    }
    const trimmed = v.trim();
    if (trimmed !== '' || key === 'en') out[key] = trimmed;
  }
  return out;
}

/**
 * Validates a LocalizedText JSON object: { en: string, tet?: string, pt?: string, id?: string }.
 * Unknown language keys are rejected, so typos cannot silently create dead translations.
 */
function IsLocalizedText(options: LocalizedOptions, validationOptions?: ValidationOptions) {
  const maxLength = options.maxLength ?? 500;
  return ((object: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isLocalizedText',
      target: object.constructor,
      propertyName: String(propertyName),
      options: validationOptions,
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
          const record = value as Record<string, unknown>;
          for (const [key, v] of Object.entries(record)) {
            if (!(LOCALES as readonly string[]).includes(key)) return false;
            if (typeof v !== 'string' || v.length > maxLength) return false;
          }
          if (options.required && (typeof record.en !== 'string' || record.en.trim() === '')) return false;
          return true;
        },
        defaultMessage(args) {
          const langs = LOCALES.join(', ');
          return `${args?.property} must be an object keyed by language (${langs}), each value a string up to ${maxLength} characters${options.required ? ', with a non-empty "en"' : ''}`;
        },
      },
    });
  }) as PropertyDecorator;
}

/** Swagger + validation + normalisation for a translatable field. */
export function LocalizedField(options: LocalizedOptions = {}) {
  const schema = {
    type: 'object' as const,
    additionalProperties: { type: 'string' as const },
    example: { en: 'English text', tet: 'Testu Tetun', pt: 'Texto português', id: 'Teks Indonesia' },
    description: 'Text per language (en, tet, pt, id). "en" is the fallback.',
  };
  return applyDecorators(
    options.required ? ApiProperty(schema) : ApiPropertyOptional(schema),
    Transform(({ value }) => normalise(value)),
    ...(options.required ? [] : [IsOptional()]),
    IsLocalizedText(options),
  );
}
