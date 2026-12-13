import { Inject, Injectable, Optional } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';
import {
  findUniversityByErasmusCode,
  LaExtractResponseSchema,
  MAX_LEARNING_AGREEMENT_BYTES,
  normalizeUniversityText,
  searchUniversities,
  UNIVERSITY_CATALOG,
  type LaCandidateInstitution,
  type LaExtractResponse,
} from '@erasmus/shared';
import {
  foldUniversityAscii,
  WorldUniversitiesService,
} from '../universities/world-universities.service.js';

export const PDF_TEXT_EXTRACTOR_PORT = Symbol('PDF_TEXT_EXTRACTOR_PORT');

export interface PdfTextExtractorPort {
  extractText(pdfBuffer: Buffer): Promise<string>;
}

@Injectable()
export class PdfParseTextExtractor implements PdfTextExtractorPort {
  async extractText(pdfBuffer: Buffer): Promise<string> {
    const parser = new PDFParse({ data: new Uint8Array(pdfBuffer) });
    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy();
    }
  }
}

const PDF_MAGIC_HEADER = Buffer.from('%PDF-', 'ascii');

/**
 * Matches Erasmus+ institutional codes such as `PL POZNAN02`, `TR ISTANBU03`,
 * `D MUNCHEN02`, `I BOLOGNA01`, `IRL DUBLIN01`, `SF HELSINK01`, `F PARIS468`.
 */
const ERASMUS_CODE_REGEX = /\b([A-Z]{1,3}\s?[A-Z]{3,8}\d{2,3})\b/g;

const SECTION_ANCHOR_PATTERNS: readonly RegExp[] = [
  /(?:receiving\s+institution|host\s+institution|host\s+university)\s*(?:\([^)]{0,40}\))?\s*[:\-–]\s*([^\r\n;|]{3,160})/gi,
  /(?:receiving\s+institution|host\s+institution|host\s+university)[^\r\n]{0,40}\r?\n\s*(?:name(?:\s+and\s+erasmus\s+code)?\s*[:\-–]\s*)?([^\r\n;|]{3,160})/gi,
  /(?:institution\s+name|name\s+of\s+(?:the\s+)?(?:receiving|host)\s+institution)\s*[:\-–]\s*([^\r\n;|]{3,160})/gi,
];

function normalizePdfText(raw: string): string {
  return raw
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanCandidateLine(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^[\s:–-]+|[\s.,;–-]+$/g, '')
    .trim();
}

function matchCatalogUniversity(snippet: string) {
  const normalized = normalizeUniversityText(snippet);
  if (normalized.length < 3) {
    return null;
  }

  for (const uni of UNIVERSITY_CATALOG) {
    const normName = normalizeUniversityText(uni.name);
    if (normalized.includes(normName)) {
      return uni;
    }
    for (const alias of uni.aliases) {
      const normAlias = normalizeUniversityText(alias);
      if (
        normAlias.length >= 4
          ? normalized.includes(normAlias)
          : new RegExp(`\\b${normAlias}\\b`).test(normalized)
      ) {
        return uni;
      }
    }
  }

  // Fuzzy fallback against dataset if snippet has >= 2 meaningful words
  const tokens = normalized.split(' ').filter((t) => t.length >= 3);
  if (tokens.length >= 2) {
    const fuzzy = searchUniversities(tokens.slice(0, 4).join(' '), 1);
    return fuzzy[0] ?? null;
  }

  return null;
}

/**
 * Pure extraction of Receiving / Host Institution candidates from normalized
 * Learning Agreement / OLA PDF text:
 * 1. Scans for Erasmus+ ECHE codes (`[A-Z]{2}\s?[A-Z0-9]{4,10}`) matched directly
 *    against the university dataset.
 * 2. Scans for section anchors (`Receiving Institution`, `Host Institution`,
 *    `Institution name`) and fuzzy-matches against the dataset.
 * 3. Falls back to full-document catalog scan.
 */
export function extractHostInstitutionsFromText(
  rawText: string,
  worldUniversities?: WorldUniversitiesService,
): readonly LaCandidateInstitution[] {
  const text = normalizePdfText(rawText);
  const results: LaCandidateInstitution[] = [];
  const seenKeys = new Set<string>();

  const pushCandidate = (candidate: LaCandidateInstitution) => {
    const dedupeKey = (
      candidate.universityId ?? candidate.name.toLowerCase()
    ).trim();
    if (seenKeys.has(dedupeKey) || results.length >= 5) {
      return;
    }
    seenKeys.add(dedupeKey);
    results.push(candidate);
  };

  // Pass 1: Direct Erasmus+ ECHE code detection (e.g. "PL POZNAN02", "TR ISTANBU03")
  ERASMUS_CODE_REGEX.lastIndex = 0;
  let codeMatch = ERASMUS_CODE_REGEX.exec(text);
  while (codeMatch !== null) {
    const rawCode = codeMatch[1];
    if (rawCode !== undefined) {
      const matched =
        worldUniversities?.findByErasmusCode(rawCode) ??
        findUniversityByErasmusCode(rawCode);
      if (matched !== null) {
        pushCandidate({
          universityId: matched.id,
          name: matched.name,
          city: matched.city,
          confidence: 'high',
        });
      }
    }
    codeMatch = ERASMUS_CODE_REGEX.exec(text);
  }

  // Pass 2: Section anchors ("Receiving Institution", "Host Institution", "Institution name")
  for (const pattern of SECTION_ANCHOR_PATTERNS) {
    pattern.lastIndex = 0;
    let match = pattern.exec(text);
    while (match !== null) {
      const captured = match[1];
      if (captured !== undefined) {
        const cleaned = cleanCandidateLine(captured);
        if (cleaned.length >= 3) {
          const catalogHit =
            worldUniversities?.matchBestFromSnippet(cleaned) ??
            matchCatalogUniversity(cleaned);
          if (catalogHit !== null) {
            pushCandidate({
              universityId: catalogHit.id,
              name: catalogHit.name,
              city: catalogHit.city,
              confidence: 'high',
            });
          } else if (
            !/^(name|erasmus code|country|faculty|department|\d+\s+of\s+\d+)$/i.test(
              cleaned,
            )
          ) {
            pushCandidate({
              universityId: null,
              name: cleaned.slice(0, 160),
              city: null,
              confidence: 'medium',
            });
          }
        }
      }
      match = pattern.exec(text);
    }
  }

  // Pass 3: Full-document catalog scan as fallback (curated + Hipo world dataset with ASCII folding)
  const foldedFull = foldUniversityAscii(text);
  if (worldUniversities) {
    for (const uni of worldUniversities.getAll()) {
      if (results.length >= 5) {
        break;
      }
      if (
        (uni.foldedName.length >= 6 && foldedFull.includes(uni.foldedName)) ||
        uni.foldedAliases.some(
          (alias) => alias.length >= 5 && foldedFull.includes(alias),
        )
      ) {
        pushCandidate({
          universityId: uni.id,
          name: uni.name,
          city: uni.city,
          confidence: results.length === 0 ? 'medium' : 'low',
        });
      }
    }
  } else {
    const normalizedFull = normalizeUniversityText(text);
    for (const uni of UNIVERSITY_CATALOG) {
      const normName = normalizeUniversityText(uni.name);
      if (
        normalizedFull.includes(normName) ||
        uni.aliases.some((alias) => {
          const normAlias = normalizeUniversityText(alias);
          return normAlias.length >= 5 && normalizedFull.includes(normAlias);
        })
      ) {
        pushCandidate({
          universityId: uni.id,
          name: uni.name,
          city: uni.city,
          confidence: results.length === 0 ? 'medium' : 'low',
        });
      }
    }
  }

  return results;
}

/**
 * Privacy-critical Learning Agreement PDF parser:
 * - Processes the uploaded PDF strictly in-memory.
 * - NEVER writes to disk or object storage.
 * - Immediately zeroes and discards the PDF buffer in `finally`, even on failure.
 */
@Injectable()
export class LaPdfParserService {
  constructor(
    @Inject(PDF_TEXT_EXTRACTOR_PORT)
    private readonly extractor: PdfTextExtractorPort,
    @Optional()
    @Inject(WorldUniversitiesService)
    private readonly worldUniversities?: WorldUniversitiesService,
  ) {}

  async parseAndDestroy(
    pdfBuffer: Buffer,
    mimeType: string,
  ): Promise<LaExtractResponse> {
    try {
      if (mimeType !== 'application/pdf') {
        return LaExtractResponseSchema.parse({
          parsedSuccessfully: false,
          pdfDestroyed: true,
          candidates: [],
          fallbackReason:
            'Only PDF files are supported. Select your host university manually.',
        });
      }

      if (
        pdfBuffer.byteLength === 0 ||
        pdfBuffer.byteLength > MAX_LEARNING_AGREEMENT_BYTES
      ) {
        return LaExtractResponseSchema.parse({
          parsedSuccessfully: false,
          pdfDestroyed: true,
          candidates: [],
          fallbackReason:
            'PDF file is empty or exceeds the 10 MB limit. Select your host university manually.',
        });
      }

      const header = pdfBuffer.subarray(0, PDF_MAGIC_HEADER.byteLength);
      if (!header.equals(PDF_MAGIC_HEADER)) {
        return LaExtractResponseSchema.parse({
          parsedSuccessfully: false,
          pdfDestroyed: true,
          candidates: [],
          fallbackReason:
            'File does not appear to be a valid PDF. Select your host university manually.',
        });
      }

      const extractedText = await this.extractor.extractText(pdfBuffer);
      const trimmed = normalizePdfText(extractedText);
      if (trimmed.length === 0) {
        return LaExtractResponseSchema.parse({
          parsedSuccessfully: false,
          pdfDestroyed: true,
          candidates: [],
          fallbackReason:
            'No selectable text found in this PDF (for example, a scanned image). Select your host university manually.',
        });
      }

      const candidates = extractHostInstitutionsFromText(
        trimmed,
        this.worldUniversities,
      );
      if (candidates.length === 0) {
        return LaExtractResponseSchema.parse({
          parsedSuccessfully: false,
          pdfDestroyed: true,
          candidates: [],
          fallbackReason:
            'Could not automatically detect a Receiving Institution. Select your host university manually.',
        });
      }

      return LaExtractResponseSchema.parse({
        parsedSuccessfully: true,
        pdfDestroyed: true,
        candidates: [...candidates],
        fallbackReason: null,
      });
    } catch {
      return LaExtractResponseSchema.parse({
        parsedSuccessfully: false,
        pdfDestroyed: true,
        candidates: [],
        fallbackReason:
          'Unable to read this PDF file. Select your host university manually.',
      });
    } finally {
      // CRITICAL PRIVACY RULE: Immediately wipe and discard the PDF buffer from memory.
      pdfBuffer.fill(0);
    }
  }
}
