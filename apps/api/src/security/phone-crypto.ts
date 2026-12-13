import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnvironment } from '@erasmus/config';
import { PhoneE164Schema } from '@erasmus/shared';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

const CIPHER_ALGORITHM = 'aes-256-gcm';
const FORMAT_VERSION = 'v1';
const IV_BYTE_LENGTH = 12;
const AUTH_TAG_BYTE_LENGTH = 16;

/**
 * AES-256-GCM authenticated encryption helper for emergency phone numbers
 * stored in `core.user_profiles` (`home_phone_encrypted`, `secondary_emergency_phone_encrypted`).
 *
 * Output format: `v1:<base64url-iv>:<base64url-authTag>:<base64url-ciphertext>`
 * Never logs plaintext phone numbers or key material.
 */
@Injectable()
export class PhoneEncryptionService {
  private readonly key: Buffer;

  constructor(@Inject(API_CONFIG_TOKEN) config: ApiEnvironment) {
    const decoded = Buffer.from(config.PHONE_ENCRYPTION_KEY_BASE64, 'base64');
    if (decoded.byteLength !== 32) {
      throw new Error('AES-256-GCM phone encryption key must be exactly 32 bytes.');
    }
    this.key = decoded;
  }

  encryptPhone(plaintextE164: string, associatedUserId?: string): string {
    const normalized = PhoneE164Schema.parse(plaintextE164);
    const iv = randomBytes(IV_BYTE_LENGTH);
    const cipher = createCipheriv(CIPHER_ALGORITHM, this.key, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH,
    });

    if (associatedUserId !== undefined) {
      cipher.setAAD(Buffer.from(associatedUserId, 'utf8'));
    }

    const ciphertext = Buffer.concat([
      cipher.update(normalized, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();

    return [
      FORMAT_VERSION,
      iv.toString('base64url'),
      authTag.toString('base64url'),
      ciphertext.toString('base64url'),
    ].join(':');
  }

  decryptPhone(encoded: string, associatedUserId?: string): string {
    const parts = encoded.split(':');
    if (parts.length !== 4) {
      throw new Error('Malformed encrypted phone payload.');
    }

    const [version, ivPart, tagPart, ciphertextPart] = parts;
    if (
      version !== FORMAT_VERSION ||
      ivPart === undefined ||
      tagPart === undefined ||
      ciphertextPart === undefined
    ) {
      throw new Error('Unsupported encrypted phone format version.');
    }

    const iv = Buffer.from(ivPart, 'base64url');
    const authTag = Buffer.from(tagPart, 'base64url');
    const ciphertext = Buffer.from(ciphertextPart, 'base64url');

    if (
      iv.byteLength !== IV_BYTE_LENGTH ||
      authTag.byteLength !== AUTH_TAG_BYTE_LENGTH ||
      ciphertext.byteLength === 0
    ) {
      throw new Error('Invalid encrypted phone envelope lengths.');
    }

    const decipher = createDecipheriv(CIPHER_ALGORITHM, this.key, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH,
    });
    decipher.setAuthTag(authTag);

    if (associatedUserId !== undefined) {
      decipher.setAAD(Buffer.from(associatedUserId, 'utf8'));
    }

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');

    return PhoneE164Schema.parse(plaintext);
  }
}
