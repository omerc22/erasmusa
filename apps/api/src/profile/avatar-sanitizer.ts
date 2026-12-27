import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import sharp from 'sharp';
import type { ApiEnvironment } from '@erasmus/config';
import { AppHttpException } from '../common/app-error.js';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

export const AVATAR_STORAGE_PORT = Symbol('AVATAR_STORAGE_PORT');
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export function resolvePublicApiOrigin(
  config?: Pick<ApiEnvironment, 'PORT' | 'STUDID_CALLBACK_URL'>,
): string {
  const explicit = process.env.PUBLIC_API_BASE_URL?.trim();
  if (explicit && explicit.length > 0) {
    return explicit.replace(/\/+$/, '');
  }

  const callbackUrl =
    config?.STUDID_CALLBACK_URL ?? process.env.STUDID_CALLBACK_URL?.trim();
  if (callbackUrl && callbackUrl.length > 0) {
    try {
      return new URL(callbackUrl).origin;
    } catch {
      // Fall back to local host if callback URL is malformed
    }
  }

  const port = config?.PORT ?? Number(process.env.PORT ?? 3000);
  return `http://127.0.0.1:${Number.isFinite(port) && port > 0 ? port : 3000}`;
}

export function resolvePublicAvatarUrl(
  storageKey: string,
  config?: Pick<ApiEnvironment, 'PORT' | 'STUDID_CALLBACK_URL'>,
): string {
  const normalizedKey = storageKey.replace(/^\/+/, '');
  return `${resolvePublicApiOrigin(config)}/static/${normalizedKey}`;
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export interface AvatarStoragePort {
  saveSanitizedAvatar(
    userId: string,
    sanitizedWebpBuffer: Buffer,
  ): Promise<{ readonly storageKey: string; readonly avatarUrl: string }>;
}

@Injectable()
export class LocalAvatarStorageService implements AvatarStoragePort {
  private readonly baseDir = resolve(process.cwd(), 'uploads/avatars');

  constructor(
    @Optional()
    @Inject(API_CONFIG_TOKEN)
    private readonly config?: ApiEnvironment,
  ) {}

  async saveSanitizedAvatar(
    userId: string,
    sanitizedWebpBuffer: Buffer,
  ): Promise<{ readonly storageKey: string; readonly avatarUrl: string }> {
    await mkdir(this.baseDir, { recursive: true });
    const filename = `${userId}.webp`;
    const storageKey = `avatars/${filename}`;
    await writeFile(resolve(this.baseDir, filename), sanitizedWebpBuffer);
    return {
      storageKey,
      avatarUrl: resolvePublicAvatarUrl(storageKey, this.config),
    };
  }
}

/**
 * Strips ALL EXIF, GPS, IPTC, and XMP metadata from uploaded profile photos
 * server-side using `sharp` (re-encodes to clean WebP without `.withMetadata()`).
 * Immediately zeroes the raw input buffer in `finally`.
 */
@Injectable()
export class AvatarSanitizerService {
  constructor(
    @Inject(AVATAR_STORAGE_PORT)
    private readonly storage: AvatarStoragePort,
  ) {}

  async sanitizeAndStore(
    userId: string,
    rawBuffer: Buffer,
    mimeType: string,
  ): Promise<{
    readonly storageKey: string;
    readonly avatarUrl: string;
    readonly exifStripped: true;
  }> {
    try {
      if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType.toLowerCase())) {
        throw new AppHttpException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Unsupported image format. Upload JPEG, PNG, or WebP.',
          { file: ['Unsupported image MIME type.'] },
        );
      }

      if (
        rawBuffer.byteLength === 0 ||
        rawBuffer.byteLength > MAX_AVATAR_BYTES
      ) {
        throw new AppHttpException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Profile photo must be between 1 byte and 5 MB.',
          { file: ['Profile photo exceeds the 5 MB limit.'] },
        );
      }

      let sanitizedBuffer: Buffer;
      try {
        sanitizedBuffer = await sharp(rawBuffer)
          .rotate() // Apply orientation before stripping EXIF
          .resize(512, 512, { fit: 'cover', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        throw new AppHttpException(
          HttpStatus.BAD_REQUEST,
          'VALIDATION_ERROR',
          'Unable to process uploaded image.',
          { file: ['Invalid or corrupted image file.'] },
        );
      }

      const saved = await this.storage.saveSanitizedAvatar(
        userId,
        sanitizedBuffer,
      );

      return {
        storageKey: saved.storageKey,
        avatarUrl: saved.avatarUrl,
        exifStripped: true,
      };
    } finally {
      rawBuffer.fill(0);
    }
  }
}
