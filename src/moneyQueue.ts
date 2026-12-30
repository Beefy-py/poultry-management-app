// Saving sales, purchases and owner money into the local queue. Never waits for the network.
import * as Crypto from 'expo-crypto';
import type { UnpaidSale } from './config';
import * as db from './db';
import { type EntryPayload, type FormKind, type MoneyValues, paidData, toEntry } from './money';
import { refreshCounts, syncNow } from './sync';

/** The id comes from the draft, so saving the same draft twice (say after a crash) stores one entry. */
export async function saveNewEntry(kind: FormKind, id: string, v: MoneyValues): Promise<void> {
  await db.insertEntry({ id, submittedAt: new Date().toISOString(), ...toEntry(kind, v) });
  await refreshCounts();
  void syncNow();
}

export async function saveEditedEntry(kind: FormKind, original: EntryPayload, v: MoneyValues): Promise<boolean> {
  const ok = await db.updateEntry({ ...original, ...toEntry(kind, v) });
  await refreshCounts();
  if (ok) void syncNow();
  return ok;
}

export async function markSalePaid(s: UnpaidSale): Promise<void> {
  await db.insertEntry({ id: Crypto.randomUUID(), type: 'paid', submittedAt: new Date().toISOString(), data: paidData(s) });
  await refreshCounts();
  void syncNow();
}

export async function removeEntry(id: string): Promise<boolean> {
  const ok = await db.deleteEntry(id);
  await refreshCounts();
  return ok;
}

export async function retryEntry(id: string): Promise<void> {
  await db.requeueEntry(id);
  await refreshCounts();
  void syncNow(true);
}
