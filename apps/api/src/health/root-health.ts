import type { Express, Request, Response } from 'express';
import type { DbTransactionManager } from '../db/types.js';

/**
 * Registers the root-level `GET /health` deployment healthcheck endpoint
 * verifying live AWS RDS PostgreSQL connectivity (`SELECT 1`).
 */
export function registerRootHealthRoute(
  expressApp: Express,
  db: DbTransactionManager,
): void {
  expressApp.get('/health', (_req: Request, res: Response) => {
    void db
      .query('SELECT 1 AS ok')
      .then(() => {
        res.status(200).json({
          status: 'ok',
          database: 'connected',
          timestamp: new Date().toISOString(),
        });
      })
      .catch(() => {
        res.status(503).json({
          status: 'error',
          database: 'disconnected',
          timestamp: new Date().toISOString(),
        });
      });
  });
}
