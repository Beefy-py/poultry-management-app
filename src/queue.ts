// Saving rounds into the local queue. Never waits for the network.
import type { RoundPayload } from './api';
import type { Config } from './config';
import * as db from './db';
import { type FormValues, normalizeTime, summarize, toAnswers } from './round';
import { refreshCounts, syncNow } from './sync';

const LAST_SCOOPS = 'last_scoops';

function clean(v: FormValues): FormValues {
  const out = { ...v };
  for (const f of ['Start', 'End']) {
    const t = normalizeTime(String(out[f] ?? ''));
    if (t !== null) out[f] = t;
  }
  return out;
}

export async function getLastScoops(): Promise<Record<string, string>> {
  try {
    return JSON.parse((await db.kvGet(LAST_SCOOPS)) ?? '{}');
  } catch {
    return {};
  }
}

/**
 * Saves a new round to the queue (committed to disk before this resolves), then kicks off a send.
 * id comes from the draft: saving the same draft again (say the app died before the form was cleared) is a no-op.
 */
export async function saveNewRound(cfg: Config, id: string, values: FormValues): Promise<RoundPayload> {
  const answers = toAnswers(cfg, clean(values));
  const payload: RoundPayload = { id, submittedAt: new Date().toISOString(), answers };
  await db.insertRound(payload, summarize(cfg, answers));

  const scoops = await getLastScoops();
  for (const l of cfg.feedLines) {
    const s = answers[`${l.short} Scoop`];
    if (typeof s === 'string') scoops[l.short] = s;
  }
  await db.kvSet(LAST_SCOOPS, JSON.stringify(scoops));

  await refreshCounts();
  void syncNow();
  return payload;
}

/** Saves changes to a round the server does not have yet. Same id, so a send already in the air is harmless. */
export async function saveEditedRound(cfg: Config, original: RoundPayload, values: FormValues): Promise<boolean> {
  const answers = toAnswers(cfg, clean(values));
  const payload: RoundPayload = { ...original, answers };
  const ok = await db.updateRound(payload, summarize(cfg, answers));
  await refreshCounts();
  if (ok) void syncNow();
  return ok;
}

export async function removeRound(id: string): Promise<boolean> {
  const ok = await db.deleteRound(id);
  await refreshCounts();
  return ok;
}

export async function retryRound(id: string): Promise<void> {
  await db.requeue(id);
  await refreshCounts();
  void syncNow(true);
}
