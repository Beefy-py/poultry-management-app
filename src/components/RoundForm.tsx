// The round form, built from the server config. Used by "New round" and by editing a waiting round.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type Config, type FeedLine, isExtraFeed } from '../config';
import { countWarning, FEED_FIELDS, feedAdded, type FormValues, nowHHMM, toNumber, waterFromLevels } from '../round';
import { C, F, R, S } from '../theme';
import { short, totals } from '../totals';
import { CellGrid } from './CellGrid';
import { ChipSelect } from './ChipSelect';
import { DayStrip } from './DayStrip';
import { Icon } from './Icon';
import { TankCard } from './LevelPicker';
import { MetricColumns } from './Metrics';
import { Field, Panel, Section } from './Section';
import { Stepper } from './Stepper';
import { Button, Input } from './ui';

type Props = {
  cfg: Config;
  values: FormValues;
  set: (field: string, value: string | string[] | undefined) => void; // undefined takes the field off the form
  errorFields?: Set<string>;
};

export function RoundForm({ cfg, values: v, set, errorFields }: Props) {
  const str = (f: string) => (typeof v[f] === 'string' ? (v[f] as string) : '');
  const arr = (f: string) => (Array.isArray(v[f]) ? (v[f] as string[]) : []);
  const has = (...fields: string[]) => fields.some((f) => (Array.isArray(v[f]) ? v[f].length > 0 : !!str(f).trim()));
  const bad = (f: string) => errorFields?.has(f);

  // ---- section hints (visible while collapsed)
  const sum = totals(cfg, v);
  const calcL = waterFromLevels(cfg, v);
  const measuredL = toNumber(str('Water L'));
  const waterHint = measuredL ? `${measuredL} L measured` : calcL ? `≈ ${calcL} L` : '';
  const cells = arr('Egg Cells');
  const wasteLines = cfg.feedLines.filter((l) => l.waste);
  const wasteL = wasteLines.reduce((s, l) => s + (toNumber(str(`${l.short} Waste L`)) ?? 0), 0);

  return (
    <View style={styles.form}>
      <Section title="Time" icon="clock" hint={`${str('Start')}${str('End') ? `–${str('End')}` : ''}`}>
        <Panel>
          <DayStrip value={str('Date')} onChange={(x) => set('Date', x)} />
          <View style={styles.dateRow}>
            <Text style={styles.sub}>Date</Text>
            <Input style={styles.date} value={str('Date')} onChangeText={(t) => set('Date', t)} bad={bad('Date')}
              keyboardType="numbers-and-punctuation" placeholder="yyyy-mm-dd" accessibilityLabel="Date" />
          </View>
        </Panel>
        <View style={styles.timeRow}>
          <TimeBox label="Start" value={str('Start')} onChange={(t) => set('Start', t)} bad={bad('Start')} />
          <TimeBox label="End" value={str('End')} onChange={(t) => set('End', t)} bad={bad('End')} />
        </View>
      </Section>

      <Section title="Feed" icon="grains" tone="feed" hint={sum.feedL ? `${short(sum.feedL)} L` : ''}>
        {cfg.feedLines.filter((l) => !isExtraFeed(cfg, l)).map((l) => {
          const extras = cfg.feedLines.filter((x) => x.batch === l.batch && isExtraFeed(cfg, x));
          const free = extras.find((x) => !feedAdded(v, x.short));
          const card = (x: FeedLine, title: string, onRemove?: () => void) => (
            <FeedCard key={x.short} cfg={cfg} line={x} title={title} values={v} set={set} onRemove={onRemove}
              bad={bad(`${x.short} Count`)} badFeed={bad(`${x.short} Feed`)} />
          );
          return (
            <View key={l.short} style={styles.batch}>
              {card(l, l.label)}
              {extras.filter((x) => feedAdded(v, x.short)).map((x) =>
                card(x, `${l.batch}, second feed`, () => FEED_FIELDS.forEach((f) => set(`${x.short} ${f}`, undefined))))}
              {free ? (
                <Pressable style={({ pressed }) => [styles.add, pressed && { opacity: 0.6 }]} accessibilityRole="button"
                  accessibilityLabel={`Add second feed to ${l.batch}`}
                  onPress={() => {
                    set(`${free.short} Feed`, '');
                    set(`${free.short} Scoop`, str(`${l.short} Scoop`) || (cfg.scoops[0]?.label ?? ''));
                  }}>
                  <Icon name="plus" size={15} color={C.text} />
                  <Text style={styles.addText}>Add second feed</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </Section>

      <Section title="Water" icon="drop" tone="water" hint={waterHint}>
        {cfg.tanks.map((t) => (
          <TankCard key={t} name={t} levels={cfg.tankLevels} before={str(`${t} Before`)} after={str(`${t} After`)}
            onBefore={(x) => set(`${t} Before`, x)} onAfter={(x) => set(`${t} After`, x)} />
        ))}
        <Panel>
          <View style={styles.calcRow}>
            <Text style={styles.sub}>From tank levels</Text>
            <Text style={[styles.calc, !!measuredL && styles.unused]}>{calcL} L</Text>
          </View>
          <Field label="Measured litres (only when measured exactly)" note={measuredL ? `The measured ${measuredL} L is used` : null}>
            <Input style={styles.shortInput} bad={bad('Water L')} value={str('Water L')} accessibilityLabel="Measured litres"
              onChangeText={(x) => set('Water L', x.replace(/[^0-9.,]/g, ''))} keyboardType="decimal-pad" placeholder="L" />
          </Field>
        </Panel>
        {cfg.medicines.length ? (
          <Panel>
            <Field label="Medicine">
              <ChipSelect options={cfg.medicines} value={str('Medicine')} onChange={(x) => set('Medicine', x)} />
            </Field>
            {str('Medicine') ? (
              <Field label="Dose">
                <Input value={str('Dose')} onChangeText={(x) => set('Dose', x)} placeholder="e.g. ½ tsp per tank" accessibilityLabel="Dose" />
              </Field>
            ) : null}
          </Panel>
        ) : null}
      </Section>

      <Section title="Eggs" icon="egg" tone="egg" hint={sum.eggs ? `${short(sum.eggs)} eggs` : ''}>
        <Panel>
          {cfg.eggLines.map((l) => (
            <Stepper key={l.short} label={l.label} value={str(`Eggs ${l.short}`)} bad={bad(`Eggs ${l.short}`)}
              onChange={(x) => set(`Eggs ${l.short}`, x)} />
          ))}
        </Panel>
        <Panel>
          <Text style={styles.sub}>Damaged (not in the counts above)</Text>
          {cfg.eggLines.map((l) => (
            <Stepper key={l.short} label={l.label} value={str(`Damaged ${l.short}`)} bad={bad(`Damaged ${l.short}`)}
              onChange={(x) => set(`Damaged ${l.short}`, x)} />
          ))}
        </Panel>
        <Panel>
          <Stepper label="Home use" value={str('Home Use')} bad={bad('Home Use')} onChange={(x) => set('Home Use', x)} />
        </Panel>
      </Section>

      {cfg.cells.length ? (
        <Section title="Cells with eggs" icon="grid-nine" tone="egg" hint={cells.length ? `${cells.length} cells` : 'Tap to mark'}>
          <Panel>
            <CellGrid cells={cfg.cells} value={cells} onChange={(x) => set('Egg Cells', x)} />
          </Panel>
        </Section>
      ) : null}

      <Section title="Feed thrown away" icon="trash" hint={wasteL ? `${short(wasteL)} L` : ''}
        defaultOpen={has(...wasteLines.map((l) => `${l.short} Waste L`), 'Waste Why')}>
        <Panel>
          {wasteLines.map((l) => (
            <Stepper key={l.short} label={`${l.label} (L)`} step={0.5} value={str(`${l.short} Waste L`)} bad={bad(`${l.short} Waste L`)}
              onChange={(x) => set(`${l.short} Waste L`, x)} />
          ))}
          <Field label="Reason">
            <Input value={str('Waste Why')} onChangeText={(x) => set('Waste Why', x)} placeholder="e.g. mouldy, wet, mites" accessibilityLabel="Reason" />
          </Field>
        </Panel>
      </Section>

      <Section title="Notes" icon="note-pencil" hintClosedOnly hint={str('Notes').trim().replace(/\s+/g, ' ')} defaultOpen={has('Notes')}>
        <Input tone="card" style={styles.multi} value={str('Notes')} onChangeText={(x) => set('Notes', x)} accessibilityLabel="Notes"
          multiline textAlignVertical="top" placeholder="Anything else" />
      </Section>
    </View>
  );
}

/** One feed line. The feed type rarely changes, so its choices stay folded behind the current one. */
function FeedCard({ cfg, line: l, title, values: v, set, onRemove, bad, badFeed }: {
  cfg: Config; line: FeedLine; title: string; values: FormValues; set: Props['set']; onRemove?: () => void; bad?: boolean; badFeed?: boolean;
}) {
  const str = (f: string) => (typeof v[f] === 'string' ? (v[f] as string) : '');
  const feed = str(`${l.short} Feed`);
  const [picking, setPicking] = useState(!feed); // nothing chosen yet: show the choices at once
  const exact = cfg.scoops.find((s) => s.label === str(`${l.short} Scoop`))?.ml === 0;
  return (
    <Panel>
      <View style={{ gap: S.xs }}>
        <View style={styles.nameRow}>
          <Text style={styles.name}>{title}</Text>
          {onRemove ? (
            <Pressable onPress={onRemove} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Remove ${title}`}
              style={({ pressed }) => [styles.remove, pressed && { opacity: 0.6 }]}>
              <Icon name="trash" size={15} color={C.error} />
              <Text style={styles.removeText}>Remove</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={() => setPicking(!picking)} hitSlop={10} accessibilityRole="button" accessibilityState={{ expanded: picking }}
          accessibilityLabel={`${l.label} feed: ${feed || 'none'}`} style={({ pressed }) => [styles.feedRow, pressed && { opacity: 0.6 }]}>
          <Text style={[styles.feed, badFeed && { color: C.error }]}>{feed || 'Choose feed'}</Text>
          <View style={picking ? { transform: [{ rotate: '180deg' }] } : null}>
            <Icon name="caret-down" size={13} color={C.muted} />
          </View>
        </Pressable>
      </View>
      {picking ? (
        <ChipSelect options={cfg.feedTypes} value={feed} onChange={(x) => { set(`${l.short} Feed`, x); if (x) setPicking(false); }} />
      ) : null}
      <ChipSelect allowClear={false} options={cfg.scoops.map((s) => s.label)} value={str(`${l.short} Scoop`)}
        onChange={(x) => set(`${l.short} Scoop`, x)} />
      <Field note={countWarning(cfg, v, l.short)}>
        <Stepper label={exact ? 'Amount (ml)' : 'Scoops'} value={str(`${l.short} Count`)} onChange={(x) => set(`${l.short} Count`, x)}
          step={exact ? 10 : 0.5} width={exact ? 84 : 64} bad={bad} />
      </Field>
    </Panel>
  );
}

function TimeBox(p: { label: string; value: string; onChange: (v: string) => void; bad?: boolean }) {
  return (
    <View style={[styles.timeBox, p.bad && { backgroundColor: C.errorBg }]}>
      <View style={styles.timeHead}>
        <Text style={styles.sub}>{p.label}</Text>
        <Pressable style={({ pressed }) => [styles.now, pressed && { opacity: 0.7 }]} hitSlop={8} onPress={() => p.onChange(nowHHMM())}
          accessibilityRole="button" accessibilityLabel={`${p.label} now`}>
          <Text style={styles.nowText} maxFontSizeMultiplier={1.2}>Now</Text>
        </Pressable>
      </View>
      <Input style={styles.time} value={p.value} onChangeText={p.onChange} accessibilityLabel={p.label}
        keyboardType="numbers-and-punctuation" placeholder="HH:mm" maxFontSizeMultiplier={1.2} />
    </View>
  );
}

/** Dark card that closes the form: what was entered, and the two ways out. */
export function RoundTotals({ cfg, values, saveText, busy, onSave, otherText, onOther }: {
  cfg: Config; values: FormValues; saveText: string; busy?: boolean; onSave: () => void; otherText: string; onOther: () => void;
}) {
  return (
    <View style={styles.totals}>
      <Text style={styles.totalsTitle}>This round</Text>
      <MetricColumns totals={totals(cfg, values)} dark />
      <View style={styles.actions}>
        <Button text={otherText} kind="onInk" grow={false} onPress={onOther} />
        <Button text={saveText} kind="light" icon="check" busy={busy} onPress={onSave} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: S.md },
  sub: { fontSize: 14, color: C.muted, fontFamily: F.medium },
  name: { fontSize: 17, letterSpacing: -0.3, color: C.text, fontFamily: F.semibold },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  date: { width: 150, minHeight: 46, textAlign: 'center' },
  timeRow: { flexDirection: 'row', gap: S.sm },
  timeBox: { flex: 1, backgroundColor: C.inset, borderRadius: R.panel, padding: S.md, gap: S.sm },
  timeHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingLeft: S.xs },
  time: { fontSize: 28, letterSpacing: -0.8, minHeight: 58, paddingHorizontal: S.md },
  now: { paddingHorizontal: S.lg, height: 34, borderRadius: 17, backgroundColor: C.ink, justifyContent: 'center' },
  nowText: { color: C.onInk, fontSize: 14, fontFamily: F.semibold },
  batch: { gap: S.sm },
  add: { flexDirection: 'row', gap: S.sm, alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line },
  addText: { fontSize: 15, color: C.text, fontFamily: F.semibold },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  remove: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  removeText: { fontSize: 14, color: C.error, fontFamily: F.semibold },
  feedRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  feed: { fontSize: 15, color: C.muted, fontFamily: F.regular },
  calcRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  calc: { fontSize: 24, letterSpacing: -0.6, color: C.text, fontFamily: F.semibold },
  unused: { color: C.faint, textDecorationLine: 'line-through' },
  shortInput: { width: 130 },
  multi: { minHeight: 120, paddingTop: S.lg, marginHorizontal: 0, borderRadius: R.panel },
  totals: { backgroundColor: C.ink, borderRadius: R.card, padding: S.lg + 4, gap: S.lg },
  totalsTitle: { fontSize: 19, letterSpacing: -0.4, color: C.onInk, fontFamily: F.semibold },
  actions: { flexDirection: 'row', gap: S.sm, marginTop: S.xs },
});
