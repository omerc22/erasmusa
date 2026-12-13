import { createHash } from 'node:crypto';
import {
  findUniversityByDomain,
  UNIVERSITY_CATALOG,
  type UniversityCatalogEntry,
} from '@erasmus/shared';

export interface ResolvedInstitutionMetadata {
  readonly candidateUniversityId: string;
  readonly displayName: string;
  readonly countryCode: string | null;
  readonly city: string | null;
}

/**
 * Deterministically derives an RFC 4122-compliant UUID (version 5 layout)
 * from a SAML `entityId` so any eduGAIN institution worldwide maps consistently
 * to the exact same UUID even before persistence in `core.university_entities`.
 */
export function deriveDeterministicUniversityId(entityId: string): string {
  const normalized = entityId.trim();
  const digest = createHash('sha256')
    .update(`erasmus-buddy:studid:entity:${normalized}`, 'utf8')
    .digest();

  const bytes = Uint8Array.from(digest.subarray(0, 16));
  // Set version 5 (0101xxxx)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  // Set RFC 4122 variant (10xxxxxx)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;

  const hex = Buffer.from(bytes).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

function extractEntityHostname(entityId: string): string | null {
  try {
    const parsed = new URL(entityId);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function matchCatalogEntry(
  entityId: string,
  upstreamDisplayName: string | null,
): UniversityCatalogEntry | null {
  if (upstreamDisplayName !== null) {
    const lowered = upstreamDisplayName.trim().toLowerCase();
    const byName = UNIVERSITY_CATALOG.find(
      (entry) =>
        entry.name.toLowerCase() === lowered ||
        entry.aliases.some((alias) => alias.toLowerCase() === lowered),
    );
    if (byName !== undefined) {
      return byName;
    }
  }

  const hostname = extractEntityHostname(entityId);
  if (hostname !== null) {
    const byDomain = findUniversityByDomain(hostname);
    if (byDomain !== null) {
      return byDomain;
    }
  }

  return null;
}

function fallbackDisplayNameFromEntityId(entityId: string): string {
  const hostname = extractEntityHostname(entityId);
  if (hostname !== null && hostname.length > 0) {
    return hostname;
  }
  return entityId.trim().slice(0, 200);
}

export function resolveInstitutionMetadata(
  entityId: string,
  upstreamDisplayName: string | null,
  upstreamCountry: string | null,
): ResolvedInstitutionMetadata {
  const catalogMatch = matchCatalogEntry(entityId, upstreamDisplayName);
  if (catalogMatch !== null) {
    return {
      candidateUniversityId: catalogMatch.id,
      displayName: upstreamDisplayName ?? catalogMatch.name,
      countryCode: upstreamCountry ?? null,
      city: catalogMatch.city,
    };
  }

  return {
    candidateUniversityId: deriveDeterministicUniversityId(entityId),
    displayName:
      upstreamDisplayName ?? fallbackDisplayNameFromEntityId(entityId),
    countryCode: upstreamCountry,
    city: null,
  };
}
