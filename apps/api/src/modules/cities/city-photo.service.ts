import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import { z } from 'zod';
import type { ApiEnvironment } from '@erasmus/config';
import {
  CityPhotoMetaFileSchema,
  CityPhotoResponseSchema,
  normalizeCitySlug,
  type CityPhotoResponse,
} from '@erasmus/shared';
import { AppHttpException } from '../../common/app-error.js';
import { API_CONFIG_TOKEN } from '../../db/rds-pool.js';

export const CITY_PHOTO_FETCH_TOKEN = Symbol('CITY_PHOTO_FETCH_TOKEN');
export const CITY_PHOTO_STORAGE_DIR_TOKEN = Symbol(
  'CITY_PHOTO_STORAGE_DIR_TOKEN',
);

export type CityPhotoFetchLike = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

const PexelsSearchResponseSchema = z.object({
  photos: z.array(
    z.object({
      photographer: z.string().trim().min(1).max(160).optional(),
      src: z.object({
        landscape: z.url().optional(),
        large2x: z.url().optional(),
        large: z.url().optional(),
        original: z.url().optional(),
      }),
    }),
  ),
});

const MAX_DOWNLOADED_PHOTO_BYTES = 8 * 1024 * 1024; // 8 MB safety bound

/**
 * Resolves the canonical persistent disk cache directory at `apps/api/storage/city-photos`.
 */
export function resolveDefaultCityPhotosDir(): string {
  // Compiled path: apps/api/dist/modules/cities -> go up 3 levels to apps/api
  return resolve(__dirname, '../../../storage/city-photos');
}

@Injectable()
export class CityPhotoService {
  private readonly storageDir: string;
  private readonly fetchFn: CityPhotoFetchLike;
  private readonly inFlightFetches = new Map<string, Promise<CityPhotoResponse>>();

  constructor(
    @Inject(API_CONFIG_TOKEN)
    private readonly config: ApiEnvironment,
    @Optional()
    @Inject(CITY_PHOTO_FETCH_TOKEN)
    fetchFn?: CityPhotoFetchLike,
    @Optional()
    @Inject(CITY_PHOTO_STORAGE_DIR_TOKEN)
    storageDir?: string,
  ) {
    this.fetchFn = fetchFn ?? ((url, init) => fetch(url, init));
    this.storageDir = storageDir ?? resolveDefaultCityPhotosDir();
  }

  getStorageDir(): string {
    return this.storageDir;
  }

  async getCityPhoto(rawCity: string): Promise<CityPhotoResponse> {
    const trimmedCity = rawCity.trim();
    const slug = normalizeCitySlug(trimmedCity);
    if (slug === null) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid city name.',
      );
    }

    const cachedHit = await this.readFromDiskCache(slug);
    if (cachedHit !== null) {
      return cachedHit;
    }

    const existingPromise = this.inFlightFetches.get(slug);
    if (existingPromise !== undefined) {
      return existingPromise;
    }

    const pending = this.fetchAndPersistOnce(trimmedCity, slug).finally(() => {
      this.inFlightFetches.delete(slug);
    });
    this.inFlightFetches.set(slug, pending);
    return pending;
  }

  private getPaths(slug: string): {
    readonly imagePath: string;
    readonly metaPath: string;
  } {
    const resolvedStorage = resolve(this.storageDir);
    const imagePath = resolve(resolvedStorage, `${slug}.jpg`);
    const metaPath = resolve(resolvedStorage, `${slug}.meta.json`);

    // Defense in depth against path traversal
    if (
      !imagePath.startsWith(resolvedStorage) ||
      !metaPath.startsWith(resolvedStorage)
    ) {
      throw new AppHttpException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Invalid city slug.',
      );
    }

    return { imagePath, metaPath };
  }

  private async readFromDiskCache(
    slug: string,
  ): Promise<CityPhotoResponse | null> {
    const { imagePath, metaPath } = this.getPaths(slug);
    if (!existsSync(imagePath) || !existsSync(metaPath)) {
      return null;
    }

    try {
      const rawMeta = await readFile(metaPath, 'utf8');
      const parsedJson: unknown = JSON.parse(rawMeta);
      const meta = CityPhotoMetaFileSchema.safeParse(parsedJson);
      if (!meta.success) {
        return null;
      }

      return CityPhotoResponseSchema.parse({
        city: meta.data.city,
        slug,
        imageUrl: `/static/city-photos/${slug}.jpg`,
        photographer: meta.data.photographer,
        source: meta.data.source,
        cached: true,
        isPlaceholder: false,
      });
    } catch {
      return null;
    }
  }

  private buildPlaceholderResponse(
    city: string,
    slug: string,
  ): CityPhotoResponse {
    return CityPhotoResponseSchema.parse({
      city,
      slug,
      imageUrl: null,
      photographer: null,
      source: 'placeholder',
      cached: false,
      isPlaceholder: true,
    });
  }

  private async fetchAndPersistOnce(
    city: string,
    slug: string,
  ): Promise<CityPhotoResponse> {
    const apiKey = this.config.PEXELS_API_KEY;
    if (!apiKey) {
      return this.buildPlaceholderResponse(city, slug);
    }

    try {
      const searchUrl = `https://api.pexels.com/v1/search?query=${encodeURIComponent(
        `${city} architecture cityscape`,
      )}&orientation=landscape&per_page=1`;

      const searchResponse = await this.fetchFn(searchUrl, {
        method: 'GET',
        headers: {
          Authorization: apiKey,
          Accept: 'application/json',
        },
      });

      if (!searchResponse.ok) {
        return this.buildPlaceholderResponse(city, slug);
      }

      const rawJson: unknown = await searchResponse.json();
      const parsed = PexelsSearchResponseSchema.safeParse(rawJson);
      if (!parsed.success || parsed.data.photos.length === 0) {
        return this.buildPlaceholderResponse(city, slug);
      }

      const topPhoto = parsed.data.photos[0];
      if (!topPhoto) {
        return this.buildPlaceholderResponse(city, slug);
      }

      const downloadUrl =
        topPhoto.src.landscape ??
        topPhoto.src.large2x ??
        topPhoto.src.large ??
        topPhoto.src.original;
      if (!downloadUrl) {
        return this.buildPlaceholderResponse(city, slug);
      }

      const imageResponse = await this.fetchFn(downloadUrl, { method: 'GET' });
      if (!imageResponse.ok) {
        return this.buildPlaceholderResponse(city, slug);
      }

      const imageArrayBuffer = await imageResponse.arrayBuffer();
      if (
        imageArrayBuffer.byteLength === 0 ||
        imageArrayBuffer.byteLength > MAX_DOWNLOADED_PHOTO_BYTES
      ) {
        return this.buildPlaceholderResponse(city, slug);
      }

      const imageBuffer = Buffer.from(imageArrayBuffer);
      const photographer = topPhoto.photographer ?? 'Pexels contributor';
      const metaPayload = CityPhotoMetaFileSchema.parse({
        city,
        photographer,
        source: 'pexels',
      });

      const { imagePath, metaPath } = this.getPaths(slug);
      await mkdir(this.storageDir, { recursive: true });
      await writeFile(imagePath, imageBuffer);
      await writeFile(metaPath, JSON.stringify(metaPayload, null, 2), 'utf8');

      return CityPhotoResponseSchema.parse({
        city,
        slug,
        imageUrl: `/static/city-photos/${slug}.jpg`,
        photographer: metaPayload.photographer,
        source: 'pexels',
        cached: false,
        isPlaceholder: false,
      });
    } catch {
      return this.buildPlaceholderResponse(city, slug);
    }
  }
}
