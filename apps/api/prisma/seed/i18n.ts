import type { Prisma } from '@prisma/client';
import type { LocalizedText } from '@fonehaus/shared';

/** Build a LocalizedText in the fixed order en, tet, pt, id. */
export const L = (en: string, tet: string, pt: string, id: string): LocalizedText => ({ en, tet, pt, id });

/** Same text in every language (brand names, model numbers, units). */
export const same = (text: string): LocalizedText => L(text, text, text, text);

/** Narrow typed seed data to Prisma's JSON input type. */
export const json = (value: unknown): Prisma.InputJsonValue => value as Prisma.InputJsonValue;
