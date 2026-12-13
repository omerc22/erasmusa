import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolConfig } from 'pg';
import type { ApiEnvironment } from '@erasmus/config';
import type {
  DbQueryable,
  DbTransactionManager,
  QueryResultLike,
} from './types.js';

export const API_CONFIG_TOKEN = Symbol('API_CONFIG_TOKEN');
export const DB_MANAGER_TOKEN = Symbol('DB_MANAGER_TOKEN');

/**
 * Normalizes and enforces AWS RDS SSL (`sslmode=require` + `rejectUnauthorized: true`)
 * on a PostgreSQL connection configuration.
 */
export function createRdsPoolConfig(config: ApiEnvironment): PoolConfig {
  const parsedUrl = new URL(config.DATABASE_URL);
  const sslMode = parsedUrl.searchParams.get('sslmode');

  if (sslMode === 'disable' || sslMode === 'allow' || sslMode === 'prefer') {
    throw new Error(
      'Insecure PostgreSQL sslmode rejected. AWS RDS requires sslmode=require or stricter.',
    );
  }

  // `pg-connection-string` overwrites explicit `PoolConfig.ssl` (dropping `ca`)
  // whenever `sslmode` remains in the URI query string. Strip `sslmode` from the
  // URI after validation so `pg.Pool` honors `{ rejectUnauthorized: true, ca }`.
  parsedUrl.searchParams.delete('sslmode');

  let caCert = config.DATABASE_CA_CERT_PEM;
  if (caCert === undefined && config.DATABASE_CA_CERT_PATH !== undefined) {
    const directPath = resolve(process.cwd(), config.DATABASE_CA_CERT_PATH);
    const rootFallbackPath = resolve(
      process.cwd(),
      '../../',
      config.DATABASE_CA_CERT_PATH,
    );
    const resolvedCertPath = existsSync(directPath)
      ? directPath
      : rootFallbackPath;
    caCert = readFileSync(resolvedCertPath, 'utf8');
  }

  return {
    connectionString: parsedUrl.toString(),
    max: config.DATABASE_POOL_MAX,
    connectionTimeoutMillis: config.DATABASE_CONNECT_TIMEOUT_MS,
    idleTimeoutMillis: config.DATABASE_IDLE_TIMEOUT_MS,
    ssl:
      caCert !== undefined
        ? { rejectUnauthorized: true, ca: caCert }
        : { rejectUnauthorized: true },
  };
}

@Injectable()
export class RdsDatabaseService
  implements DbTransactionManager, OnModuleDestroy
{
  private readonly pool: Pool;

  constructor(@Inject(API_CONFIG_TOKEN) config: ApiEnvironment) {
    this.pool = new Pool(createRdsPoolConfig(config));
  }

  async query(
    sql: string,
    params?: readonly unknown[],
  ): Promise<QueryResultLike> {
    const values = params ? [...params] : undefined;
    const result = await this.pool.query(sql, values);
    return {
      rows: result.rows,
      rowCount: result.rowCount,
    };
  }

  async withTransaction<T>(work: (tx: DbQueryable) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const txClient: DbQueryable = {
        query: async (sql: string, params?: readonly unknown[]) => {
          const values = params ? [...params] : undefined;
          const result = await client.query(sql, values);
          return {
            rows: result.rows,
            rowCount: result.rowCount,
          };
        },
      };
      const outcome = await work(txClient);
      await client.query('COMMIT');
      return outcome;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
