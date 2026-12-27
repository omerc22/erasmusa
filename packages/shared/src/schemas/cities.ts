import { z } from 'zod';

const CHAR_TRANSLITERATION_MAP: Record<string, string> = {
  ı: 'i',
  İ: 'i',
  I: 'i',
  ğ: 'g',
  Ğ: 'g',
  ü: 'u',
  Ü: 'u',
  ş: 's',
  Ş: 's',
  ö: 'o',
  Ö: 'o',
  ç: 'c',
  Ç: 'c',
  ł: 'l',
  Ł: 'l',
  ń: 'n',
  Ń: 'n',
  ś: 's',
  Ś: 's',
  ź: 'z',
  Ź: 'z',
  ż: 'z',
  Ż: 'z',
  ą: 'a',
  Ą: 'a',
  ę: 'e',
  Ę: 'e',
  ć: 'c',
  Ć: 'c',
  ó: 'o',
  Ó: 'o',
  ß: 'ss',
  æ: 'ae',
  Æ: 'ae',
  ø: 'o',
  Ø: 'o',
  đ: 'd',
  Đ: 'd',
};

const SAFE_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Normalizes a city name into a strict filesystem-safe lowercase slug
 * (e.g., "İstanbul" -> "istanbul", "Poznań" -> "poznan").
 * Returns `null` if the input cannot produce a safe alphanumeric slug,
 * preventing path traversal or malformed filenames.
 */
export function normalizeCitySlug(rawCity: string): string | null {
  const trimmed = rawCity.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 120 ||
    trimmed.includes('..') ||
    /[\\/]/.test(trimmed)
  ) {
    return null;
  }

  let transliterated = '';
  for (const ch of trimmed) {
    transliterated += CHAR_TRANSLITERATION_MAP[ch] ?? ch;
  }

  const normalized = transliterated
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');

  if (normalized.length === 0 || !SAFE_SLUG_RE.test(normalized)) {
    return null;
  }

  return normalized;
}

export const CityPhotoQuerySchema = z.object({
  city: z.string().trim().min(1, 'City name is required.').max(120),
});
export type CityPhotoQuery = z.infer<typeof CityPhotoQuerySchema>;

export const CityPhotoMetaFileSchema = z.strictObject({
  city: z.string().trim().min(1).max(120),
  photographer: z.string().trim().min(1).max(160),
  source: z.enum(['pexels', 'wikimedia', 'placeholder']),
});
export type CityPhotoMetaFile = z.infer<typeof CityPhotoMetaFileSchema>;

export const CityPhotoResponseSchema = z.strictObject({
  city: z.string().min(1).max(120),
  slug: z.string().min(1).max(80),
  imageUrl: z.string().min(1).max(512).nullable(),
  photographer: z.string().min(1).max(160).nullable(),
  source: z.enum(['pexels', 'wikimedia', 'placeholder']),
  cached: z.boolean(),
  isPlaceholder: z.boolean(),
});
export type CityPhotoResponse = z.infer<typeof CityPhotoResponseSchema>;
