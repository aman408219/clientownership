import type { NextFunction, Request, Response } from 'express';
import pg from 'pg';
import {
  createEmptyState,
  ensureEnvAdminIfConfigured,
  hydrateState,
  requestState,
  type PersistedDocument,
  type RequestState,
} from './store';

/**
 * Postgres persistence for hosts without a durable disk (Vercel).
 *
 * The registry is one JSON document in one row. A request that may write locks the row until it
 * has committed, so two people can never register the same phone at once from separate instances.
 * Reads take no lock.
 */

const DOCUMENT_ID = 'registry';

function connectionString(): string {
  return (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
}

/** True when state must not live on the local disk. */
export function isDatabaseMode(): boolean {
  return Boolean(connectionString()) || Boolean(process.env.VERCEL);
}

let pool: pg.Pool | null = null;
let ready: Promise<void> | null = null;

function getPool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool({
      connectionString: connectionString(),
      max: 5,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 10_000,
    });
    // An idle connection dropped by the server must not crash the process.
    pool.on('error', (err) => console.error('Idle database connection error:', err.message));
  }
  return pool;
}

async function createTable(): Promise<void> {
  const db = getPool();
  const { rows } = await db.query(`SELECT to_regclass('cor_state') AS name`);
  if (!rows[0].name) {
    // One implicit transaction. The lock is needed because CREATE TABLE IF NOT EXISTS fails when
    // two instances run it at the same moment.
    await db.query(
      `SELECT pg_advisory_xact_lock(hashtext('cor_state'));
       CREATE TABLE IF NOT EXISTS cor_state (
         id text PRIMARY KEY,
         version bigint NOT NULL DEFAULT 0,
         data json,
         updated_at timestamptz NOT NULL DEFAULT now()
       )`
    );
  }
  await db.query(`INSERT INTO cor_state (id) VALUES ($1) ON CONFLICT DO NOTHING`, [DOCUMENT_ID]);
}

function ensureReady(): Promise<void> {
  if (!ready) {
    ready = createTable().catch((err) => {
      ready = null; // retry on the next request
      throw err;
    });
  }
  return ready;
}

function toRequestState(data: PersistedDocument | null): RequestState {
  return {
    db: data ? hydrateState(data.db) : createEmptyState(),
    sessions: new Map(data?.sessions ?? []),
    searches: new Map(data?.searches ?? []),
    dirty: false,
    pending: [],
  };
}

function serialize(ctx: RequestState): string {
  const document: PersistedDocument = {
    db: ctx.db,
    sessions: [...ctx.sessions],
    searches: [...ctx.searches],
  };
  return JSON.stringify(document);
}

/** Loads the state for this request and commits it before the response is sent. */
export async function requestStateMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDatabaseMode()) {
    next();
    return;
  }
  if (!connectionString()) {
    res.status(503).json({
      error: 'Database not configured. Add DATABASE_URL in the hosting settings and redeploy.',
    });
    return;
  }

  const readOnly = req.method === 'GET' || req.method === 'HEAD';
  let client: pg.PoolClient | null = null;
  let version = '0';
  let ctx: RequestState;
  const onConnectionError = (err: Error) =>
    console.error('Database connection lost during a request:', err.message);

  // Closing (rather than reusing) the connection rolls back whatever was not committed.
  const releaseClient = (close: boolean) => {
    client?.off('error', onConnectionError);
    client?.release(close);
    client = null;
  };

  try {
    await ensureReady();
    client = await getPool().connect();
    client.on('error', onConnectionError);
    if (!readOnly) {
      await client.query('BEGIN');
      await client.query(
        `SELECT set_config('lock_timeout', '20s', true),
                set_config('idle_in_transaction_session_timeout', '60s', true)`
      );
    }
    const { rows } = await client.query(
      `SELECT version, data FROM cor_state WHERE id = $1 ${readOnly ? '' : 'FOR UPDATE'}`,
      [DOCUMENT_ID]
    );
    version = rows[0].version;
    ctx = toRequestState(rows[0].data);
    if (readOnly) releaseClient(false);
  } catch (err) {
    console.error('Failed to load state:', err);
    releaseClient(true);
    res.status(503).json({ error: 'The database is unavailable. Please try again.' });
    return;
  }

  async function commit(): Promise<void> {
    await Promise.all(ctx.pending);
    if (client) {
      if (ctx.dirty) {
        await client.query(
          `UPDATE cor_state SET data = $2, version = version + 1, updated_at = now() WHERE id = $1`,
          [DOCUMENT_ID, serialize(ctx)]
        );
      }
      await client.query('COMMIT');
    } else if (ctx.dirty) {
      // A read that also changed something (expiry sweep, sync log): skip it if a write got in first.
      await getPool().query(
        `UPDATE cor_state SET data = $2, version = version + 1, updated_at = now()
         WHERE id = $1 AND version = $3`,
        [DOCUMENT_ID, serialize(ctx), version]
      );
    }
  }

  const end = res.end.bind(res) as (...args: unknown[]) => Response;
  let ending = false;
  res.end = ((...args: unknown[]) => {
    if (ending) return res;
    ending = true;
    // Deferred so that background work started right after res.json() is included.
    void Promise.resolve()
      .then(commit)
      .then(
        () => {
          releaseClient(false);
          end(...args);
        },
        (err) => {
          console.error('Failed to save state:', err);
          releaseClient(true);
          const body = JSON.stringify({ error: 'Could not save your changes. Please try again.' });
          res.statusCode = 503;
          res.removeHeader('ETag');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Length', Buffer.byteLength(body));
          end(body);
        }
      );
    return res;
  }) as typeof res.end;

  requestState.run(ctx, () => {
    try {
      ensureEnvAdminIfConfigured();
      next();
    } catch (err) {
      next(err);
    }
  });
}
