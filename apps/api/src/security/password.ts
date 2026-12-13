import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/**
 * Argon2id parameters aligned with OWASP minimum recommendations.
 */
const ARGON2ID_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  private dummyHashPromise: Promise<string> | null = null;

  async hashPassword(plaintext: string): Promise<string> {
    return argon2.hash(plaintext, ARGON2ID_OPTIONS);
  }

  async verifyPassword(hash: string, plaintext: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plaintext);
    } catch {
      return false;
    }
  }

  /**
   * Constant-time dummy verification used when an account does not exist,
   * preventing user enumeration via response timing side-channels.
   */
  async verifyAgainstDummy(plaintext: string): Promise<void> {
    if (this.dummyHashPromise === null) {
      this.dummyHashPromise = this.hashPassword(
        'erasmus-buddy-dummy-timing-shield-2026',
      );
    }
    const dummyHash = await this.dummyHashPromise;
    await this.verifyPassword(dummyHash, plaintext);
  }
}
