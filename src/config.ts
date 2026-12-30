// Server config: types, offline cache (SQLite) and refresh from the Apps Script backend.
import { fetchConfig } from './api';
import { kvGet, kvSet } from './db';
import { getCredentials } from './settings';
import { setState } from './store';

export type FeedLine = { short: string; label: string; batch: string; defaultFeed: string; waste: boolean; extra?: boolean };
export type Scoop = { label: string; ml: number }; // ml 0 = "exact ml" (count is the ml)
export type TankLevel = { label: string; litres: number };
export type EggLine = { short: string; label: string; batch: string };

/** A sale on the Revenue sheet that is not paid yet. */
export type UnpaidSale = {
  row: number; date: string; item: string; customer: string; quantity: number; srd: number; usd: number; paid: string; notes: string;
};
/** Dropdown values of the money sheets, plus the open sales. */
export type MoneyLists = {
  revItems: string[]; customers: string[]; expCats: string[]; capexCats: string[]; suppliers: string[]; batches: string[];
  units: string[]; yesNo: string[]; paidFrom: string[]; movements: string[]; unpaid: UnpaidSale[];
};

export type Config = {
  ok: true;
  version: string;
  timeZone: string;
  feedLines: FeedLine[];
  scoops: Scoop[];
  feedTypes: string[];
  medicines: string[];
  tanks: string[];
  tankLevels: TankLevel[];
  eggLines: EggLine[];
  cells: string[];
  fields: string[];
  money?: MoneyLists | null; // missing on an older backend: the money forms stay closed
};

const KEY = 'config';

/** Rejects anything that does not look like a usable config, so a bad answer never replaces a good cache. */
export function parseConfig(raw: unknown): Config {
  const c = raw as Partial<Config> | null;
  if (!c || c.ok !== true) throw new Error('Config: server did not answer ok');
  const arrays: (keyof Config)[] = ['feedLines', 'scoops', 'feedTypes', 'medicines', 'tanks', 'tankLevels', 'eggLines', 'cells', 'fields'];
  for (const k of arrays) {
    if (!Array.isArray(c[k])) throw new Error(`Config: "${k}" missing`);
  }
  const lists = ['revItems', 'customers', 'expCats', 'capexCats', 'suppliers', 'batches', 'units', 'yesNo', 'paidFrom', 'movements', 'unpaid'] as const;
  const m = c.money;
  return { ...c, money: m && lists.every((k) => Array.isArray(m[k])) ? m : null } as Config;
}

/** An optional second feed. An older backend does not say so; there it is any later line of the same batch. */
export function isExtraFeed(cfg: Config, l: FeedLine): boolean {
  return l.extra ?? cfg.feedLines.findIndex((x) => x.batch === l.batch) < cfg.feedLines.indexOf(l);
}

export async function loadCachedConfig(): Promise<Config | null> {
  const raw = await kvGet(KEY);
  if (!raw) return null;
  try {
    const cfg = parseConfig(JSON.parse(raw));
    setState({ config: cfg });
    return cfg;
  } catch {
    return null;
  }
}

export async function saveConfig(cfg: Config): Promise<void> {
  await kvSet(KEY, JSON.stringify(cfg));
  setState({ config: cfg });
}

/** Fetches the config with the stored credentials and caches it. Throws on any failure (cache stays as it was). */
export async function refreshConfig(): Promise<Config> {
  const creds = await getCredentials();
  if (!creds) throw new Error('URL and token not set');
  const cfg = await fetchConfig(creds);
  await saveConfig(cfg);
  return cfg;
}

/** The open sales come back with every booked money entry, so the list is right without another request. */
export async function updateUnpaid(cfg: Config | null, unpaid: UnpaidSale[]): Promise<void> {
  if (cfg?.money) await saveConfig({ ...cfg, money: { ...cfg.money, unpaid } });
}
