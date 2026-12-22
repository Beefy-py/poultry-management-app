// The answers of a saved round, grouped the way the form is. Any answer without a place in a group is listed
// under "Other", so nothing that was sent stays hidden.
import { type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Config } from '../config';
import { C, F, R, S } from '../theme';
import { CellGrid } from './CellGrid';
import type { IconName } from './Icon';
import { TankGauge } from './LevelPicker';
import { SECTION_COLORS } from './Section';
import { IconTile, InfoRow } from './ui';

type Answers = Record<string, string | number | string[]>;

export function RoundAnswers({ cfg, answers: a }: { cfg: Config | null; answers: Answers }) {
  const used = new Set(['Date', 'Start', 'End']); // already in the header
  const take = (k: string): string | null => {
    if (!(k in a)) return null;
    used.add(k);
    return Array.isArray(a[k]) ? a[k].join(', ') : String(a[k]);
  };
  type Row = { k: string; v: string };
  const rows = (list: (Row | null)[]) => list.filter((r): r is Row => !!r);
  const row = (key: string, label: string, unit = ''): Row | null => {
    const v = take(key);
    return v === null ? null : { k: label, v: v + unit };
  };

  const eggs = rows([
    ...(cfg?.eggLines ?? []).map((l) => row(`Eggs ${l.short}`, l.label)),
    ...(cfg?.eggLines ?? []).map((l) => row(`Damaged ${l.short}`, `${l.label}, damaged`)),
    row('Home Use', 'Home use'),
  ]);
  const feed = (cfg?.feedLines ?? []).flatMap((l) => {
    const type = take(`${l.short} Feed`), scoop = take(`${l.short} Scoop`), count = take(`${l.short} Count`);
    if (!type && !scoop && !count) return [];
    const exact = cfg?.scoops.find((s) => s.label === scoop)?.ml === 0;
    return [{ name: l.label, type, amount: count ? (exact ? `${count} ml` : `${count} × ${scoop ?? '?'}`) : null }];
  });
  const lit = (label: string | null) => cfg?.tankLevels.find((l) => l.label === label)?.litres ?? 0;
  const tanks = (cfg?.tanks ?? []).flatMap((t) => {
    const before = take(`${t} Before`), after = take(`${t} After`);
    return before || after ? [{ name: t, before, after }] : [];
  });
  const water = rows([row('Water L', 'Measured', ' L'), row('Medicine', 'Medicine'), row('Dose', 'Dose')]);
  const cells = Array.isArray(a['Egg Cells']) ? a['Egg Cells'] : [];
  const cellText = take('Egg Cells');
  const allCells = cfg ? [...cfg.cells, ...cells.filter((c) => !cfg.cells.includes(c))] : cells;
  const waste = rows([
    ...(cfg?.feedLines ?? []).map((l) => row(`${l.short} Waste L`, l.label, ' L')),
    row('Waste Why', 'Reason'),
  ]);
  const notes = take('Notes');
  const other = Object.keys(a).filter((k) => !used.has(k)).map((k) => ({ k, v: take(k) ?? '' }));

  return (
    <>
      {eggs.length ? <Group title="Eggs" icon="egg" tone="egg"><Rows list={eggs} /></Group> : null}
      {cellText ? (
        <Group title="Cells with eggs" icon="grid-nine" tone="egg">
          <View style={styles.cells}><CellGrid cells={allCells} value={cells} /></View>
        </Group>
      ) : null}
      {feed.length ? (
        <Group title="Feed" icon="grains" tone="feed">
          {feed.map((f, i) => (
            <View key={f.name} style={[styles.item, i === feed.length - 1 && styles.last]}>
              <View style={styles.itemText}>
                <Text style={styles.name}>{f.name}</Text>
                {f.type ? <Text style={styles.sub}>{f.type}</Text> : null}
              </View>
              {f.amount ? <Text style={styles.amount}>{f.amount}</Text> : null}
            </View>
          ))}
        </Group>
      ) : null}
      {tanks.length || water.length ? (
        <Group title="Water" icon="drop" tone="water">
          {tanks.length ? (
            <View style={styles.tanks}>
              {tanks.map((t) => (
                <View key={t.name} style={styles.tank}>
                  <View style={styles.gauge}>
                    <TankGauge levels={cfg?.tankLevels ?? []} before={lit(t.before)} after={lit(t.after)} />
                  </View>
                  <View style={styles.itemText}>
                    <Text style={styles.name}>{t.name}</Text>
                    <Text style={styles.sub}>{t.before ?? '–'} to {t.after ?? '–'}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
          <Rows list={water} />
        </Group>
      ) : null}
      {waste.length ? <Group title="Feed thrown away" icon="trash"><Rows list={waste} /></Group> : null}
      {notes ? <Group title="Notes" icon="note-pencil"><Text style={styles.notes}>{notes}</Text></Group> : null}
      {other.length ? <Group title="Other" icon="list-checks"><Rows list={other} /></Group> : null}
    </>
  );
}

function Rows({ list }: { list: { k: string; v: string }[] }) {
  return <View>{list.map((r, i) => <InfoRow key={r.k} k={r.k} v={r.v} last={i === list.length - 1} />)}</View>;
}

function Group({ title, icon, tone = 'plain', children }: {
  title: string; icon: IconName; tone?: keyof typeof SECTION_COLORS; children: ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <IconTile icon={icon} {...SECTION_COLORS[tone]} />
        <Text style={styles.title}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.card, paddingHorizontal: S.lg, paddingTop: S.lg, paddingBottom: S.sm, gap: S.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: S.md },
  title: { fontSize: 19, letterSpacing: -0.4, color: C.text, fontFamily: F.semibold },
  cells: { backgroundColor: C.inset, borderRadius: R.panel, padding: S.md, marginTop: S.sm, marginHorizontal: -S.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: S.md, borderBottomWidth: 1, borderBottomColor: C.line },
  last: { borderBottomWidth: 0 },
  itemText: { flex: 1, gap: 2 },
  name: { fontSize: 15, color: C.text, fontFamily: F.semibold },
  sub: { fontSize: 14, color: C.muted, fontFamily: F.regular },
  amount: { flexShrink: 1, fontSize: 15, color: C.text, fontFamily: F.medium, textAlign: 'right' },
  tanks: { gap: S.sm, paddingVertical: S.sm, marginHorizontal: -S.sm },
  tank: { flexDirection: 'row', alignItems: 'center', gap: S.md, backgroundColor: C.inset, borderRadius: R.panel, padding: S.md },
  gauge: { height: 56, flexDirection: 'row' },
  notes: { fontSize: 16, lineHeight: 23, color: C.text, fontFamily: F.regular, paddingVertical: S.sm },
});
