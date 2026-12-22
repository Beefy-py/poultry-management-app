// Display totals for a round (form or saved): eggs, feed litres and water litres. Nothing here is sent.
import type { Config } from './config';
import { toNumber, waterFromLevels } from './round';

export type Totals = { eggs: number; damaged: number; feedL: number; feedUnknown: boolean; waterL: number; measured: boolean };

const num = (x: unknown) => toNumber(x === undefined || x === null ? undefined : String(x)) ?? 0;

/** feedUnknown: a scoop that is no longer in the lists, so its feed can't be counted. */
export function totals(cfg: Config | null, a: Record<string, unknown>): Totals {
  const t: Totals = { eggs: 0, damaged: 0, feedL: 0, feedUnknown: false, waterL: 0, measured: false };
  for (const [k, v] of Object.entries(a)) {
    if (k.startsWith('Eggs ')) t.eggs += num(v);
    else if (k.startsWith('Damaged ')) t.damaged += num(v);
    else if (k.endsWith(' Count') && num(v)) {
      const scoop = cfg?.scoops.find((s) => s.label === a[`${k.slice(0, -' Count'.length)} Scoop`]);
      if (scoop) t.feedL += (num(v) * (scoop.ml || 1)) / 1000; // ml 0 = the count is the ml
      else t.feedUnknown = true;
    }
  }
  const measured = num(a['Water L']);
  t.measured = measured > 0;
  t.waterL = measured || (cfg ? waterFromLevels(cfg, a) : 0);
  return t;
}

/** At most two decimals under 10, one above. */
export function short(n: number): string {
  return String(n < 10 ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10);
}
