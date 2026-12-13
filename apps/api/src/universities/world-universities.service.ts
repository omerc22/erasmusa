import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Injectable, Optional, Inject } from '@nestjs/common';
import { z } from 'zod';
import {
  UNIVERSITY_CATALOG,
  type UniversityCatalogEntry,
} from '@erasmus/shared';

export const WORLD_UNIVERSITIES_DATA_PATH_TOKEN = Symbol(
  'WORLD_UNIVERSITIES_DATA_PATH_TOKEN',
);

const HipoUniversityEntrySchema = z.object({
  name: z.string().trim().min(1),
  country: z.string().trim().min(1),
  alpha_two_code: z.string().trim().min(2).max(2),
  domains: z.array(z.string().trim()).default([]),
  web_pages: z.array(z.string().trim()).default([]),
  'state-province': z.string().trim().nullable().optional(),
});

const HipoDatasetSchema = z.array(HipoUniversityEntrySchema);

const ASCII_CHAR_MAP: Record<string, string> = {
  ı: 'i',
  İ: 'i',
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

/**
 * Folds Unicode/Turkish/European diacritics to plain lowercase ASCII
 * (e.g., "İstanbul" -> "istanbul", "Poznań" -> "poznan").
 */
export function foldUniversityAscii(raw: string): string {
  let mapped = '';
  for (const ch of raw) {
    mapped += ASCII_CHAR_MAP[ch] ?? ch;
  }

  return mapped
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function deriveDeterministicUuid(seed: string): string {
  const hash = createHash('sha256').update(seed).digest();
  const bytes = Uint8Array.from(hash.subarray(0, 16));
  // Format as RFC 4122 v4-compatible deterministic UUID
  const b6 = bytes[6] ?? 0;
  const b8 = bytes[8] ?? 0;
  bytes[6] = (b6 & 0x0f) | 0x40;
  bytes[8] = (b8 & 0x3f) | 0x80;

  const hex = Buffer.from(bytes).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

function deriveSyntheticCode(alphaTwo: string, foldedName: string): string {
  const hashSuffix = createHash('sha256')
    .update(`${alphaTwo}:${foldedName}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `${alphaTwo.toUpperCase()} ${hashSuffix}`.slice(0, 24);
}

function extractDomainFromWebPage(webPages: readonly string[]): string | null {
  for (const rawUrl of webPages) {
    try {
      const host = new URL(rawUrl).hostname.replace(/^www\./i, '').trim();
      if (host.length > 0) {
        return host.slice(0, 160);
      }
    } catch {
      // Ignore malformed URLs in dataset
    }
  }
  return null;
}

export interface IndexedUniversity {
  readonly id: string;
  readonly name: string;
  readonly erasmus_code: string;
  readonly city: string;
  readonly country: string;
  readonly alphaTwoCode: string;
  readonly domain: string;
  readonly aliases: readonly string[];
  readonly foldedName: string;
  readonly foldedCity: string;
  readonly foldedCountry: string;
  readonly foldedAliases: readonly string[];
  readonly compactCode: string;
  readonly haystack: string;
  readonly curated: boolean;
}

export interface SearchWorldUniversitiesOptions {
  readonly query?: string | undefined;
  readonly country?: string | undefined;
  readonly limit?: number | undefined;
}

export function resolveDefaultWorldUniversitiesPath(): string {
  // Compiled path: apps/api/dist/universities -> go up 2 levels to apps/api
  return resolve(__dirname, '../../data/world_universities_and_domains.json');
}

@Injectable()
export class WorldUniversitiesService {
  private readonly entries: readonly IndexedUniversity[];
  private readonly byCompactCode = new Map<string, IndexedUniversity>();

  constructor(
    @Optional()
    @Inject(WORLD_UNIVERSITIES_DATA_PATH_TOKEN)
    dataFilePath?: string,
  ) {
    const resolvedPath = dataFilePath ?? resolveDefaultWorldUniversitiesPath();
    this.entries = this.loadCatalogOnce(resolvedPath);
    for (const entry of this.entries) {
      if (entry.curated) {
        this.byCompactCode.set(entry.compactCode, entry);
      }
    }
  }

  getCount(): number {
    return this.entries.length;
  }

  getAll(): readonly IndexedUniversity[] {
    return this.entries;
  }

  findByErasmusCode(rawCode: string): IndexedUniversity | null {
    const compact = rawCode.replace(/\s+/g, '').toUpperCase();
    return this.byCompactCode.get(compact) ?? null;
  }

  search(options: SearchWorldUniversitiesOptions = {}): readonly IndexedUniversity[] {
    const rawQuery = (options.query ?? '').trim();
    const rawCountry = (options.country ?? '').trim();
    const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);

    const foldedCountryFilter =
      rawCountry.length > 0 ? foldUniversityAscii(rawCountry) : '';
    const alphaCountryFilter =
      rawCountry.length === 2 ? rawCountry.toUpperCase() : '';

    const matchesCountry = (entry: IndexedUniversity): boolean => {
      if (foldedCountryFilter.length === 0) {
        return true;
      }
      if (
        alphaCountryFilter.length === 2 &&
        entry.alphaTwoCode === alphaCountryFilter
      ) {
        return true;
      }
      return (
        entry.foldedCountry === foldedCountryFilter ||
        entry.foldedCountry.includes(foldedCountryFilter)
      );
    };

    if (rawQuery.length === 0) {
      const filtered: IndexedUniversity[] = [];
      for (const entry of this.entries) {
        if (!matchesCountry(entry)) {
          continue;
        }
        filtered.push(entry);
        if (filtered.length >= limit) {
          break;
        }
      }
      return filtered;
    }

    const foldedQuery = foldUniversityAscii(rawQuery);
    const compactQuery = rawQuery.replace(/\s+/g, '').toUpperCase();
    const queryTokens = foldedQuery.split(' ').filter((t) => t.length > 0);

    const scored: Array<{ entry: IndexedUniversity; score: number }> = [];

    for (const uni of this.entries) {
      if (!matchesCountry(uni)) {
        continue;
      }

      let score = 0;

      if (uni.curated && compactQuery.length >= 2) {
        if (uni.compactCode === compactQuery) {
          score += 130;
        } else if (uni.compactCode.startsWith(compactQuery)) {
          score += 95;
        } else if (uni.compactCode.includes(compactQuery)) {
          score += 70;
        }
      }

      if (foldedQuery.length > 0) {
        if (uni.foldedName === foldedQuery) {
          score += 120;
        } else if (uni.foldedName.startsWith(foldedQuery)) {
          score += 100;
        } else if (uni.foldedName.includes(foldedQuery)) {
          score += 75;
        }

        if (uni.foldedCity.startsWith(foldedQuery)) {
          score += 80;
        } else if (uni.foldedCity.includes(foldedQuery)) {
          score += 55;
        }

        if (uni.foldedCountry.includes(foldedQuery)) {
          score += 30;
        }

        if (uni.domain.toLowerCase().includes(foldedQuery)) {
          score += 40;
        }

        for (const alias of uni.foldedAliases) {
          if (alias === foldedQuery) {
            score += 95;
          } else if (alias.startsWith(foldedQuery)) {
            score += 70;
          } else if (alias.includes(foldedQuery)) {
            score += 45;
          }
        }
      }

      if (score === 0 && queryTokens.length > 1) {
        const matchedTokens = queryTokens.filter((token) =>
          uni.haystack.includes(token),
        );
        if (matchedTokens.length === queryTokens.length) {
          score += 60;
        } else if (matchedTokens.length > 0 && queryTokens.length <= 3) {
          score += matchedTokens.length * 15;
        }
      }

      if (score > 0) {
        if (uni.curated) {
          score += 8;
        }
        scored.push({ entry: uni, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.entry.name.localeCompare(b.entry.name);
    });

    return scored.slice(0, limit).map((item) => item.entry);
  }

  /**
   * Matches an extracted PDF snippet against curated Erasmus universities first,
   * then against the full Hipo dataset using ASCII folding.
   */
  matchBestFromSnippet(snippet: string): IndexedUniversity | null {
    const folded = foldUniversityAscii(snippet);
    if (folded.length < 3) {
      return null;
    }

    // 1. Exact/substring match on curated Erasmus catalog + aliases
    for (const uni of this.entries) {
      if (!uni.curated) {
        continue;
      }
      if (folded.includes(uni.foldedName)) {
        return uni;
      }
      for (const alias of uni.foldedAliases) {
        if (
          alias.length >= 4
            ? folded.includes(alias)
            : new RegExp(`\\b${alias}\\b`).test(folded)
        ) {
          return uni;
        }
      }
    }

    // 2. Exact/substring match on full Hipo world dataset
    let bestHipoMatch: IndexedUniversity | null = null;
    let bestLength = 0;
    for (const uni of this.entries) {
      if (uni.curated || uni.foldedName.length < 6) {
        continue;
      }
      if (folded.includes(uni.foldedName) && uni.foldedName.length > bestLength) {
        bestHipoMatch = uni;
        bestLength = uni.foldedName.length;
      }
    }
    if (bestHipoMatch !== null) {
      return bestHipoMatch;
    }

    // 3. Token-based fuzzy fallback
    const tokens = folded.split(' ').filter((t) => t.length >= 3);
    if (tokens.length >= 2) {
      const fuzzy = this.search({
        query: tokens.slice(0, 4).join(' '),
        limit: 1,
      });
      return fuzzy[0] ?? null;
    }

    return null;
  }

  private loadCatalogOnce(dataFilePath: string): readonly IndexedUniversity[] {
    const indexed: IndexedUniversity[] = [];
    const seenFoldedNames = new Set<string>();
    const seenDomains = new Map<string, IndexedUniversity>();

    const indexCurated = (entry: UniversityCatalogEntry): IndexedUniversity => {
      const foldedName = foldUniversityAscii(entry.name);
      const foldedCity = foldUniversityAscii(entry.city);
      const foldedCountry = foldUniversityAscii(entry.country);
      const foldedAliases = entry.aliases
        .map(foldUniversityAscii)
        .filter((a) => a.length > 0);
      const compactCode = entry.erasmus_code.replace(/\s+/g, '').toUpperCase();

      return {
        id: entry.id,
        name: entry.name.slice(0, 160),
        erasmus_code: entry.erasmus_code.slice(0, 24),
        city: entry.city.slice(0, 120),
        country: entry.country.slice(0, 120),
        alphaTwoCode: entry.erasmus_code.split(' ')[0]?.slice(0, 2).toUpperCase() ?? 'EU',
        domain: entry.domain.slice(0, 160),
        aliases: entry.aliases,
        foldedName,
        foldedCity,
        foldedCountry,
        foldedAliases,
        compactCode,
        haystack: `${foldedName} ${foldedCity} ${foldedCountry} ${foldedAliases.join(' ')}`,
        curated: true,
      };
    };

    for (const curated of UNIVERSITY_CATALOG) {
      const item = indexCurated(curated);
      indexed.push(item);
      seenFoldedNames.add(`${item.foldedName}|${item.foldedCountry}`);
      for (const d of curated.domains) {
        seenDomains.set(d.toLowerCase(), item);
      }
    }

    if (!existsSync(dataFilePath)) {
      return indexed;
    }

    try {
      const rawJson: unknown = JSON.parse(readFileSync(dataFilePath, 'utf8'));
      const parsed = HipoDatasetSchema.safeParse(rawJson);
      if (!parsed.success) {
        return indexed;
      }

      for (const hipo of parsed.data) {
        const foldedName = foldUniversityAscii(hipo.name);
        const foldedCountry = foldUniversityAscii(hipo.country);
        if (foldedName.length === 0) {
          continue;
        }

        const dedupeKey = `${foldedName}|${foldedCountry}`;
        const primaryDomain = (
          hipo.domains[0]?.trim() ||
          extractDomainFromWebPage(hipo.web_pages) ||
          `${hipo.alpha_two_code.toLowerCase()}.edu`
        ).slice(0, 160);

        if (
          seenFoldedNames.has(dedupeKey) ||
          seenDomains.has(primaryDomain.toLowerCase())
        ) {
          continue;
        }
        seenFoldedNames.add(dedupeKey);

        const city = (
          hipo['state-province'] && hipo['state-province'].trim().length > 0
            ? hipo['state-province'].trim()
            : hipo.country
        ).slice(0, 120);
        const foldedCity = foldUniversityAscii(city);
        const erasmusCode = deriveSyntheticCode(hipo.alpha_two_code, foldedName);

        indexed.push({
          id: deriveDeterministicUuid(
            `${hipo.alpha_two_code}:${foldedName}:${primaryDomain}`,
          ),
          name: hipo.name.slice(0, 160),
          erasmus_code: erasmusCode,
          city,
          country: hipo.country.slice(0, 120),
          alphaTwoCode: hipo.alpha_two_code.toUpperCase(),
          domain: primaryDomain,
          aliases: [],
          foldedName,
          foldedCity,
          foldedCountry,
          foldedAliases: [],
          compactCode: erasmusCode.replace(/\s+/g, '').toUpperCase(),
          haystack: `${foldedName} ${foldedCity} ${foldedCountry} ${primaryDomain.toLowerCase()}`,
          curated: false,
        });
      }
    } catch {
      // Keep curated catalog intact if dataset file cannot be parsed.
    }

    return indexed;
  }
}
