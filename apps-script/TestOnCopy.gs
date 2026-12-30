/**
 * Only for a COPY of poultry_daily_log. Run `testOnCopy` and read the log: every line starts with PASS or FAIL.
 * Books a few test entries, each sent twice, and checks that they land once and that Owner Money adds up.
 * It refuses to run on the real sheet.
 */
const REAL_SHEET_ID = '1dYuug9DtiFoUYjBGlXBPTxCnELuX2GHusI18DAWFe5M';

function testOnCopy() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getId() === REAL_SHEET_ID) throw new Error('This is the real sheet. Run this only in a copy.');
  setupApp();
  update29Dec();

  const log = [];
  const check = (name, ok, more) => log.push((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || more === undefined ? '' : '  → ' + more));
  const token = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
  const post = body => JSON.parse(doPost({ postData: { contents: JSON.stringify(Object.assign({ token: token }, body)) } }).getContent());
  const config = () => JSON.parse(doGet({ parameter: { token: token, action: 'config' } }).getContent());
  const filled = name => moneyRows_(ss.getSheetByName(name)).filter(r => r[0] !== '').length;
  const balance = () => { SpreadsheetApp.flush(); return Number(ss.getSheetByName('Owner Money').getRange('H12').getValue()); };
  const today = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd');

  const cfg = config();
  check('red label feed is on the list', cfg.feedTypes.some(f => /Red Label/.test(f)), cfg.feedTypes.join(', '));
  check('both batches start with the orange label', cfg.feedLines.filter(l => !l.extra).every(l => /Orange/.test(l.defaultFeed)));
  check('each batch has one optional second feed', cfg.feedLines.filter(l => l.extra).length === 2);
  check('money lists are there', !!cfg.money && cfg.money.expCats.length > 0);

  const lmf = cfg.feedTypes.find(f => /Red Label/.test(f));
  const dl = ss.getSheetByName(LOG_SHEET);
  const rowsBefore = lastDataRow_(dl, COL.date);
  const round = { id: Utilities.getUuid(), submittedAt: new Date().toISOString(), answers: {
    Date: today, Start: '08:00', 'B14 Feed': 'Layer Feed (Orange Label)', 'B14 Scoop': '330 ml (cup, full)', 'B14 Count': 2,
    'B14 2nd Feed': lmf, 'B14 2nd Scoop': '180 ml can', 'B14 2nd Count': 1 } };
  const r1 = post({ round: round }), r2 = post({ round: round });
  check('round with a second feed for Batch 14', /^Done/.test(r1.status), r1.status || r1.error);
  check('the same round again is ignored', r2.duplicate === true);
  check('two rows in the Daily Log', lastDataRow_(dl, COL.date) === rowsBefore + 2);

  const start = balance();
  const batch = cfg.money.batches[0];
  const entries = [
    ['sale', 'Revenue', { date: today, item: 'Eggs', customer: 'Test', batch: batch, quantity: 10, srd: 100, paid: 'Yes', notes: 'TEST' }],
    ['sale', 'Revenue', { date: today, item: 'Eggs', customer: 'Test unpaid', batch: batch, quantity: 5, srd: 50, paid: 'No', notes: 'TEST' }],
    ['expense', 'Expenses', { date: today, category: 'Feed', item: 'TEST', batch: batch, quantity: 1, unit: 'kg', srd: 40, paidFrom: 'Business' }],
    ['expense', 'Expenses', { date: today, category: 'Feed', item: 'TEST', batch: batch, srd: 30, paidFrom: 'Own pocket' }],
    ['capex', 'CapEx', { date: today, category: 'Tools', item: 'TEST', batch: batch, srd: 20, life: 2, paidFrom: 'Business' }],
    ['owner', 'Owner Money', { date: today, movement: 'Put in', srd: 10, notes: 'TEST' }],
    ['owner', 'Owner Money', { date: today, movement: 'Taken out', srd: 5, notes: 'TEST' }],
  ];
  entries.forEach(([type, sheet, data]) => {
    const before = filled(sheet);
    const entry = { id: Utilities.getUuid(), type: type, submittedAt: new Date().toISOString(), data: data };
    const a = post({ entry: entry }), b = post({ entry: entry });
    check(type + ' on ' + sheet + ', sent twice, booked once', /^Done/.test(a.status) && b.duplicate && filled(sheet) === before + 1, a.status || a.error);
  });
  check('Owner Money after the entries', Math.abs(balance() - (start + 100 - 40 - 20 + 10 - 5)) < 0.005, balance() + ', was ' + start);

  const open = config().money.unpaid.find(s => s.customer === 'Test unpaid');
  check('unpaid sale is on the open list', !!open);
  if (open) {
    const p = post({ entry: { id: Utilities.getUuid(), type: 'paid', submittedAt: new Date().toISOString(), data: open } });
    check('marked as paid', /^Done/.test(p.status) && !p.unpaid.some(s => s.customer === 'Test unpaid'), p.status || p.error);
    check('Owner Money after that', Math.abs(balance() - (start + 95)) < 0.005, balance() + ', was ' + start);
  }
  const sale = nextRow_(ss.getSheetByName('Revenue'), 'sale') - 1;
  check('formula columns on Revenue are intact', ss.getSheetByName('Revenue').getRange(sale, 8, 1, 2).getFormulas()[0].every(f => f !== ''));

  const failed = log.filter(l => l.indexOf('FAIL') === 0).length;
  log.push(failed ? failed + ' FAILED' : 'ALL PASSED');
  Logger.log(log.join('\n'));
}
