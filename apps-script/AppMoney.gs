/**
 * Poulty: sales, purchases and owner money from the phone app.
 * Works together with Code.gs (doGet, doPost, listFrom_, num_) and the business money script (MONEY).
 *
 * After pasting: run `update29Dec` once, then deploy a new version of the same web app.
 *
 *   POST <exec URL>  body {"token":"…","entry":{"id":"uuid","type":"…","submittedAt":"ISO","data":{…}}}
 *     sale     date, item, customer, batch, quantity, srd, usd, paid, notes              → Revenue
 *     expense  date, category, item, supplier, batch, quantity, unit, srd, usd, notes, paidFrom → Expenses
 *     capex    date, category, item, supplier, batch, srd, usd, life, notes, paidFrom    → CapEx
 *     owner    date, movement, srd, usd, notes                                           → Owner Money
 *     paid     row, date, item, customer, quantity, srd, usd                             → Paid? = Yes on Revenue
 *
 * Every entry is first written to the sheet 'App Entries' with its ID. The same ID is never booked twice:
 * a Done entry is only answered again, and an entry that stopped halfway continues on its own row.
 */
const ENTRIES_SHEET = 'App Entries';
const ENTRIES_HEAD = ['ID', 'Submitted', 'Type', 'Data', 'Sheet', 'Row', 'Status'];
const ENTRY_COL = { id: 1, submitted: 2, type: 3, data: 4, sheet: 5, row: 6, status: 7 };

// blocks: [first column, field names]. Columns between the blocks are formulas and are never written.
const ENTRY_TYPES = {
  sale:    { sheet: 'Revenue', formulas: [8, 9],
             blocks: [[1, ['date', 'item', 'customer', 'batch', 'quantity', 'srd', 'usd']], [10, ['paid', 'notes']]] },
  expense: { sheet: 'Expenses', formulas: [],
             blocks: [[1, ['date', 'category', 'item', 'supplier', 'batch', 'quantity', 'unit', 'srd', 'usd', 'notes', 'paidFrom']]] },
  capex:   { sheet: 'CapEx', formulas: [9],
             blocks: [[1, ['date', 'category', 'item', 'supplier', 'batch', 'srd', 'usd', 'life']], [10, ['notes', 'paidFrom']]] },
  owner:   { sheet: 'Owner Money', formulas: [],
             blocks: [[1, ['date', 'movement', 'srd', 'usd', 'notes']]] },
};
const ENTRY_NUMBERS = ['quantity', 'srd', 'usd', 'life'];
const PAID_COL = 10;   // Revenue: Paid?

// ------------------------------------------------------------------ one-time update (29 Dec 2026)
// Safe to run again: only adds what is missing.
function update29Dec() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const log = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    log.push(addMaintenanceFeed_(ss));
    const rs = ss.getSheetByName(ROUNDS_SHEET);
    if (rs) { addMissingColumns_(rs, roundsHeaders_()); log.push('Rounds: ' + rs.getLastColumn() + ' columns'); }
    entriesSheet_(ss);
    log.push(ENTRIES_SHEET + ' sheet ready');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  Logger.log(log.join('\n'));
}

function addMaintenanceFeed_(ss) {
  const list = ss.getRangeByName('FeedTypes');
  const v = list.getValues().map(x => String(x[0]).trim());
  const at = v.findIndex(x => /maintenance|\bLMF\b/i.test(x));
  if (at >= 0) return 'Feed type already there: ' + v[at];
  const i = v.indexOf('');
  if (i < 0) return 'No empty row left in the feed type table';
  list.getSheet().getRange(list.getRow() + i, list.getColumn(), 1, 5).setValues([[
    'Layer Maintenance Feed (Red Label)', 'Red', 'Maintenance', 0.55,
    'Layer Maintenance Feed (LMF), Vitalo. A maintenance feed, not a laying feed. Density is a placeholder until measured.']]);
  return 'Feed type added: Layer Maintenance Feed (Red Label)';
}

// ------------------------------------------------------------------ config for the app
// Never lets a problem here stop the round form: the app then simply gets no money lists.
function moneyConfig_(ss) {
  try {
    return {
      revItems: listFrom_(ss, 'RevItems').filter(x => x !== HOME_USE_ITEM),   // home use goes through a round
      customers: listFrom_(ss, 'Customers'),
      expCats: listFrom_(ss, 'ExpCats'),
      capexCats: listFrom_(ss, 'CapexCats'),
      suppliers: listFrom_(ss, 'Suppliers'),
      batches: listFrom_(ss, 'BatchChoices'),
      units: listFrom_(ss, 'QtyUnits'),
      yesNo: listFrom_(ss, 'YesNo'),
      paidFrom: [MONEY.business, MONEY.own],
      movements: [MONEY.putIn, MONEY.takenOut],
      unpaid: unpaidSales_(ss),
    };
  } catch (err) {
    console.error(err);
    return null;
  }
}

function salesRows_(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  return moneyRows_(ss.getSheetByName('Revenue')).map((r, i) => ({
    row: MONEY.first + i, date: normCell_(r[0], tz), item: String(r[1]).trim(), customer: String(r[2]).trim(),
    quantity: num_(r[4]), srd: num_(r[5]), usd: num_(r[6]), paid: String(r[PAID_COL - 1]).trim(), notes: String(r[10]),
  }));
}

function unpaidSales_(ss) {
  return salesRows_(ss).filter(s => s.paid !== 'Yes' && (s.srd > 0 || s.usd > 0));
}

// ------------------------------------------------------------------ POST entry
function saveEntry_(entry) {
  const id = String(entry.id || '');
  const type = String(entry.type || '');
  if (!id) return { ok: false, error: 'entry.id missing' };
  if (type !== 'paid' && !ENTRY_TYPES[type]) return { ok: false, error: 'Unknown entry type: ' + type };

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const led = entriesSheet_(ss);
    let at = findEntry_(led, id);
    let duplicate = false;
    let job;
    if (at) {
      duplicate = true;
      const v = led.getRange(at, 1, 1, ENTRIES_HEAD.length).getValues()[0];
      const status = String(v[ENTRY_COL.status - 1]);
      if (/^Done/.test(status)) return answer_(ss, id, status, true);
      job = { type: String(v[ENTRY_COL.type - 1]), data: JSON.parse(v[ENTRY_COL.data - 1]), row: Number(v[ENTRY_COL.row - 1]) || 0, again: true };
    } else {
      const c = checkEntry_(ss, type, entry.data || {});
      if (c.error) return { ok: false, error: c.error };
      const row = type === 'paid' ? findSale_(ss, c.data).row : nextRow_(ss.getSheetByName(ENTRY_TYPES[type].sheet), type);
      job = { type: type, data: c.data, row: row, again: false };
      at = led.getLastRow() + 1;
      led.getRange(at, 1, 1, ENTRIES_HEAD.length).setValues([[
        id, entry.submittedAt ? new Date(entry.submittedAt) : new Date(), type, JSON.stringify(c.data),
        type === 'paid' ? 'Revenue' : ENTRY_TYPES[type].sheet, row, 'Started']]);
      SpreadsheetApp.flush();   // the ID is stored before any money is booked
    }

    let status;
    try {
      const row = job.type === 'paid' ? bookPaid_(ss, job) : bookRow_(ss, led, at, job);
      SpreadsheetApp.flush();
      status = 'Done ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm') +
               ', ' + (job.type === 'paid' ? 'Revenue' : ENTRY_TYPES[job.type].sheet) + ' row ' + row;
      led.getRange(at, ENTRY_COL.row).setValue(row);
    } catch (err) {
      status = 'ERROR: ' + err.message;
    }
    led.getRange(at, ENTRY_COL.status).setValue(status);
    SpreadsheetApp.flush();
    return answer_(ss, id, status, duplicate);
  } finally {
    lock.releaseLock();
  }
}

function answer_(ss, id, status, duplicate) {
  const out = { ok: true, id: id, status: status, duplicate: duplicate };
  try { out.unpaid = unpaidSales_(ss); } catch (err) { console.error(err); }
  return out;
}

// Checks an entry before anything is stored and returns clean data: { data } or { error }.
function checkEntry_(ss, type, d) {
  const out = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.date)) || String(d.date) < '2024-01-01') return { error: 'Date is missing or wrong' };
  out.date = String(d.date);
  for (const k of ENTRY_NUMBERS) {
    if (d[k] === undefined || d[k] === null || d[k] === '') { out[k] = ''; continue; }
    const n = Number(d[k]);
    if (!isFinite(n) || n < 0) return { error: k + ' is not a valid number' };
    out[k] = n;
  }
  const text = k => String(d[k] === undefined || d[k] === null ? '' : d[k]).trim();
  if (type === 'paid') {
    out.row = Number(d.row) || 0;
    out.item = text('item');
    out.customer = text('customer');
    if (!findSale_(ss, out)) return { error: 'This sale is not on the Revenue sheet any more. Refresh the lists.' };
    return { data: out };
  }

  // list: value has to be on the list. free: other text is fine too, as on the sheet.
  let error = '';
  const pick = (k, range, required, free) => {
    const v = text(k);
    out[k] = v;
    if (!v) { if (required) error = error || k + ' is missing'; return; }
    const list = Array.isArray(range) ? range : rawList_(ss, range);
    const hit = list.find(x => String(x).trim() === v);
    if (hit !== undefined) out[k] = hit;   // exactly as on the list, so the dropdown accepts it
    else if (!free) error = error || v + ' is not on the list for ' + k;
  };
  if (type === 'sale') {
    pick('item', 'RevItems', true);
    pick('customer', 'Customers', false, true);
    pick('batch', 'BatchChoices', true);
    pick('paid', 'YesNo', true);
    if (!(out.quantity > 0)) error = error || 'quantity is missing';
  } else if (type === 'owner') {
    pick('movement', [MONEY.putIn, MONEY.takenOut], true);
  } else {
    pick('category', type === 'capex' ? 'CapexCats' : 'ExpCats', true);
    pick('supplier', 'Suppliers', false, true);
    pick('batch', 'BatchChoices', true);
    pick('paidFrom', [MONEY.business, MONEY.own], true);
    if (type === 'expense') pick('unit', 'QtyUnits', false);
    out.item = text('item');
    if (!out.item) error = error || 'item is missing';
  }
  out.notes = text('notes');
  if (out.srd === '' && out.usd === '') error = error || 'amount is missing';
  if (type !== 'sale' && !(out.srd > 0) && !(out.usd > 0)) error = error || 'amount is missing';
  return error ? { error: error } : { data: out };
}

// ------------------------------------------------------------------ booking
function bookRow_(ss, led, at, job) {
  const t = ENTRY_TYPES[job.type];
  const sh = ss.getSheetByName(t.sheet);
  const tz = ss.getSpreadsheetTimeZone();
  let row = job.row;
  if (job.again) {
    // stopped halfway last time: go on with the same row, unless something else is there now
    const now = row ? rowValues_(sh, t, row) : [];
    if (!now.some(x => x !== '')) {
      row = nextRow_(sh, job.type);
      led.getRange(at, ENTRY_COL.row).setValue(row);
      SpreadsheetApp.flush();
    } else {
      const want = t.blocks[0][1].map(k => normCell_(job.data[k], tz));
      const have = now.slice(0, want.length).map(x => normCell_(x, tz));
      if (want.join('|') !== have.join('|')) {
        throw new Error('stopped halfway, and row ' + row + ' on ' + t.sheet + ' now holds something else. Check that sheet: if the ' +
          'entry is there, type Done in the Status cell on ' + ENTRIES_SHEET + '; if not, clear the Row cell. Then check the status again.');
      }
    }
  }
  if (row > Math.min(MONEY.last, sh.getMaxRows())) throw new Error(t.sheet + ' is full (row ' + (row - 1) + ')');
  t.formulas.forEach(c => {
    if (!sh.getRange(row, c).getFormula() && row > MONEY.first) sh.getRange(row - 1, c).copyTo(sh.getRange(row, c));
  });
  t.blocks.forEach(b => {
    sh.getRange(row, b[0], 1, b[1].length).setValues([b[1].map(k => cellValue_(k, job.data[k], tz))]);
  });
  return row;
}

function bookPaid_(ss, job) {
  const s = findSale_(ss, job.data, job.again ? job.row : 0);
  if (!s) throw new Error('this sale is not on the Revenue sheet any more');
  if (s.paid !== 'Yes') ss.getSheetByName('Revenue').getRange(s.row, PAID_COL).setValue('Yes');
  return s.row;
}

// The sale on Revenue with the same date, item, customer, quantity and amounts, wherever its row is now.
// An unpaid one goes first; own = the row an earlier try worked on, which is then taken as it is.
function findSale_(ss, d, own) {
  const key = s => [s.date, s.item, s.customer, num_(s.quantity), num_(s.srd), num_(s.usd)].join('|');
  const same = salesRows_(ss).filter(s => key(s) === key(d));
  const mine = same.find(s => s.row === own);
  if (mine) return mine;
  const open = same.filter(s => s.paid !== 'Yes');
  return open.find(s => s.row === d.row) || open[0] || same.find(s => s.row === d.row) || same[0] || null;
}

// ------------------------------------------------------------------ helpers
function entriesSheet_(ss) {
  let sh = ss.getSheetByName(ENTRIES_SHEET);
  if (sh) return sh;
  sh = ss.insertSheet(ENTRIES_SHEET, ss.getSheets().length);
  sh.getRange(1, 1, 1, ENTRIES_HEAD.length).setValues([ENTRIES_HEAD])
    .setFontWeight('bold').setBackground('#38761D').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  sh.getRange('A2:A').setNumberFormat('@');
  sh.getRange('B2:B').setNumberFormat('yyyy-mm-dd hh:mm');
  sh.getRange('D2:D').setNumberFormat('@');
  return sh;
}

function findEntry_(led, id) {
  const n = led.getLastRow() - 1;
  if (n < 1) return 0;
  const i = led.getRange(2, ENTRY_COL.id, n, 1).getValues().findIndex(x => String(x[0]) === id);
  return i < 0 ? 0 : i + 2;
}

function moneyRows_(sh) {
  const rows = Math.min(MONEY.last, sh.getMaxRows()) - MONEY.first + 1;
  return sh.getRange(MONEY.first, 1, rows, Math.min(11, sh.getMaxColumns())).getValues();
}

function rowValues_(sh, t, row) {
  return t.blocks.reduce((all, b) => all.concat(sh.getRange(row, b[0], 1, b[1].length).getValues()[0]), []);
}

// First row below the last entry. Only typed columns count, because the formula columns are filled in far below it.
function nextRow_(sh, type) {
  const cols = ENTRY_TYPES[type].blocks.reduce((all, b) => all.concat(b[1].map((k, i) => b[0] - 1 + i)), []);
  const v = moneyRows_(sh);
  let last = v.length;
  while (last > 0 && cols.every(c => v[last - 1][c] === '')) last--;
  return MONEY.first + last;
}

function rawList_(ss, rangeName) {
  const r = ss.getRangeByName(rangeName);
  return r ? r.getValues().map(x => x[0]).filter(x => String(x).trim()) : [];
}

function cellValue_(k, v, tz) {
  if (k === 'date') return Utilities.parseDate(v, tz, 'yyyy-MM-dd');
  if (typeof v === 'string' && /^[=+]/.test(v)) return "'" + v;   // text, never a formula
  return v;
}

function normCell_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  return String(v === undefined || v === null ? '' : v).trim();
}
