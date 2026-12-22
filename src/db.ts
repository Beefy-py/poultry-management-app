// SQLite storage: the send queue, the form draft and the cached config.
// Every write is committed to disk before the promise resolves, so a killed app or a power cut loses nothing
// that was already acknowledged on screen.
import * as SQLite from 'expo-sqlite';
import type { RoundPayload } from './api';

export type RoundState = 'pending' | 'sent' | 'error';

export type RoundRow = {
  id: string;
  payload: RoundPayload;
  state: RoundState;
  attempts: number;
  lastError: string | null;
  serverStatus: string | null;
  stored: boolean; // the server has the round (sent, or stored but processing failed)
  summary: string;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
};

type DbRow = {
  id: string;
  payload: string;
  state: RoundState;
  attempts: number;
  last_error: string | null;
  server_status: string | null;
  stored: number;
  summary: string | null;
  created_at: string;
  updated_at: string;
  sent_at: string | null;
};

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('poulty.db');
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const v = row?.user_version ?? 0;
  if (v < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS rounds (
        id TEXT PRIMARY KEY NOT NULL,
        payload TEXT NOT NULL,
        state TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        server_status TEXT,
        stored INTEGER NOT NULL DEFAULT 0,
        summary TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sent_at TEXT
      );
      CREATE INDEX IF NOT EXISTS rounds_state_created ON rounds (state, created_at);
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
      PRAGMA user_version = 1;
    `);
  }
}

function toRow(r: DbRow): RoundRow {
  return {
    id: r.id,
    payload: JSON.parse(r.payload),
    state: r.state,
    attempts: r.attempts,
    lastError: r.last_error,
    serverStatus: r.server_status,
    stored: !!r.stored,
    summary: r.summary ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    sentAt: r.sent_at,
  };
}

// ---------------------------------------------------------------- key/value (draft, config, last choices)

export async function kvGet(key: string): Promise<string | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ value: string }>('SELECT value FROM kv WHERE key = ?', key);
  return r?.value ?? null;
}

export async function kvSet(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

export async function kvDelete(key: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM kv WHERE key = ?', key);
}

// ---------------------------------------------------------------- queue

export async function insertRound(payload: RoundPayload, summary: string): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO rounds (id, payload, state, summary, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
    payload.id, JSON.stringify(payload), summary, now, now,
  );
}

/** Edits a round that the server does not have yet. Returns false if it was sent in the meantime. */
export async function updateRound(payload: RoundPayload, summary: string): Promise<boolean> {
  const db = await getDb();
  const r = await db.runAsync(
    `UPDATE rounds SET payload = ?, summary = ?, state = 'pending', last_error = NULL, attempts = 0,
       updated_at = ? WHERE id = ? AND stored = 0`,
    JSON.stringify(payload), summary, new Date().toISOString(), payload.id,
  );
  return r.changes > 0;
}

export async function deleteRound(id: string): Promise<boolean> {
  const db = await getDb();
  const r = await db.runAsync('DELETE FROM rounds WHERE id = ? AND stored = 0', id);
  return r.changes > 0;
}

export async function getRound(id: string): Promise<RoundRow | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<DbRow>('SELECT * FROM rounds WHERE id = ?', id);
  return r ? toRow(r) : null;
}

export async function listRounds(limit = 200): Promise<RoundRow[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<DbRow>('SELECT * FROM rounds ORDER BY created_at DESC LIMIT ?', limit);
  return rows.map(toRow);
}

/** Ids of the rounds waiting to be sent, oldest first. */
export async function pendingIds(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: string }>(`SELECT id FROM rounds WHERE state = 'pending' ORDER BY created_at ASC`);
  return rows.map((r) => r.id);
}

/** The server has the round. isError: stored, but processing into the Daily Log failed (status "ERROR…"). */
export async function markSent(id: string, serverStatus: string, isError: boolean): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE rounds SET state = ?, stored = 1, server_status = ?, last_error = ?, sent_at = ?, attempts = attempts + 1
       WHERE id = ?`,
    isError ? 'error' : 'sent', serverStatus, isError ? serverStatus : null, new Date().toISOString(), id,
  );
}

export async function markRejected(id: string, error: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE rounds SET state = 'error', stored = 0, last_error = ?, attempts = attempts + 1 WHERE id = ?`,
    error, id,
  );
}

export async function markRetry(id: string, error: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE rounds SET last_error = ?, attempts = attempts + 1 WHERE id = ?`, error, id);
}

/** Puts a failed round back in the queue (after fixing a problem on the server or in Settings). */
export async function requeue(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(`UPDATE rounds SET state = 'pending' WHERE id = ?`, id);
}

export async function queueCounts(): Promise<{ pending: number; errors: number }> {
  const db = await getDb();
  const r = await db.getFirstAsync<{ pending: number; errors: number }>(
    `SELECT SUM(state = 'pending') AS pending, SUM(state = 'error') AS errors FROM rounds`,
  );
  return { pending: r?.pending ?? 0, errors: r?.errors ?? 0 };
}
