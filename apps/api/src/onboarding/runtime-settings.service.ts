import { createHash, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnvironment } from '@erasmus/config';
import {
  AdminRuntimeSettingsResponseSchema,
  type AdminRuntimeSettingsResponse,
} from '@erasmus/shared';
import { API_CONFIG_TOKEN } from '../db/rds-pool.js';

export const MASTER_TEST_LA_MARKER = 'ERASMUSA_MASTER_TEST_LA_V1';

/**
 * Holds runtime-toggleable administrative settings initialized from backend
 * environment variables (`MASTER_TEST_LA_ENABLED` defaults to `false`).
 */
@Injectable()
export class RuntimeSettingsService {
  private masterTestLaEnabled: boolean;

  constructor(
    @Inject(API_CONFIG_TOKEN)
    private readonly config: ApiEnvironment,
  ) {
    this.masterTestLaEnabled = config.MASTER_TEST_LA_ENABLED;
  }

  isMasterTestLaEnabled(): boolean {
    return this.masterTestLaEnabled;
  }

  isMasterTestHashConfigured(): boolean {
    return typeof this.config.MASTER_TEST_LA_SHA256 === 'string';
  }

  getSettings(): AdminRuntimeSettingsResponse {
    return AdminRuntimeSettingsResponseSchema.parse({
      masterTestLaEnabled: this.masterTestLaEnabled,
      masterTestLaConfigured: this.isMasterTestHashConfigured(),
      envDefaultEnabled: this.config.MASTER_TEST_LA_ENABLED,
    });
  }

  setMasterTestLaEnabled(enabled: boolean): AdminRuntimeSettingsResponse {
    this.masterTestLaEnabled = enabled;
    return this.getSettings();
  }

  matchesMasterTestPdf(pdfBuffer: Buffer): boolean {
    const expectedHex = this.config.MASTER_TEST_LA_SHA256;
    if (!expectedHex || pdfBuffer.byteLength === 0) {
      return false;
    }

    const expectedDigest = Buffer.from(expectedHex, 'hex');
    const actualDigest = createHash('sha256').update(pdfBuffer).digest();
    if (expectedDigest.byteLength !== actualDigest.byteLength) {
      return false;
    }

    return timingSafeEqual(expectedDigest, actualDigest);
  }

  hasMasterTestMarker(pdfBuffer: Buffer): boolean {
    return pdfBuffer.includes(MASTER_TEST_LA_MARKER, 0, 'utf8');
  }
}
