import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnvironment } from '@erasmus/config';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

const CIPHER_ALGORITHM = 'aes-256-gcm';
const FORMAT_VERSION = 'v1';
const IV_BYTE_LENGTH = 12;
const AUTH_TAG_BYTE_LENGTH = 16;

/**
 * Encrypts per-session Studid `secretToken` values at rest using a domain-separated
 * HKDF-SHA256 subkey and binds ciphertext to `verificationId` via GCM AAD.
 * Also computes domain-separated digests for callback state and SAML subjects.
 */
@Injectable()
export class StudidSecretCryptoService {
  private readonly subkey: Buffer;
  private readonly subjectSalt: Buffer;

  constructor(@Inject(API_CONFIG_TOKEN) config: ApiEnvironment) {
    const masterKey = Buffer.from(config.PHONE_ENCRYPTION_KEY_BASE64, 'base64');
    if (masterKey.byteLength !== 32) {
      throw new Error('Master encryption key must be 32 bytes.');
    }

    this.subkey = Buffer.from(
      hkdfSync(
        'sha256',
        masterKey,
        Buffer.alloc(0),
        Buffer.from('erasmus-buddy:studid:secret-token:v1', 'utf8'),
        32,
      ),
    );
    this.subjectSalt = Buffer.from(
      hkdfSync(
        'sha256',
        masterKey,
        Buffer.alloc(0),
        Buffer.from('erasmus-buddy:studid:subject-digest:v1', 'utf8'),
        32,
      ),
    );
  }

  encryptSecretToken(secretToken: string, verificationId: string): string {
    const iv = randomBytes(IV_BYTE_LENGTH);
    const cipher = createCipheriv(CIPHER_ALGORITHM, this.subkey, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH,
    });
    cipher.setAAD(Buffer.from(verificationId, 'utf8'));

    const ciphertext = Buffer.concat([
      cipher.update(secretToken, 'utf8'),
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

  decryptSecretToken(encoded: string, verificationId: string): string {
    const parts = encoded.split(':');
    if (parts.length !== 4) {
      throw new Error('Invalid encrypted Studid token format.');
    }

    const [version, ivPart, tagPart, ciphertextPart] = parts;
    if (
      version !== FORMAT_VERSION ||
      ivPart === undefined ||
      tagPart === undefined ||
      ciphertextPart === undefined
    ) {
      throw new Error('Unsupported encrypted Studid token version.');
    }

    const iv = Buffer.from(ivPart, 'base64url');
    const authTag = Buffer.from(tagPart, 'base64url');
    const ciphertext = Buffer.from(ciphertextPart, 'base64url');

    const decipher = createDecipheriv(CIPHER_ALGORITHM, this.subkey, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH,
    });
    decipher.setAuthTag(authTag);
    decipher.setAAD(Buffer.from(verificationId, 'utf8'));

    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  }

  hashCallbackState(rawState: string): Buffer {
    return createHash('sha256').update(rawState, 'utf8').digest();
  }

  hashInstitutionSubject(entityId: string, authIdentifier: string): Buffer {
    return createHash('sha256')
      .update(this.subjectSalt)
      .update(`${entityId.trim()}|${authIdentifier.trim()}`, 'utf8')
      .digest();
  }
}
