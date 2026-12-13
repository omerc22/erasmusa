import { unlink } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { Injectable } from '@nestjs/common';

export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');

/**
 * Storage port invoked during account hard-deletion to purge private photos.
 */
export interface ObjectStoragePort {
  deleteObject(storageKey: string): Promise<void>;
}

@Injectable()
export class LocalObjectStorageService implements ObjectStoragePort {
  private readonly uploadsRoot = resolve(process.cwd(), 'uploads');

  async deleteObject(storageKey: string): Promise<void> {
    const normalized = storageKey.replace(/^\/+/, '');
    if (normalized.length === 0 || normalized.includes('..')) {
      return;
    }

    const targetPath = resolve(this.uploadsRoot, normalized);
    const allowedPrefix = `${this.uploadsRoot}${sep}`;
    if (!targetPath.startsWith(allowedPrefix)) {
      return;
    }

    try {
      await unlink(targetPath);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        return;
      }
      throw error;
    }
  }
}

@Injectable()
export class NoopObjectStorageService implements ObjectStoragePort {
  async deleteObject(_storageKey: string): Promise<void> {
    // Test double / no-op implementation.
  }
}
