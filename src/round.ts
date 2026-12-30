// Round form values ⇄ server answers, plus the live water calculation and the History summary.
// Form values are keyed by the exact server field names (config.fields), as strings while typing.
import * as Crypto from 'expo-crypto';
import { type Config, isExtraFeed } from './config';

export type FormValues = Record<string, string | string[]>;

export type Draft = {
  id: string; // becomes the round id, so saving the same draft twice (e.g. after a crash) stores it once
  values: FormValues;
  openedAt: string; // ISO, when this round was opened
  v?: number; // 2 = optional second feeds are in the values only when added
  touched: boolean; // false = nothing typed yet (prefills may be refreshed)
};

const pad = (n: number) => String(n).padStart(2, '0');

export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function nowHHMM(d = new Date()): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** "7:05", "0705", "7.05" → "07:05"; returns null if it can't be read. */
export function normalizeTime(s: string): string | null {
  const t = s.trim();
  if (!t) return '';
  const m = t.match(/^(\d{1,2})[:.]?(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00`);
  return !isNaN(d.getTime()) && todayStr(d) === s;
}

export function toNumber(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = String(s).trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return isFinite(n) ? n : null;
}

/** Fields that the server wants as numbers. */
export function isNumericField(f: string): boolean {
  return (
    f.endsWith(' Count') || f.endsWith(' Waste L') || f === 'Water L' || f === 'Home Use' ||
    f.startsWith('Eggs ') || f.startsWith('Damaged ')
  );
}

export function newValues(cfg: Config, lastScoops: Record<string, string>): FormValues {
  const v: FormValues = { Date: todayStr(), Start: nowHHMM() };
  for (const l of cfg.feedLines) {
    if (isExtraFeed(cfg, l)) continue; // only there after "Add second feed"
    v[`${l.short} Feed`] = l.defaultFeed;
    const last = lastScoops[l.short];
    v[`${l.short} Scoop`] = last && cfg.scoops.some((s) => s.label === last) ? last : cfg.scoops[0]?.label ?? '';
  }
  v['Egg Cells'] = [];
  return v;
}

export function newDraft(cfg: Config, lastScoops: Record<string, string>): Draft {
  return { id: Crypto.randomUUID(), values: newValues(cfg, lastScoops), openedAt: new Date().toISOString(), v: 2, touched: false };
}

/** Changes one field; undefined takes it out. */
export function withField(v: FormValues, field: string, value: string | string[] | undefined): FormValues {
  if (value !== undefined) return { ...v, [field]: value };
  const { [field]: _gone, ...rest } = v;
  return rest;
}

export const FEED_FIELDS = ['Feed', 'Scoop', 'Count'];

/** An optional second feed is on the form as soon as one of its fields is in the values, even an empty one. */
export function feedAdded(v: FormValues, short: string): boolean {
  return FEED_FIELDS.some((f) => v[`${short} ${f}`] !== undefined);
}

/** Drafts from before the second feed was optional always hold its prefilled type and scoop. */
export function upgradeDraft(cfg: Config, d: Draft): Draft {
  if (d.v === 2) return d;
  const values = { ...d.values };
  for (const l of cfg.feedLines) {
    if (isExtraFeed(cfg, l) && !values[`${l.short} Count`]) for (const f of FEED_FIELDS) delete values[`${l.short} ${f}`];
  }
  return { ...d, values, v: 2 };
}

/** Form values → the `answers` object for POST. Empty fields are left out. */
export function toAnswers(cfg: Config, v: FormValues): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = {};
  const fields = new Set(cfg.fields);
  for (const f of cfg.fields) {
    const raw = v[f];
    if (raw === undefined) continue;
    if (Array.isArray(raw)) {
      if (raw.length) out[f] = raw;
      continue;
    }
    const s = raw.trim();
    if (!s) continue;
    if (isNumericField(f)) {
      const n = toNumber(s);
      if (n !== null && n > 0) out[f] = n;
    } else {
      out[f] = s;
    }
  }
  // Feed type and scoop only mean something with a count (or, for the feed type, thrown-away feed).
  for (const l of cfg.feedLines) {
    const count = out[`${l.short} Count`];
    const waste = out[`${l.short} Waste L`];
    if (count === undefined) {
      delete out[`${l.short} Scoop`];
      if (waste === undefined) delete out[`${l.short} Feed`];
    }
  }
  // Medicine dose without a medicine is noise.
  if (out['Medicine'] === undefined) delete out['Dose'];
  for (const k of Object.keys(out)) if (!fields.has(k)) delete out[k];
  return out;
}

export function fromAnswers(cfg: Config, a: Record<string, unknown>): FormValues {
  const v: FormValues = newValues(cfg, {});
  for (const [k, val] of Object.entries(a)) {
    if (Array.isArray(val)) v[k] = val.map(String);
    else if (val !== null && val !== undefined) v[k] = String(val);
  }
  // missing feed/scoop fields keep the prefills; a missing Start stays empty
  if (a['Start'] === undefined) v['Start'] = '';
  return v;
}

/** Litres added from the tank levels, the same way the server calculates it. */
export function waterFromLevels(cfg: Config, v: Record<string, unknown>): number {
  const lit = new Map(cfg.tankLevels.map((t) => [t.label, t.litres]));
  let sum = 0;
  for (const t of cfg.tanks) {
    const after = String(v[`${t} After`] ?? '');
    if (!after) continue;
    const before = String(v[`${t} Before`] ?? '') || 'empty';
    sum += Math.max(0, (lit.get(after) ?? 0) - (lit.get(before) ?? 0));
  }
  return Math.round(sum * 10) / 10;
}

export type Warning = { field: string; text: string };

export function validate(cfg: Config, v: FormValues): { errors: Warning[]; warnings: Warning[] } {
  const errors: Warning[] = [];
  const warnings: Warning[] = [];
  const date = String(v['Date'] ?? '');
  if (!isValidDate(date)) errors.push({ field: 'Date', text: 'Date must be yyyy-mm-dd' });
  for (const f of ['Start', 'End']) {
    if (normalizeTime(String(v[f] ?? '')) === null) errors.push({ field: f, text: `${f} must be HH:mm` });
  }
  for (const [k, raw] of Object.entries(v)) {
    if (typeof raw === 'string' && isNumericField(k) && raw.trim() && toNumber(raw) === null) {
      errors.push({ field: k, text: `${k}: not a number` });
    }
  }
  for (const l of cfg.feedLines) {
    const w = countWarning(cfg, v, l.short);
    if (w) warnings.push({ field: `${l.short} Count`, text: `${l.label}: ${w}` });
    if (toNumber(v[`${l.short} Count`] as string) && !v[`${l.short} Feed`]) {
      errors.push({ field: `${l.short} Feed`, text: `${l.label}: choose the feed type` });
    }
  }
  const a = toAnswers(cfg, v);
  const meaningful = Object.keys(a).filter((k) => !['Date', 'Start', 'End'].includes(k));
  if (!meaningful.length) errors.push({ field: '', text: 'Nothing entered yet' });
  return { errors, warnings };
}

export function countWarning(cfg: Config, v: FormValues, short: string): string | null {
  const n = toNumber(v[`${short} Count`] as string);
  const scoop = cfg.scoops.find((s) => s.label === v[`${short} Scoop`]);
  if (n !== null && n > 30 && scoop && scoop.ml > 0) return `${n} scoops of ${scoop.ml} ml looks like ml?`;
  return null;
}

/** One line for the History list: eggs, feed, water. */
export function summarize(cfg: Config | null, a: Record<string, unknown>): string {
  const parts: string[] = [];
  let eggs = 0, damaged = 0;
  for (const [k, val] of Object.entries(a)) {
    if (k.startsWith('Eggs ')) eggs += Number(val) || 0;
    if (k.startsWith('Damaged ')) damaged += Number(val) || 0;
  }
  if (eggs || damaged) parts.push(`Eggs ${eggs}${damaged ? ` (+${damaged} damaged)` : ''}`);
  const feed: string[] = [];
  for (const k of Object.keys(a)) {
    if (!k.endsWith(' Count')) continue;
    const short = k.slice(0, -' Count'.length);
    const scoop = cfg?.scoops.find((s) => s.label === a[`${short} Scoop`]);
    const n = Number(a[k]);
    feed.push(scoop && scoop.ml === 0 ? `${short} ${n} ml` : `${short} ${n}×${scoop ? scoop.ml : '?'}`);
  }
  if (feed.length) parts.push(`Feed ${feed.join(', ')}`);
  const measured = Number(a['Water L']) || 0;
  const water = measured || (cfg ? waterFromLevels(cfg, a) : 0);
  if (water > 0) parts.push(measured ? `Water ${water} L` : `Water ≈ ${water} L`);
  if (a['Medicine']) parts.push(String(a['Medicine']));
  return parts.join(' · ') || 'Notes only';
}
