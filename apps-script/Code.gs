/**
 * Poulty — "Round" form for the phone.  (v2, 10 Dec 2026)
 *
 * One Google Form per round (morning / evening). Each submission is split into the right
 * rows of the 'Daily Log' sheet (feed per group, water + medicine, eggs, thrown-away feed, notes)
 * and slotted in at the right date and time. Eggs taken for home use go to the Revenue sheet;
 * "Cells with eggs" goes to the 'Egg Cells' sheet and feeds the Cage Map.
 *
 * Updating from v1:
 *   1. Extensions → Apps Script → replace everything in Code.gs with this file → Save.
 *   2. Run `update6Dec` once (one-time sheet changes, see the function).
 *   3. Run `rebuildForm` (the form link stays the same).
 *
 * AppSheet (offline entry): run `setupRounds` once. It makes a 'Rounds' sheet (one row per round, filled by the
 * AppSheet app) and a 'Lists' sheet (dropdown values), and checks Rounds every 5 minutes: new rounds are split
 * into the Daily Log exactly like form answers. The Google Form keeps working next to it.
 *
 * Changing groups later (new batch, Batch 34 on layer feed, a new scoop):
 *   edit the lists below, Save, then run `rebuildForm`.
 */

// ------------------------------------------------------------------ settings
const LOGGED_BY = 'Kenny';
const LOG_SHEET = 'Daily Log';
const FORM_START = '2026-11-28';   // from this date on, rows within a day are kept in time order

// One block of feed questions per group. batch = value for the Batch column, cell = Cage Map cell (optional).
// defaultFeed is used for thrown-away feed when no feed was picked in that round.
// Feed types are not listed here: they come from the sheet 'Feed & Meds Key' (named range FeedTypes).
const FEED_LINES = [
  { label: 'Batch 34',        short: 'B34', batch: 'Batch 34', cell: '', defaultFeed: 'Layer Feed (Orange Label)' },
  { label: 'Batch 14 layers', short: 'B14', batch: 'Batch 14', cell: '', defaultFeed: 'Layer Feed (Orange Label)' },
  // optional second feed per batch (extra: true): the app shows it only after "Add second feed".
  // Keep the short names: they are the column names on the Rounds sheet.
  { label: 'Batch 34 2nd feed', short: 'B34 2nd', batch: 'Batch 34', cell: '', defaultFeed: '', noWaste: true, extra: true },
  { label: 'Batch 14 2nd feed', short: 'B14 2nd', batch: 'Batch 14', cell: '', defaultFeed: '', noWaste: true, extra: true },
];

// What is picked in the form → container + ml per scoop in the Daily Log.
const SCOOPS = {
  '330 ml (cup, full)':      { container: '250ml Measuring Cup',            ml: 330 },
  '250 ml cup':              { container: '250ml Measuring Cup',            ml: 250 },
  '180 ml can':              { container: 'Small measuring can',            ml: 180 },
  '1 L Fernandes tub':       { container: 'Fernandes container (estimate)', ml: 1000 },
  'Exact ml (type the ml)':  { container: 'Other',                          ml: 0 },   // count = 1, amount = typed ml
};

// Water / medicine blocks. tanks: level questions per tank → litres from the tank table on Settings (V:W).
const WATER_LINES = [
  { label: 'A-unit tanks', batch: 'All / Shared', cell: '', tanks: ['Top tank', 'Middle tank', 'Bottom tank'] },
];

// Tank marks → litres. Provisional, from the 9 Dec test (3 L ≈ just under the 2nd line, 4 L ≈ just under the 3rd).
// The table lives on Settings V5:W22 (named ranges TankLevels / TankLitres): correct the litres there after
// measuring a tank 1 L at a time. Changes count for new entries only.
const TANK_TABLE = [
  ['empty', 0], ['¼ to 1st', 0.5], ['½ to 1st', 1.05], ['¾ to 1st', 1.6],
  ['1st', 2.1], ['1st ¼', 2.35], ['1st ½', 2.6], ['1st ¾', 2.85],
  ['2nd', 3.1], ['2nd ¼', 3.35], ['2nd ½', 3.6], ['2nd ¾', 3.85],
  ['3rd', 4.1], ['3rd ¼', 4.35], ['3rd ½', 4.6], ['3rd ¾', 4.85],
  ['4th', 5.1],
];

// Egg counts and damaged eggs per batch.
const EGG_LINES = [
  { label: 'Batch 14', short: 'B14', batch: 'Batch 14' },
  { label: 'Batch 34', short: 'B34', batch: 'Batch 34' },
];

// Home-use eggs → Revenue sheet at SRD 0.
const HOME_USE_ITEM = 'Eggs (home use)';
const HOME_USE_CUSTOMER = 'Home (own use)';

// Ticked cells → one row per cell in this sheet (Date, Time, Cell). Cage Map counts egg days per cell from it.
const EGG_CELLS_SHEET = 'Egg Cells';

// Daily Log columns (1-based). Formula columns are never overwritten.
const COL = { date: 1, start: 2, end: 3, batch: 5, feed: 6, container: 7, count: 8, amount: 9, unit: 10,
              water: 13, med: 14, dose: 15, diluted: 16, eggs: 17, damaged: 18, notes: 19, by: 20, review: 21, cell: 22,
              waste: 23 };
const WIDTH = 24;
const FORMULA_COLS = [4, 11, 12, 24];

// ------------------------------------------------------------------ install / rebuild
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  let form;
  const existing = props.getProperty('FORM_ID');
  if (existing) {
    form = FormApp.openById(existing);
  } else {
    form = FormApp.create('Poulty — round');
    props.setProperty('FORM_ID', form.getId());
  }
  buildItems_(form, ss);
  if (!existing) form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'onRoundSubmit')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onRoundSubmit').forSpreadsheet(ss).onFormSubmit().create();

  const url = form.getPublishedUrl();
  const st = ss.getSheetByName('Settings');
  if (st) {
    st.getRange('T1').setValue('Round form (phone)');
    st.getRange('T2').setValue(url);
  }
  Logger.log('Round form: ' + url);
}

function rebuildForm() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const id = PropertiesService.getScriptProperties().getProperty('FORM_ID');
  if (!id) return setup();
  buildItems_(FormApp.openById(id), ss);
  Logger.log('Form rebuilt.');
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Poulty')
    .addItem('Show round form link', 'showFormLink')
    .addItem('Put the Daily Log in date order', 'sortDailyLog')
    .addItem('Process AppSheet rounds now', 'processRounds')
    .addItem('Rebuild round form (after editing the script)', 'rebuildForm')
    .addToUi();
}

function showFormLink() {
  const id = PropertiesService.getScriptProperties().getProperty('FORM_ID');
  const ui = SpreadsheetApp.getUi();
  ui.alert(id ? FormApp.openById(id).getPublishedUrl() : 'Run setup first (Extensions → Apps Script → setup).');
}

function buildItems_(form, ss) {
  form.getItems().forEach(it => form.deleteItem(it));
  form.setTitle('Poulty — round')
      .setDescription('One form per round. Leave empty what was not done. Date and time: empty = now.')
      .setConfirmationMessage('Saved in the Daily Log ✓')
      .setShowLinkToRespondAgain(true);

  const feeds = listFrom_(ss, 'FeedTypes');
  const meds = ['(none)'].concat(listFrom_(ss, 'MedList').filter(m => m !== 'Other'));

  form.addDateItem().setTitle('Date (empty = today)');
  form.addTimeItem().setTitle('Start time');
  form.addTimeItem().setTitle('End time');

  FEED_LINES.forEach(l => {
    form.addSectionHeaderItem().setTitle('Feed — ' + l.label);
    form.addListItem().setTitle(l.label + ': feed').setChoiceValues(feeds);
    form.addListItem().setTitle(l.label + ': scoop').setChoiceValues(Object.keys(SCOOPS));
    form.addTextItem().setTitle(l.label + ': how many').setValidation(numberRule_())
        .setHelpText('Number of scoops. With "Exact ml": the ml.');
  });

  WATER_LINES.forEach(l => {
    form.addSectionHeaderItem().setTitle('Water — ' + l.label);
    if (l.tanks) {
      const levels = tankTable_(ss).map(t => t[0]);
      l.tanks.forEach(t => {
        form.addListItem().setTitle(t + ': level before').setChoiceValues(levels)
            .setHelpText('Drained or dry = empty. Leave both empty if this tank was not filled.');
        form.addListItem().setTitle(t + ': level after').setChoiceValues(levels);
      });
    }
    form.addTextItem().setTitle(l.label + ': water added (L)').setValidation(numberRule_())
        .setHelpText(l.tanks ? 'Only when measured exactly (e.g. 3 L from the karaf). Empty = calculated from the tank levels.' : '');
    form.addListItem().setTitle(l.label + ': medicine').setChoiceValues(meds);
    form.addTextItem().setTitle(l.label + ': dose').setHelpText('e.g. ½ tsp per tank');
  });

  form.addSectionHeaderItem().setTitle('Eggs');
  EGG_LINES.forEach(l => form.addTextItem().setTitle('Eggs — ' + l.label).setValidation(numberRule_()));
  EGG_LINES.forEach(l => form.addTextItem().setTitle('Damaged — ' + l.label).setValidation(numberRule_())
      .setHelpText('Cracked, dented, thin shell or lost (not for sale). Not included in the egg counts above.'));
  const cells = listFrom_(ss, 'CageCells');
  if (cells.length) {
    form.addCheckboxItem().setTitle('Cells with eggs').setChoiceValues(cells)
        .setHelpText('Tick every cell where eggs were found this round.');
  }
  form.addTextItem().setTitle('Eggs taken for home use').setValidation(numberRule_())
      .setHelpText('Goes to Revenue at SRD 0, so the egg stock stays right.');

  form.addSectionHeaderItem().setTitle('Feed thrown away');
  FEED_LINES.filter(l => !l.noWaste)
    .forEach(l => form.addTextItem().setTitle(l.label + ': thrown away (L)').setValidation(numberRule_()));
  form.addTextItem().setTitle('Why thrown away').setHelpText('e.g. mouldy, wet, mites');

  form.addSectionHeaderItem().setTitle('Other');
  form.addParagraphTextItem().setTitle('Notes');
}

function numberRule_() {
  return FormApp.createTextValidation().requireNumber().setHelpText('Number only, e.g. 4 or 6.5').build();
}

function listFrom_(ss, rangeName) {
  const r = ss.getRangeByName(rangeName);
  return r ? r.getValues().map(x => String(x[0]).trim()).filter(String) : [];
}

// ------------------------------------------------------------------ on submit → Daily Log rows
function onRoundSubmit(e) {
  const ss = e.source || SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  const sh = e.range.getSheet();
  const lastCol = sh.getLastColumn();
  const headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  const row = e.range.getRow();
  const vals = sh.getRange(row, 1, 1, lastCol).getValues()[0];
  const disp = sh.getRange(row, 1, 1, lastCol).getDisplayValues()[0];
  // newest column wins after a rebuild; the sheet may add " 2", " 3" to repeated question titles
  const idx = t => {
    for (let i = headers.length - 1; i >= 0; i--) {
      const h = headers[i].trim();
      if (h === t || h.replace(/ \d+$/, '') === t) return i;
    }
    return -1;
  };
  const get = t => (idx(t) < 0 ? '' : vals[idx(t)]);
  const getDisp = t => (idx(t) < 0 ? '' : disp[idx(t)]);
  const lock = LockService.getScriptLock();
  lock.waitLock(60000);
  try {
    processRound_(ss, get, getDisp, vals[0], 'From the round form');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

// One round → Daily Log rows, Egg Cells rows and a home-use Revenue row.
// get(title) / getDisp(title) return the answer to a form question title; timestamp = when it was sent.
function processRound_(ss, get, getDisp, timestamp, source) {
  const tz = ss.getSpreadsheetTimeZone();
  const when = get('Date (empty = today)') || timestamp;
  const date = Utilities.parseDate(Utilities.formatDate(new Date(when), tz, 'yyyy-MM-dd'), tz, 'yyyy-MM-dd');
  const nowTime = Utilities.formatDate(new Date(timestamp), tz, 'HH:mm');
  const start = toHHMM_(getDisp('Start time')) || nowTime;
  const end = toHHMM_(getDisp('End time'));

  const rows = [];
  FEED_LINES.forEach(l => {
    const n = num_(get(l.label + ': how many'));
    if (n <= 0) return;
    const s = SCOOPS[get(l.label + ': scoop')] || { container: 'Other', ml: 0 };
    // more than 30 scoops in one round is almost surely ml typed with a scoop picked → book as exact ml
    const asMl = !!s.ml && n > 30;
    const exact = !s.ml || asMl;
    rows.push({ batch: l.batch, cell: l.cell, feed: get(l.label + ': feed'), container: exact ? 'Other' : s.container,
                count: exact ? 1 : n, amount: exact ? n : s.ml, unit: 'ml',
                review: asMl ? n + ' scoops of ' + s.ml + ' ml looked like ml; booked as ' + n + ' ml. Check.' : '' });
  });
  WATER_LINES.forEach(l => {
    let w = num_(get(l.label + ': water added (L)'));
    let levelNote = '';
    if (l.tanks) {
      const lit = {};
      tankTable_(ss).forEach(t => { lit[t[0]] = t[1]; });
      let calc = 0;
      const parts = [];
      l.tanks.forEach(t => {
        const after = String(get(t + ': level after') || '');
        if (!after) return;
        const before = String(get(t + ': level before') || '') || 'empty';
        const add = Math.max(0, (lit[after] || 0) - (lit[before] || 0));
        calc += add;
        parts.push(t.replace(' tank', '').toLowerCase() + ' ' + before + ' → ' + after);
      });
      if (parts.length) {
        calc = Math.round(calc * 10) / 10;
        levelNote = 'Tank levels: ' + parts.join(', ') + (w > 0 ? ' (measured ' + w + ' L)' : ' (≈ ' + calc + ' L from the tank table)');
        if (w <= 0) w = calc;
      }
    }
    let med = String(get(l.label + ': medicine') || '');
    if (med === '(none)') med = '';
    const dose = String(get(l.label + ': dose') || '');
    if (w <= 0 && !med) return;
    rows.push({ batch: l.batch, cell: l.cell, water: w > 0 ? w : '', med: med, dose: dose,
                diluted: med && w > 0 ? w + ' L water' : '', notes: levelNote });
  });
  const oldDamaged = num_(get('Eggs damaged / not for sale'));   // old single question (v1/v2 form)
  EGG_LINES.forEach((l, i) => {
    const n = num_(get('Eggs — ' + l.label));
    const d = num_(get('Damaged — ' + l.label)) + (i === 0 ? oldDamaged : 0);
    if (n <= 0 && d <= 0) return;
    rows.push({ batch: l.batch, eggs: n > 0 ? n : '', damaged: d > 0 ? d : '' });
  });
  const why = String(get('Why thrown away') || '').trim();
  FEED_LINES.filter(l => !l.noWaste).forEach(l => {
    const L = num_(get(l.label + ': thrown away (L)'));
    if (L <= 0) return;
    rows.push({ batch: l.batch, cell: l.cell, feed: get(l.label + ': feed') || l.defaultFeed, waste: L,
                notes: 'Thrown away' + (why ? ': ' + why : '') });
  });
  // old v1 free-text question, in case an old link is still open
  const thrownText = String(get('Feed thrown away') || '').trim();
  if (thrownText) rows.push({ batch: 'All / Shared', notes: 'Feed thrown away: ' + thrownText });
  const notes = String(get('Notes') || '').trim();
  if (notes) rows.push({ batch: 'All / Shared', notes: notes });

  const eggCells = String(get('Cells with eggs') || '').split(',').map(c => c.trim()).filter(String);
  if (eggCells.length) addEggCells_(ss, date, start, eggCells);

  const home = num_(get('Eggs taken for home use'));
  if (home > 0) addHomeUse_(ss, date, home, source);

  if (!rows.length) return;
  rows.forEach(r => { r.date = date; r.start = start; });
  if (end) rows[0].end = end;
  writeRows_(ss, rows);
  sortDailyLog_(ss);
}

function lastDataRow_(sh, col) {
  const v = sh.getRange(1, col, sh.getMaxRows(), 1).getValues();
  let last = v.length;
  while (last > 1 && v[last - 1][0] === '') last--;
  return last;
}

function writeRows_(ss, rows) {
  const sh = ss.getSheetByName(LOG_SHEET);
  const first = lastDataRow_(sh, COL.date) + 1;
  const n = rows.length;
  if (first + n - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), first + n - 1 - sh.getMaxRows() + 100);

  const target = sh.getRange(first, 1, n, WIDTH);
  const formulas = target.getFormulas();
  const out = rows.map((r, i) => {
    const v = new Array(WIDTH).fill('');
    Object.keys(COL).forEach(k => {
      if (k === 'by') return;
      if (r[k] !== undefined && r[k] !== null) v[COL[k] - 1] = r[k];
    });
    v[COL.by - 1] = LOGGED_BY;
    FORMULA_COLS.forEach(c => { v[c - 1] = formulas[i][c - 1] || ''; });
    return v;
  });
  target.setValues(out);

  // rows past the pre-filled area: copy the calculated columns from the row above
  FORMULA_COLS.forEach(c => {
    if (!formulas[0][c - 1] && first > 2) {
      sh.getRange(first - 1, c).copyTo(sh.getRange(first, c, n, 1));
    }
  });
  sh.getRange(first, COL.date, n, 1).setNumberFormat('yyyy-mm-dd');
  sh.getRange(first, COL.start, n, 2).setNumberFormat('hh:mm');
}

// Moves only the rows that are out of place (whole rows, so formulas stay with their row).
// Before FORM_START only the date order is enforced; from FORM_START on also the start time.
function sortDailyLog() { sortDailyLog_(SpreadsheetApp.getActiveSpreadsheet()); }

function sortDailyLog_(ss) {
  const sh = ss.getSheetByName(LOG_SHEET);
  const tz = ss.getSpreadsheetTimeZone();
  const last = lastDataRow_(sh, COL.date);
  if (last < 3) return 0;
  const n = last - 1;
  const dates = sh.getRange(2, COL.date, n, 1).getValues();
  const times = sh.getRange(2, COL.start, n, 1).getDisplayValues();
  let prevD = '';
  const lastT = {};
  const keys = dates.map((d, i) => {
    const ds = d[0] instanceof Date ? Utilities.formatDate(d[0], tz, 'yyyy-MM-dd') : prevD;
    prevD = ds;
    const t = toHHMM_(times[i][0]) || lastT[ds] || '';
    lastT[ds] = t;
    return { id: i, k: ds + ' ' + (ds >= FORM_START ? t : '') };
  });
  const sorted = keys.slice().sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.id - b.id));
  const cur = keys.map(x => x.id);
  let moves = 0;
  for (let i = 0; i < sorted.length; i++) {
    const j = cur.indexOf(sorted[i].id);
    if (j === i) continue;
    sh.moveRows(sh.getRange(2 + j, 1), 2 + i);   // j > i always
    cur.splice(i, 0, cur.splice(j, 1)[0]);
    moves++;
  }
  return moves;
}

// ------------------------------------------------------------------ AppSheet: Rounds + Lists sheets
const ROUNDS_SHEET = 'Rounds';
const LISTS_SHEET = 'Lists';

// form question title → column on the Rounds sheet (short names keep AppSheet simple)
function roundsMap_() {
  const m = { 'Date (empty = today)': 'Date', 'Start time': 'Start', 'End time': 'End' };
  FEED_LINES.forEach(l => {
    m[l.label + ': feed'] = l.short + ' Feed';
    m[l.label + ': scoop'] = l.short + ' Scoop';
    m[l.label + ': how many'] = l.short + ' Count';
  });
  WATER_LINES.forEach(l => {
    (l.tanks || []).forEach(t => {
      const n = t.replace(' tank', '');
      m[t + ': level before'] = n + ' Before';
      m[t + ': level after'] = n + ' After';
    });
    m[l.label + ': water added (L)'] = 'Water L';
    m[l.label + ': medicine'] = 'Medicine';
    m[l.label + ': dose'] = 'Dose';
  });
  EGG_LINES.forEach(l => { m['Eggs — ' + l.label] = 'Eggs ' + l.short; });
  EGG_LINES.forEach(l => { m['Damaged — ' + l.label] = 'Damaged ' + l.short; });
  m['Cells with eggs'] = 'Egg Cells';
  m['Eggs taken for home use'] = 'Home Use';
  FEED_LINES.filter(l => !l.noWaste).forEach(l => { m[l.label + ': thrown away (L)'] = l.short + ' Waste L'; });
  m['Why thrown away'] = 'Waste Why';
  m['Notes'] = 'Notes';
  return m;
}

function roundsHeaders_() {
  const m = roundsMap_();
  return ['ID', 'Submitted'].concat(Object.keys(m).map(k => m[k])).concat(['Processed']);
}

// Adds columns that are not on the sheet yet, to the right of the existing ones. Existing columns stay where they are.
function addMissingColumns_(sh, headers) {
  const n = sh.getLastColumn();
  const have = n ? sh.getRange(1, 1, 1, n).getValues()[0].map(h => String(h).trim()) : [];
  const missing = headers.filter(h => have.indexOf(h) < 0);
  if (!missing.length) return;
  const need = n + missing.length;
  if (need > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
  sh.getRange(1, n + 1, 1, missing.length).setValues([missing])
    .setFontWeight('bold').setBackground('#38761D').setFontColor('#FFFFFF');
}

function setupRounds() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const headers = roundsHeaders_();

  let rs = ss.getSheetByName(ROUNDS_SHEET);
  if (!rs) rs = ss.insertSheet(ROUNDS_SHEET);
  addMissingColumns_(rs, headers);
  const all = rs.getRange(1, 1, 1, rs.getLastColumn()).getValues()[0].map(String);
  rs.getRange(1, 1, 1, all.length).setFontWeight('bold').setBackground('#38761D').setFontColor('#FFFFFF');
  rs.setFrozenRows(1);
  const fmt = (h, f) => { const i = all.indexOf(h); if (i >= 0) rs.getRange(2, i + 1, rs.getMaxRows() - 1, 1).setNumberFormat(f); };
  fmt('Date', 'yyyy-mm-dd'); fmt('Start', 'hh:mm'); fmt('End', 'hh:mm'); fmt('Submitted', 'yyyy-mm-dd hh:mm');

  tankTable_(ss);   // makes sure TankLevels exists
  let ls = ss.getSheetByName(LISTS_SHEET);
  if (!ls) ls = ss.insertSheet(LISTS_SHEET);
  ls.clear();
  ls.getRange('A1:E1').setValues([['Feed Types', 'Scoops', 'Medicines', 'Tank Levels', 'Cells']])
    .setFontWeight('bold').setBackground('#38761D').setFontColor('#FFFFFF');
  ls.getRange('A2').setFormula('=FILTER(FeedTypes,FeedTypes<>"")');
  const sc = Object.keys(SCOOPS);
  ls.getRange(2, 2, sc.length, 1).setValues(sc.map(x => [x]));
  ls.getRange('C2').setFormula('=FILTER(MedList,MedList<>"",MedList<>"Other")');
  ls.getRange('D2').setFormula('=FILTER(TankLevels,TankLevels<>"")');
  ls.getRange('E2').setFormula('=FILTER(CageCells,CageCells<>"")');
  ls.setFrozenRows(1);

  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'processRounds')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('processRounds').timeBased().everyMinutes(5).create();
  Logger.log('Rounds sheet: ' + all.length + ' columns. Lists sheet ready. processRounds runs every 5 minutes.');
}

// New rows on Rounds (Processed empty) → Daily Log. Runs every 5 minutes and from the Poulty menu.
function processRounds() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rs = ss.getSheetByName(ROUNDS_SHEET);
  if (!rs || rs.getLastRow() < 2) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;   // busy: next run picks it up
  try {
    const lastCol = rs.getLastColumn();
    const n = rs.getLastRow() - 1;
    const headers = rs.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim());
    const vals = rs.getRange(2, 1, n, lastCol).getValues();
    const disp = rs.getRange(2, 1, n, lastCol).getDisplayValues();
    const col = h => headers.indexOf(h);
    const pCol = col('Processed');
    const map = roundsMap_();
    const tz = ss.getSpreadsheetTimeZone();
    for (let i = 0; i < n; i++) {
      const v = vals[i];
      if (String(v[pCol]).trim() !== '') continue;
      if (v.every((x, j) => j === pCol || x === '' || headers[j] === 'ID' || headers[j] === 'Submitted')) continue;
      const get = t => { const c = col(map[t] || t); return c < 0 ? '' : v[c]; };
      const getDisp = t => { const c = col(map[t] || t); return c < 0 ? '' : disp[i][c]; };
      const ts = v[col('Submitted')] instanceof Date ? v[col('Submitted')] : new Date();
      let status;
      try {
        processRound_(ss, get, getDisp, ts, 'From the AppSheet app');
        status = 'Done ' + Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm');
      } catch (err) {
        status = 'ERROR: ' + err.message + ' (clear this cell to try again)';
      }
      rs.getRange(i + 2, pCol + 1).setValue(status);
    }
    SpreadsheetApp.flush();   // on the sheet before the next script may write
  } finally {
    lock.releaseLock();
  }
}

// ------------------------------------------------------------------ phone app API (web app)
// Setup: run `setupApp` once (logs the token), then Deploy → New deployment → Web app,
// Execute as: Me, Who has access: Anyone. The app sends the token with every call.
//   GET  <exec URL>?action=config&token=…   → lists and form layout (the app caches it for offline use)
//   POST <exec URL>  body {"token":"…","round":{"id":"uuid","submittedAt":"ISO","answers":{…}}}
//        answers keys = Rounds column names (see config.fields). Same id twice = stored once.
//   POST <exec URL>  body {"token":"…","entry":{…}}   → sales, purchases, owner money (see the AppMoney file)
function setupApp() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('APP_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '');
    props.setProperty('APP_TOKEN', token);
  }
  setupRounds();
  Logger.log('APP_TOKEN: ' + token);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function tokenOk_(t) {
  const want = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
  return !!want && t === want;
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (!tokenOk_(p.token)) return json_({ ok: false, error: 'bad token' });
  if ((p.action || 'config') !== 'config') return json_({ ok: false, error: 'unknown action' });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const meds = listFrom_(ss, 'MedList').filter(m => m !== 'Other');
  return json_({
    ok: true,
    version: Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm"),
    timeZone: ss.getSpreadsheetTimeZone(),
    feedLines: FEED_LINES.map(l => ({ short: l.short, label: l.label, batch: l.batch,
                                      defaultFeed: l.defaultFeed, waste: !l.noWaste, extra: !!l.extra })),
    scoops: Object.keys(SCOOPS).map(k => ({ label: k, ml: SCOOPS[k].ml })),   // ml 0 = exact ml typed
    feedTypes: listFrom_(ss, 'FeedTypes'),
    medicines: meds,
    tanks: (WATER_LINES[0].tanks || []).map(t => t.replace(' tank', '')),
    tankLevels: tankTable_(ss).map(t => ({ label: t[0], litres: t[1] })),
    eggLines: EGG_LINES.map(l => ({ short: l.short, label: l.label, batch: l.batch })),
    cells: listFrom_(ss, 'CageCells'),
    fields: roundsHeaders_().filter(h => ['ID', 'Submitted', 'Processed'].indexOf(h) < 0),
    money: moneyConfig_(ss),
  });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (!tokenOk_(body.token)) return json_({ ok: false, error: 'bad token' });
  if (body.entry) return json_(saveEntry_(body.entry));
  const r = body.round || {};
  if (!r.id) return json_({ ok: false, error: 'round.id missing' });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();
  let rs = ss.getSheetByName(ROUNDS_SHEET);
  if (!rs) { setupRounds(); rs = ss.getSheetByName(ROUNDS_SHEET); }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let row, pCol;
  try {
    addMissingColumns_(rs, roundsHeaders_());
    const headers = rs.getRange(1, 1, 1, rs.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const idCol = headers.indexOf('ID');
    pCol = headers.indexOf('Processed');
    const n = Math.max(rs.getLastRow() - 1, 0);
    const ids = n ? rs.getRange(2, idCol + 1, n, 1).getValues().map(x => String(x[0])) : [];
    const at = ids.indexOf(String(r.id));
    if (at >= 0) {
      return json_({ ok: true, id: r.id, duplicate: true, status: String(rs.getRange(at + 2, pCol + 1).getValue()) });
    }
    const a = r.answers || {};
    const out = headers.map(h => {
      if (h === 'ID') return String(r.id);
      if (h === 'Submitted') return r.submittedAt ? new Date(r.submittedAt) : new Date();
      if (h === 'Processed') return '';
      let v = a[h];
      if (v === undefined || v === null) return '';
      if (Array.isArray(v)) return v.join(', ');
      if (h === 'Date' && /^\d{4}-\d{2}-\d{2}$/.test(String(v))) return Utilities.parseDate(String(v), tz, 'yyyy-MM-dd');
      return v;
    });
    row = rs.getLastRow() + 1;
    rs.getRange(row, 1, 1, out.length).setValues([out]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  processRounds();
  return json_({ ok: true, id: r.id, status: String(rs.getRange(row, pCol + 1).getValue()) });
}

// ------------------------------------------------------------------ Revenue: home use
function addHomeUse_(ss, date, eggs, note) {
  const sh = ss.getSheetByName('Revenue');
  const r = Math.max(lastDataRow_(sh, 1), 7) + 1;
  sh.getRange(r, 1, 1, 6).setValues([[date, HOME_USE_ITEM, HOME_USE_CUSTOMER, 'All / Shared', eggs, 0]]);
  sh.getRange(r, 11).setValue(note || '');
  sh.getRange(r, 1).setNumberFormat('yyyy-mm-dd');
  [8, 9].forEach(c => {
    if (!sh.getRange(r, c).getFormula()) sh.getRange(r - 1, c).copyTo(sh.getRange(r, c));
  });
}

// ------------------------------------------------------------------ tank table (Settings V5:W22)
function tankTable_(ss) {
  let lv = ss.getRangeByName('TankLevels');
  let li = ss.getRangeByName('TankLitres');
  if (!lv || !li) {
    const st = ss.getSheetByName('Settings');
    st.getRange('V4').setValue('Water tanks: litres at each mark (provisional, from the 9 Dec test; correct after measuring 1 L at a time)');
    st.getRange('V5:W5').setValues([['Tank level', 'Litres']]).setFontWeight('bold');
    st.getRange(6, 22, TANK_TABLE.length, 2).setValues(TANK_TABLE).setBackground('#FFF2CC');
    st.getRange(6, 23, TANK_TABLE.length, 1).setNumberFormat('0.00');
    st.setColumnWidth(22, 110);
    ss.setNamedRange('TankLevels', st.getRange(6, 22, TANK_TABLE.length, 1));
    ss.setNamedRange('TankLitres', st.getRange(6, 23, TANK_TABLE.length, 1));
    lv = ss.getRangeByName('TankLevels');
    li = ss.getRangeByName('TankLitres');
  }
  const a = lv.getValues(), b = li.getValues();
  return a.map((r, i) => [String(r[0]).trim(), Number(b[i][0]) || 0]).filter(r => r[0]);
}

// ------------------------------------------------------------------ Egg Cells
function eggCellsSheet_(ss) {
  let sh = ss.getSheetByName(EGG_CELLS_SHEET);
  if (sh) return sh;
  sh = ss.insertSheet(EGG_CELLS_SHEET);
  sh.getRange('A1:D1').setValues([['Date', 'Time', 'Cell', 'Note']])
    .setFontWeight('bold').setBackground('#38761D').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  sh.setColumnWidths(1, 3, 100);
  sh.setColumnWidth(4, 260);
  sh.getRange('A2:A').setNumberFormat('yyyy-mm-dd');
  sh.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(ss.getRangeByName('CageCells'), true).setAllowInvalid(false).build());
  return sh;
}

function addEggCells_(ss, date, time, cells, note) {
  const sh = eggCellsSheet_(ss);
  const r = lastDataRow_(sh, 1) + 1;
  sh.getRange(r, 1, cells.length, 4).setValues(cells.map(c => [date, time, c, note || '']));
  sh.getRange(r, 1, cells.length, 1).setNumberFormat('yyyy-mm-dd');
}

// ------------------------------------------------------------------ one-time update (6 Dec 2026)
function update6Dec() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('UPDATE_6DEC_DONE')) { Logger.log('Already done.'); return; }
  const tz = ss.getSpreadsheetTimeZone();
  const D = s => Utilities.parseDate(s, tz, 'yyyy-MM-dd');
  const log = [];

  // --- Daily Log -----------------------------------------------------------
  const dl = ss.getSheetByName(LOG_SHEET);
  dl.getRange('A1').setValue('Date');
  const maxR = dl.getMaxRows();

  // rows without a date get the date of the row above
  let last = lastDataRow_(dl, COL.date);
  const a = dl.getRange(2, 1, last - 1, 1).getValues();
  const body = dl.getRange(2, 5, last - 1, 15).getValues();   // E..S
  let filled = 0;
  for (let i = 1; i < a.length; i++) {
    if (a[i][0] === '' && body[i].some(x => x !== '') && a[i - 1][0] !== '') {
      a[i][0] = a[i - 1][0];
      dl.getRange(2 + i, 1).setValue(a[i][0]);
      filled++;
    }
  }
  log.push('Dates filled on ' + filled + ' rows');

  // "exact ml" rows: count = 1, amount = ml (the old form put the ml in the count)
  const gi = dl.getRange(2, 7, last - 1, 3).getValues();   // G, H, I
  let fixed = 0;
  gi.forEach((v, i) => {
    if (v[0] === 'Other' && Number(v[2]) === 1 && Number(v[1]) > 1000) {
      dl.getRange(2 + i, 8, 1, 2).setValues([[1, v[1]]]);
      fixed++;
    }
  });
  log.push('Exact-ml rows fixed: ' + fixed);

  // new columns W (thrown away, L) and X (thrown away, kg)
  if (String(dl.getRange('W1').getValue()) === '') {
    dl.getRange('V1').copyTo(dl.getRange('W1:X1'), { formatOnly: true });
    dl.getRange('W1:X1').setValues([['Thrown\nAway (L)', 'Thrown\nAway (kg)']]);
    dl.getRange(2, 13, maxR - 1, 1).copyTo(dl.getRange(2, 23, maxR - 1, 1), { formatOnly: true });
    dl.getRange(2, 12, maxR - 1, 1).copyTo(dl.getRange(2, 24, maxR - 1, 1), { formatOnly: true });
    dl.getRange(2, 24, maxR - 1, 1)
      .setFormulaR1C1('=IF(N(RC[-1])=0,"",ROUND(RC[-1]*SUMIFS(FeedDensity,FeedTypes,RC6),3))');
    dl.getRange(2, 23, maxR - 1, 1).setDataValidation(
      SpreadsheetApp.newDataValidation().requireNumberBetween(0, 200).setAllowInvalid(false).build());
    dl.setColumnWidth(23, 80);
    dl.setColumnWidth(24, 80);
  }

  // thrown-away feed that was only in notes so far
  writeRows_(ss, [
    { date: D('2026-11-28'), start: '07:45', batch: 'Batch 14', feed: 'Layer Feed (Orange Label)', waste: 2.2, notes: 'Thrown away: old, mouldy' },
    { date: D('2026-11-28'), start: '07:45', batch: 'Batch 34', feed: 'Chick Grower (Blue Label)', waste: 0.1, notes: 'Thrown away: old, mouldy' },
    { date: D('2026-12-03'), start: '17:49', batch: 'Batch 14', feed: 'Layer Feed (Orange Label)', waste: 3, notes: 'Thrown away: feeders cleaned out' },
    { date: D('2026-12-03'), start: '17:49', batch: 'Batch 34', feed: 'Chick Grower (Blue Label)', waste: 6, notes: 'Thrown away: very mouldy, mites' },
  ]);
  log.push('Rows moved into date order: ' + sortDailyLog_(ss));

  // --- Settings lists --------------------------------------------------------
  const st = ss.getSheetByName('Settings');
  addToList_(st, 'G', 6, 20, HOME_USE_ITEM, 'H', 0);       // eggs per unit 0 → not counted as eggs sold
  addToList_(st, 'G', 39, 78, HOME_USE_CUSTOMER);

  // --- Revenue: home use catch-up + egg stock ---------------------------------
  const rv = ss.getSheetByName('Revenue');
  const cutoff = D('2026-11-30').getTime();
  const dlLast = lastDataRow_(dl, COL.date);
  const q = dl.getRange(2, 1, dlLast - 1, 17).getValues();
  let collected = 0;
  q.forEach(r => { if (r[0] instanceof Date && r[0].getTime() <= cutoff) collected += Number(r[16]) || 0; });
  const rvLast = lastDataRow_(rv, 1);
  const rvv = rv.getRange(8, 1, Math.max(rvLast - 7, 1), 8).getValues();
  let sold = 0;
  rvv.forEach(r => { if (r[0] instanceof Date && r[0].getTime() <= cutoff) sold += Number(r[7]) || 0; });
  const home = collected - sold;
  if (home > 0) addHomeUse_(ss, D('2026-11-30'), home, 'Catch-up: eggs collected up to 30 Nov minus eggs sold');
  log.push('Home-use catch-up: ' + home + ' eggs');

  const cust = rv.getRange(8, 3, Math.max(lastDataRow_(rv, 1) - 7, 1), 1);
  cust.setValues(cust.getValues().map(r => [r[0] === 'oom Grayahm' ? 'oom Grayham' : r[0]]));
  kpi_(rv, 'G4:H5', 'L4:M5', 'Eggs for home use', '=SUMIFS(E8:E2004,B8:B2004,"' + HOME_USE_ITEM + '")', '0');
  kpi_(rv, 'G4:H5', 'N4:O5', 'Eggs on hand',
       '=SUM(\'Daily Log\'!Q2:Q)-SUM(H8:H2004)-L5', '0');
  rv.getRange('A2').setValue(rv.getRange('A2').getValue() +
       ' Eggs on hand = eggs collected − eggs sold − home use (damaged eggs are logged apart and not counted).');

  // --- Expenses: thrown-away feed -------------------------------------------
  const ex = ss.getSheetByName('Expenses');
  kpi_(ex, 'G4:H5', 'K4:L5', 'Feed thrown away (kg)', '=SUM(\'Daily Log\'!X2:X)', '0.0');
  kpi_(ex, 'G4:H5', 'M4:N5', 'Value thrown away (SRD)', '=IFERROR(K5*G5,0)', '#,##0');

  // --- Cage Map --------------------------------------------------------------
  const cm = ss.getSheetByName('Cage Map');
  const gridCells = [];
  [['B', 'C', 'D', 'E', 'G', 'H', 'I', 'J']].forEach(cols => {
    [8, 9, 10].forEach((row, t) => cols.forEach((c, k) => gridCells.push([c + row, 21 + t * 8 + k])));
  });
  gridCells.push(['B13', 45]);
  gridCells.forEach(([addr, r]) => {
    cm.getRange(addr).setFormula('=IF($A$' + r + '="","",$A$' + r + '&CHAR(10)&IF(N($C$' + r + ')=0,"empty",$B$' + r + '&" × "&$C$' + r + ')&CHAR(10)&"egg days 7d: "&N($I$' + r + '))');
  });
  const rules = [];
  gridCells.forEach(([addr, r]) => {
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=N($C$' + r + ')=0')
      .setBackground('#EEEEEE').setFontColor('#999999').setRanges([cm.getRange(addr)]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=N($I$' + r + ')>0')
      .setBackground('#D9EAD3').setFontColor('#274E13').setRanges([cm.getRange(addr)]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=N($C$' + r + ')>0')
      .setBackground('#FCE5CD').setFontColor('#783F04').setRanges([cm.getRange(addr)]).build());
  });
  cm.setConditionalFormatRules(rules);
  // old per-cell egg columns (G:I, from Daily Log cells) out; Description (J:K) to G:H;
  // new egg-day columns I:J from the 'Egg Cells' sheet (ticked in the round form)
  eggCellsSheet_(ss);
  addEggCells_(ss, D('2026-12-09'), '17:53', ['T1-R2', 'T1-R3', 'T2-R3', 'T2-L1'], 'From the notes of 9 Dec');
  cm.getRange('G20:I46').clear();
  cm.getRange('J20:K46').copyTo(cm.getRange('G20:H46'));
  const jk = cm.getRange('J20:K46');
  jk.breakApart();
  jk.clear();
  cm.getRange('D20').copyTo(cm.getRange('I20:J20'), { formatOnly: true });
  cm.getRange('I20:J20').setValues([['Egg days\n(7 days)', 'Egg days\n(30 days)']]);
  cm.getRange('D21:D45').copyTo(cm.getRange('I21:I45'), { formatOnly: true });
  cm.getRange('D21:D45').copyTo(cm.getRange('J21:J45'), { formatOnly: true });
  const eq = "'" + EGG_CELLS_SHEET + "'";
  cm.getRange('I21:I45').setFormulaR1C1('=IF(RC1="","",IFERROR(COUNTUNIQUEIFS(' + eq + '!C1,' + eq + '!C3,RC1,' + eq + '!C1,">"&(TODAY()-7)),0))')
    .setNumberFormat('0');
  cm.getRange('J21:J45').setFormulaR1C1('=IF(RC1="","",IFERROR(COUNTUNIQUEIFS(' + eq + '!C1,' + eq + '!C3,RC1,' + eq + '!C1,">"&(TODAY()-30)),0))')
    .setNumberFormat('0');
  cm.setColumnWidth(9, 85);
  cm.setColumnWidth(10, 85);
  cm.getRange('A2').setValue('Who sits where in the A-unit. Update the table below when birds move between cells; moving between cells is not a Flock Movement.');
  cm.getRange('A15').setValue('Green = eggs in the last 7 days   ·   Orange = birds, no eggs in 7 days   ·   Grey = empty   ·   Egg days come from "Cells with eggs" in the round form (Egg Cells sheet).   ·   A mixed cell: main batch in Batch, the mix in Notes.');
  cm.getRange('B45:E45').setValues([['', 0, D('2026-12-01'), 'Empty since 1 Dec 2026: the 2 non-layers went back into the A-unit']]);

  // --- Batches -----------------------------------------------------------------
  const bt = ss.getSheetByName('Batches');
  bt.getRange('B7').setValue('Layers');
  bt.getRange('N7').setValue('Chick Grower since 6 Oct 2026. First egg 24 Nov 2026. Layer Feed mixed in from 7 Dec 2026.');
  bt.getRange('D6').setValue('A-unit (3 tiers × 4 slots × 2 sides), in pairs; the 2 non-layers back in the A-unit since 1 Dec 2026 (3 birds in one cell with a Batch 34 hen)');
  const ms = [
    ['2026-12-01', 'Batch 14', 'Housing', 'The 2 non-layers moved back into the A-unit', '3 birds in one cell, together with a single Batch 34 hen'],
    ['2026-12-02', 'Batch 14', 'Health', 'A former non-layer looks sleepy, still not laying', ''],
    ['2026-12-02', 'Batch 14', 'Laying', 'Thin-shelled egg (not sellable)', ''],
    ['2026-12-03', 'All / Shared', 'Feed', 'Feeders cleaned out: mouldy feed with mites thrown away', '3 L orange, 6 L blue'],
    ['2026-12-05', 'Batch 34', 'Laying', '3 eggs from Batch 34 in one day', 'One egg fell through the cage floor and broke'],
    ['2026-12-07', 'Batch 34', 'Feed', 'Layer Feed mixed in for the laying cells', 'T1-R2, T1-R3, T2-R3 (+ T2-R2); 2 × 330 ml blue + 4 × 180 ml orange'],
    ['2026-12-08', 'Batch 34', 'Laying', 'Thin-shelled egg from Batch 34', ''],
    ['2026-12-09', 'Batch 34', 'Laying', '4 eggs from Batch 34 in one day; batch set to Layers', 'Eggs from T1-R2, T1-R3, T2-R3 and T2-L1'],
  ];
  const btA = bt.getRange(1, 1, bt.getMaxRows(), 4).getValues();
  let hdr = -1;
  btA.forEach((r, i) => { if (i > 20 && r[0] === 'Date' && r[3] === 'Event') hdr = i + 1; });
  if (hdr > 0) {
    let r = hdr;
    while (r < btA.length && btA[r][0] !== '') r++;
    const out = ms.map(m => [D(m[0]), m[1], m[2], m[3], m[4]]);
    bt.getRange(r + 1, 1, out.length, 5).setValues(out);
    bt.getRange(r + 1, 1, out.length, 1).setNumberFormat('d mmm yyyy');
    log.push('Milestones added at row ' + (r + 1));
  }

  // --- time zone last (times in cells do not change) -------------------------
  ss.setSpreadsheetTimeZone('America/Paramaribo');
  log.push('Time zone: America/Paramaribo');

  props.setProperty('UPDATE_6DEC_DONE', '1');
  Logger.log(log.join('\n'));
}

function addToList_(sh, col, r0, r1, value, valCol, val) {
  const rng = sh.getRange(col + r0 + ':' + col + r1);
  const v = rng.getValues().map(x => String(x[0]).trim());
  if (v.indexOf(value) >= 0) return;
  const i = v.indexOf('');
  if (i < 0) return;
  sh.getRange(col + (r0 + i)).setValue(value);
  if (valCol) sh.getRange(valCol + (r0 + i)).setValue(val);
}

function kpi_(sh, fromA1, toA1, label, formula, fmt) {
  const from = sh.getRange(fromA1);
  const to = sh.getRange(toA1);
  from.copyTo(to, { formatOnly: true });
  const cols = to.getNumColumns();
  const lab = sh.getRange(to.getRow(), to.getColumn(), 1, cols);
  const val = sh.getRange(to.getRow() + 1, to.getColumn(), 1, cols);
  try { lab.merge(); val.merge(); } catch (e) {}
  lab.getCell(1, 1).setValue(label);
  val.getCell(1, 1).setFormula(formula).setNumberFormat(fmt);
  for (let c = 0; c < cols; c++) sh.setColumnWidth(to.getColumn() + c, 90);
}

// ------------------------------------------------------------------ one-time fix: water 9–10 Dec
// Fills Water (L) on the note rows that describe a tank fill, using the provisional tank table.
// Only touches rows whose Water (L) is still empty, so running it twice changes nothing.
function fixWater9and10Dec() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(LOG_SHEET);
  const last = lastDataRow_(sh, COL.date);
  const notes = sh.getRange(2, COL.notes, last - 1, 1).getValues();
  const water = sh.getRange(2, COL.water, last - 1, 1).getValues();
  const fixes = [
    { text: 'lazy to do it now', litres: 9.9,
      add: 'Water ≈ 9.9 L from the tank table (top empty → 2nd ¾, middle ½ to 1st → 3rd ¾, bottom 1st ¾ → 4th).' },
    { text: 'Noticed top water tank was empty', litres: 3, add: '' },
    { text: 'Forgot to include that I filled tanks', litres: 12.3,
      add: 'Water ≈ 12.3 L from the tank table (all drained, then 2nd ½ / 3rd / 3rd ½).' },
  ];
  const log = [];
  fixes.forEach(f => {
    const i = notes.findIndex(n => String(n[0]).indexOf(f.text) >= 0);
    if (i < 0) { log.push('Not found: ' + f.text); return; }
    if (water[i][0] !== '') { log.push('Row ' + (i + 2) + ' already has water, left as is'); return; }
    sh.getRange(i + 2, COL.water).setValue(f.litres);
    if (f.add) sh.getRange(i + 2, COL.notes).setValue(String(notes[i][0]).trim() + '\n\n' + f.add);
    log.push('Row ' + (i + 2) + ': ' + f.litres + ' L');
  });
  Logger.log(log.join('\n'));
}

// ------------------------------------------------------------------ one-time fix (12 Dec 2026)
// Damaged eggs that came from Batch 34 but were booked on Batch 14 (5, 8 and 11 Dec), the 12 Dec home-use
// row (the dented egg of 11 Dec was already logged as damaged), and the customer name "Oom Grayham".
function fix12Dec() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('FIX_12DEC_DONE')) { Logger.log('Already done.'); return; }
  const tz = ss.getSpreadsheetTimeZone();
  const sh = ss.getSheetByName(LOG_SHEET);
  const last = lastDataRow_(sh, COL.date);
  const n = last - 1;
  const v = sh.getRange(2, 1, n, WIDTH).getValues();
  const t = sh.getRange(2, COL.start, n, 1).getDisplayValues();
  const log = [];
  const rowsAt = (d, hhmm) => v.map((r, i) => i).filter(i =>
    v[i][0] instanceof Date && Utilities.formatDate(v[i][0], tz, 'yyyy-MM-dd') === d && toHHMM_(t[i][0]) === hhmm);
  const at = (i, c) => v[i][c - 1];

  // 5 Dec 09:52: damaged-only row (Batch 34 egg through the cage floor) → Batch 34
  rowsAt('2026-12-05', '09:52').forEach(i => {
    if (at(i, COL.batch) === 'Batch 14' && at(i, COL.eggs) === '' && Number(at(i, COL.damaged)) > 0) {
      sh.getRange(i + 2, COL.batch).setValue('Batch 34');
      log.push('Row ' + (i + 2) + ': damaged egg 5 Dec → Batch 34');
    }
  });
  // 8 Dec 17:46 and 11 Dec 17:29: move 1 damaged egg from the Batch 14 egg row to the Batch 34 egg row
  [['2026-12-08', '17:46'], ['2026-12-11', '17:29']].forEach(([d, hhmm]) => {
    const rs = rowsAt(d, hhmm);
    const b14 = rs.find(i => at(i, COL.batch) === 'Batch 14' && Number(at(i, COL.damaged)) > 0);
    const b34 = rs.find(i => at(i, COL.batch) === 'Batch 34' && at(i, COL.eggs) !== '');
    if (b14 === undefined || b34 === undefined) { log.push('Not found: ' + d + ' ' + hhmm); return; }
    const left = Number(at(b14, COL.damaged)) - 1;
    sh.getRange(b14 + 2, COL.damaged).setValue(left > 0 ? left : '');
    sh.getRange(b34 + 2, COL.damaged).setValue((Number(at(b34, COL.damaged)) || 0) + 1);
    log.push(d + ': damaged egg moved from row ' + (b14 + 2) + ' to row ' + (b34 + 2));
  });

  // Revenue: 12 Dec home use 2 → 1; "Oom Grayham" → "oom Grayham"
  const rv = ss.getSheetByName('Revenue');
  const rl = lastDataRow_(rv, 1);
  const rvv = rv.getRange(8, 1, rl - 7, 11).getValues();
  rvv.forEach((r, i) => {
    const row = i + 8;
    if (r[0] instanceof Date && Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') === '2026-12-12' &&
        r[1] === HOME_USE_ITEM && Number(r[4]) === 2) {
      rv.getRange(row, 5).setValue(1);
      rv.getRange(row, 11).setValue(String(r[10] || '') + ' (was 2; the dented egg of 11 Dec is already counted as damaged)');
      log.push('Revenue row ' + row + ': home use 2 → 1');
    }
    if (r[2] === 'Oom Grayham') rv.getRange(row, 3).setValue('oom Grayham');
  });

  props.setProperty('FIX_12DEC_DONE', '1');
  Logger.log(log.join('\n'));
}

// ------------------------------------------------------------------ one-time fix (14 Dec 2026)
// 13 Dec 08:00: "600" was typed with the 180 ml can picked (= 108 L). It was 6 × 180 ml (Kenny, 14 Dec).
// Cage Map: the laying Batch 14 hen from T3-L3 moved back to T1-L2 on 14 Dec (pairs everywhere again).
function fix14Dec() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('FIX_14DEC_DONE')) { Logger.log('Already done.'); return; }
  const tz = ss.getSpreadsheetTimeZone();
  const log = [];

  const sh = ss.getSheetByName(LOG_SHEET);
  const last = lastDataRow_(sh, COL.date);
  const v = sh.getRange(2, 1, last - 1, WIDTH).getValues();
  v.forEach((r, i) => {
    if (r[0] instanceof Date && Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') === '2026-12-13' &&
        r[COL.batch - 1] === 'Batch 34' && Number(r[COL.count - 1]) === 600 && Number(r[COL.amount - 1]) === 180) {
      sh.getRange(i + 2, COL.count).setValue(6);
      log.push('Row ' + (i + 2) + ': 600 × 180 ml → 6 × 180 ml');
    }
  });

  const cm = ss.getSheetByName('Cage Map');
  const cells = cm.getRange('A21:A45').getValues().map(r => String(r[0]));
  const since = Utilities.parseDate('2026-12-14', tz, 'yyyy-MM-dd');
  const set = (cell, batch, birds, note) => {
    const i = cells.indexOf(cell);
    if (i < 0) { log.push('Cell not found: ' + cell); return; }
    cm.getRange(21 + i, 2, 1, 4).setValues([[batch, birds, since, note]]);
    log.push(cell + ': ' + birds + ' birds');
  };
  set('T1-L2', 'Batch 14', 2, 'Pair again since 14 Dec: its buddy (the laying Batch 14 hen) came back from T3-L3');
  set('T3-L3', 'All / Shared', 2, '1 × Batch 14 + 1 × Batch 34 since 14 Dec');

  props.setProperty('FIX_14DEC_DONE', '1');
  Logger.log(log.join('\n'));
}

// ------------------------------------------------------------------ helpers
function num_(x) {
  if (typeof x === 'number') return x;
  const f = parseFloat(String(x || '').replace(',', '.'));
  return isNaN(f) ? 0 : f;
}

function toHHMM_(s) {
  const m = String(s || '').match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
  if (!m) return '';
  let h = parseInt(m[1], 10);
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && h < 12) h += 12;
  if (ap === 'AM' && h === 12) h = 0;
  return ('0' + h).slice(-2) + ':' + m[2];
}
