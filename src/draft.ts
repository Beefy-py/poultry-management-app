// The half-filled round on the home screen, written to SQLite on every change (debounced) and when the
// app goes to the background, so a crash or power cut never loses it.
import * as Crypto from 'expo-crypto';
import type { Config } from './config';
import { kvDelete, kvGet, kvSet } from './db';
import { getLastScoops } from './queue';
import { type Draft, newDraft, upgradeDraft } from './round';

const KEY = 'draft';
const STALE_MS = 30 * 60_000; // an untouched draft older than this gets a fresh date and start time

export async function loadDraft(cfg: Config): Promise<Draft> {
  const raw = await kvGet(KEY);
  if (raw) {
    try {
      const d = JSON.parse(raw) as Draft;
      if (!d.id) d.id = Crypto.randomUUID();
      if (d.touched || Date.now() - new Date(d.openedAt).getTime() < STALE_MS) return upgradeDraft(cfg, d);
    } catch {
      // fall through to a new draft
    }
  }
  return newDraft(cfg, await getLastScoops());
}

/** True when a draft that nobody typed in should be replaced with fresh prefills. */
export function isStale(d: Draft): boolean {
  return !d.touched && Date.now() - new Date(d.openedAt).getTime() >= STALE_MS;
}

export async function saveDraft(d: Draft): Promise<void> {
  await kvSet(KEY, JSON.stringify(d));
}

export async function clearDraft(): Promise<void> {
  await kvDelete(KEY);
}
