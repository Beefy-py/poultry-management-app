// Sales, purchases and owner money: form values ⇄ the `data` object the server books, checks and one-line summaries.
import * as Crypto from 'expo-crypto';
import type { MoneyLists, UnpaidSale } from './config';
import { kvDelete, kvGet, kvSet } from './db';
import { isValidDate, todayStr, toNumber } from './round';

/** What the server books. "paid" marks an existing sale as paid. */
export type EntryType = 'sale' | 'expense' | 'capex' | 'owner' | 'paid';
/** The forms. A purchase is booked as an expense or as CapEx. */
export type FormKind = 'sale' | 'purchase' | 'owner';
export type EntryData = Record<string, string | number>;
export type EntryPayload = { id: string; type: EntryType; submittedAt: string; data: EntryData };
export type MoneyValues = Record<string, string>;
export type MoneyDraft = { id: string; values: MoneyValues; touched: boolean };

export const FORM_TITLE: Record<FormKind, string> = { sale: 'Sale', purchase: 'Purchase', owner: 'Owner money' };
export const TYPE_NAME: Record<EntryType, string> = {
  sale: 'Sale', expense: 'Expense', capex: 'CapEx', owner: 'Owner money', paid: 'Marked as paid',
};
export const formOf = (t: EntryType): FormKind | null =>
  t === 'paid' ? null : t === 'expense' || t === 'capex' ? 'purchase' : t;

export function newValues(kind: FormKind, m: MoneyLists): MoneyValues {
  const v: MoneyValues = { date: todayStr(), currency: 'SRD' };
  if (kind !== 'owner') v.batch = m.batches[0] ?? '';
  if (kind === 'sale') v.paid = m.yesNo[0] ?? 'Yes';
  if (kind === 'purchase') v.type = 'expense';
  return v;
}

const typeOf = (kind: FormKind, v: MoneyValues): EntryType =>
  kind === 'purchase' ? (v.type === 'capex' ? 'capex' : 'expense') : kind;

const TEXT: Record<Exclude<EntryType, 'paid'>, string[]> = {
  sale: ['item', 'customer', 'batch', 'paid', 'notes'],
  expense: ['category', 'item', 'supplier', 'batch', 'unit', 'notes', 'paidFrom'],
  capex: ['category', 'item', 'supplier', 'batch', 'notes', 'paidFrom'],
  owner: ['movement', 'notes'],
};
const NUMBERS: Record<Exclude<EntryType, 'paid'>, string[]> = { sale: ['quantity'], expense: ['quantity'], capex: ['life'], owner: [] };

/** Form values → type and data for the server. Empty fields are left out. */
export function toEntry(kind: FormKind, v: MoneyValues): { type: EntryType; data: EntryData } {
  const type = typeOf(kind, v) as Exclude<EntryType, 'paid'>;
  const data: EntryData = { date: v.date };
  for (const k of TEXT[type]) if (v[k]?.trim()) data[k] = v[k].trim();
  for (const k of NUMBERS[type]) {
    const n = toNumber(v[k]);
    if (n !== null) data[k] = n;
  }
  const amount = toNumber(v.amount);
  if (amount !== null) data[v.currency === 'USD' ? 'usd' : 'srd'] = amount;
  return { type, data };
}

export function fromEntry(type: EntryType, d: EntryData): MoneyValues {
  const v: MoneyValues = {};
  for (const [k, x] of Object.entries(d)) if (k !== 'srd' && k !== 'usd') v[k] = String(x);
  v.currency = d.usd !== undefined ? 'USD' : 'SRD';
  v.amount = String(d.usd ?? d.srd ?? '');
  if (type === 'expense' || type === 'capex') v.type = type;
  return v;
}

/** Problems by field; the same rules as on the server, so nothing is refused after a day offline. */
export function checkValues(kind: FormKind, v: MoneyValues, m: MoneyLists): { field: string; text: string }[] {
  const out: { field: string; text: string }[] = [];
  const need = (field: string, text: string) => { if (!v[field]?.trim()) out.push({ field, text }); };
  if (!isValidDate(v.date ?? '') || v.date < '2024-01-01') out.push({ field: 'date', text: 'Date must be yyyy-mm-dd' });
  if (kind === 'sale') {
    need('item', 'Choose an item');
    need('paid', 'Choose paid or not');
  }
  if (kind === 'purchase') {
    const cats = v.type === 'capex' ? m.capexCats : m.expCats;
    if (!cats.includes(v.category ?? '')) out.push({ field: 'category', text: 'Choose a category' });
    need('item', 'Describe the item');
    need('paidFrom', 'Choose Paid From: Business or Own pocket');
  }
  if (kind === 'owner') need('movement', 'Choose Put in or Taken out');
  else need('batch', 'Choose a batch');

  const number = (field: string, name: string, min: 'positive' | 'zero' | 'optional') => {
    const raw = v[field]?.trim() ?? '';
    if (!raw && min === 'optional') return;
    const n = toNumber(raw);
    if (n === null) out.push({ field, text: raw ? `${name} is not a number` : `${name} is missing` });
    // "1.050" would be read as 1 and a bit
    else if (/^\d{1,3}[.,]\d{3}$/.test(raw)) out.push({ field, text: `${name}: write ${raw.replace(/[.,]/, '')} without a separator` });
    else if (n < 0 || (min === 'positive' && n === 0)) out.push({ field, text: `${name} must be more than 0` });
  };
  if (kind === 'sale') number('quantity', 'Quantity', 'positive');
  if (kind === 'purchase') v.type === 'capex' ? number('life', 'Useful life', 'optional') : number('quantity', 'Quantity', 'optional');
  number('amount', 'Amount', kind === 'sale' ? 'zero' : 'positive'); // a sale can be a gift
  return out;
}

export function amountText(d: { srd?: unknown; usd?: unknown }): string {
  const f = (n: number) => (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const parts: string[] = [];
  const srd = Number(d.srd) || 0, usd = Number(d.usd) || 0;
  if (srd || !usd) parts.push(`SRD ${f(srd)}`);
  if (usd) parts.push(`USD ${f(usd)}`);
  return parts.join(' + ');
}

/** Title and second line of an entry in lists. */
export function describeEntry(type: EntryType, d: EntryData): { title: string; sub: string } {
  const s = (k: string) => String(d[k] ?? '');
  const join = (...x: string[]) => x.filter(Boolean).join(' · ');
  if (type === 'sale') return { title: `${s('quantity')} × ${s('item')}`, sub: join(s('customer'), s('paid') === 'Yes' ? '' : 'Not paid') };
  if (type === 'paid') return { title: `${s('quantity')} × ${s('item')}`, sub: join('Marked as paid', s('customer')) };
  if (type === 'owner') return { title: s('movement'), sub: s('notes') };
  return { title: s('item'), sub: join(s('category'), s('paidFrom')) };
}

export const saleKey = (s: { row?: unknown; date?: unknown; item?: unknown; customer?: unknown }) =>
  [s.row, s.date, s.item, s.customer].join('|');

export function paidData(s: UnpaidSale): EntryData {
  return { row: s.row, date: s.date, item: s.item, customer: s.customer, quantity: s.quantity, srd: s.srd, usd: s.usd };
}

// ---------------------------------------------------------------- drafts, one per form
const draftKey = (k: FormKind) => `money_draft_${k}`;

export async function loadMoneyDraft(kind: FormKind, m: MoneyLists): Promise<MoneyDraft> {
  try {
    const d = JSON.parse((await kvGet(draftKey(kind))) ?? 'null') as MoneyDraft | null;
    if (d?.id && d.touched) return d;
  } catch {
    // fall through to a new draft
  }
  return { id: Crypto.randomUUID(), values: newValues(kind, m), touched: false };
}
export const saveMoneyDraft = (kind: FormKind, d: MoneyDraft) => kvSet(draftKey(kind), JSON.stringify(d));
export const clearMoneyDraft = (kind: FormKind) => kvDelete(draftKey(kind));
