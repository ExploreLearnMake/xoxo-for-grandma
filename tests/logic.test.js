// Run with: node --test tests/  (from the xoxo-for-grandma folder)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'Logic.gs'), 'utf8');
const ctx = { module: { exports: {} } };
vm.runInNewContext(src, ctx);
const X = ctx.module.exports;

test('weeks run Monday to Sunday', () => {
  assert.equal(X.dayOfWeek('2026-12-20'), 0); // Sunday
  assert.equal(X.mondayOf('2026-12-20'), '2026-12-14');
  assert.equal(X.mondayOf('2026-12-14'), '2026-12-14');
  assert.equal(X.sundayOf('2026-12-14'), '2026-12-20');
  assert.equal(X.mondayOf('2026-12-26'), '2026-12-21'); // Christmas Saturday
  assert.equal(X.sundayOf('2026-12-31'), '2027-01-03'); // across the year
  assert.deepEqual(Array.from(X.weekMondays('2026-12-16', 3)), ['2026-12-14', '2026-12-21', '2026-12-28']);
  assert.equal(X.daysBetween('2026-12-14', '2026-12-21'), 7);
  assert.equal(X.addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(X.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(X.longDate('2026-12-20'), 'Sunday, December 20');
});

test('times read and print', () => {
  assert.equal(X.parseTime('4:00 PM'), 960);
  assert.equal(X.parseTime('4 pm'), 960);
  assert.equal(X.parseTime('16:00'), 960);
  assert.equal(X.parseTime('12:30 AM'), 30);
  assert.equal(X.parseTime('12 PM'), 720);
  assert.equal(X.parseTime(0.6666666), 960);
  assert.equal(X.parseTime('25:00'), null);
  assert.equal(X.formatTime(960), '4:00 PM');
  assert.equal(X.formatTime(0), '12:00 AM');
  assert.equal(X.formatTime(735), '12:15 PM');
  // 4 PM Phoenix is 11 PM UTC
  assert.equal(X.phoenixDate('2026-12-20', 960).toISOString(), '2026-12-20T23:00:00.000Z');
  assert.equal(X.phoenixDate('2026-12-20', 1080).toISOString(), '2026-12-21T01:00:00.000Z');
});

test('sunset in Phoenix is about right', () => {
  // Published times: Dec 21 about 5:24 PM, Jun 21 about 7:42 PM, Mar 20 about 6:35 PM
  const near = (got, want, slack = 4) => assert.ok(Math.abs(got - want) <= slack, `${X.formatTime(got)} vs ${X.formatTime(want)}`);
  near(X.sunsetMinutes('2026-12-21'), 17 * 60 + 24);
  near(X.sunsetMinutes('2027-06-21'), 19 * 60 + 42);
  near(X.sunsetMinutes('2027-03-20'), 18 * 60 + 35);
});

test('ride nudge when she would drive home after dark', () => {
  // 4 PM for 2 hours ends 6 PM, after a December sunset
  assert.equal(X.rideNudge('2026-12-20', 960, 2, 'Grandma drives herself', 'sunset'), true);
  // 1 PM lunch ends at 3 PM, before sunset
  assert.equal(X.rideNudge('2026-12-20', 780, 2, 'Grandma drives herself', 'sunset'), false);
  // 4 PM in June ends 6 PM, before a 7:40 PM sunset
  assert.equal(X.rideNudge('2027-06-20', 960, 2, 'Grandma drives herself', 'sunset'), false);
  // someone already driving her: no nudge
  assert.equal(X.rideNudge('2026-12-20', 960, 2, 'driver', 'sunset'), false);
  // a fixed cut-off instead of sunset
  assert.equal(X.rideNudge('2027-06-20', 960, 2, 'Grandma drives herself', '5:00 PM'), true);
});

test('hug or kiss', () => {
  assert.equal(X.kindFor(['G1'], 'dinner'), 'hug');
  assert.equal(X.kindFor(['G1', 'G3'], 'dinner'), 'kiss');
  assert.equal(X.kindFor(['G4'], 'holiday meal'), 'kiss');
});

test('reminder schedule', () => {
  assert.deepEqual(Array.from(X.reminderDays('')), [7]);
  assert.deepEqual(Array.from(X.reminderDays('7, 3, 1')), [7, 3, 1]);
  assert.deepEqual(Array.from(X.reminderDays('none')), []);
  assert.deepEqual(Array.from(X.reminderDays(7)), [7]);
  assert.equal(X.reminderDue('2026-12-27', '2026-12-20', [7, 1]), true);
  assert.equal(X.reminderDue('2026-12-27', '2026-12-21', [7, 1]), false);
  assert.equal(X.reminderDue('2026-12-27', '2026-12-26', [7, 1]), true);
  // Grandma's card: from 3 days before, once, catching up for late claims
  assert.equal(X.grandmaCardDue('2026-12-27', '2026-12-23', 3, false), false);
  assert.equal(X.grandmaCardDue('2026-12-27', '2026-12-24', 3, false), true);
  assert.equal(X.grandmaCardDue('2026-12-27', '2026-12-26', 3, false), true);
  assert.equal(X.grandmaCardDue('2026-12-27', '2026-12-26', 3, true), false);
  assert.equal(X.grandmaCardDue('2026-12-27', '2026-12-28', 3, false), false);
  // rundown on the 25th; a 31st setting falls back to the month's last day
  assert.equal(X.rundownDue('2026-12-25', 25), true);
  assert.equal(X.rundownDue('2026-12-24', 25), false);
  assert.equal(X.rundownDue('2026-12-28', 25), true); // catches up after a missed day
  assert.equal(X.rundownDue('2027-02-28', 31), true);
});

test('backup Sunday planning', () => {
  const today = '2026-12-16';
  const mon = '2026-12-21', sun = '2026-12-27';
  // empty week: backup Sunday for the backup group
  let r = X.planWeek(mon, [], [], 'G2', today);
  assert.equal(r.want, 'backup'); assert.equal(r.createStatus, 'backup'); assert.equal(r.sunday, sun);
  // a claimed Wednesday removes an existing backup
  r = X.planWeek(mon, [
    { id: 'B', date: sun, status: 'backup' },
    { id: 'W', date: '2026-12-23', status: 'claimed' }], [], 'G2', today);
  assert.equal(r.want, null); assert.deepEqual(Array.from(r.removeIds), ['B']);
  // backup already there: keep it, create nothing
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup' }], [], 'G2', today);
  assert.equal(r.keepId, 'B'); assert.equal(r.createStatus, null); assert.equal(r.removeIds.length, 0);
  // Grandma away that Sunday: no backup
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup' }],
    [{ who: 'Grandma', start: '2026-12-26', end: '2026-12-28' }], 'G2', today);
  assert.equal(r.want, null); assert.deepEqual(Array.from(r.removeIds), ['B']);
  // backup group away: the Sunday turns open
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup' }],
    [{ who: 'G2', start: sun, end: sun }], 'G2', today);
  assert.equal(r.want, 'open'); assert.equal(r.convertId, 'B');
  // a cancelled dinner doesn't cover the week
  r = X.planWeek(mon, [{ id: 'C', date: '2026-12-23', status: 'cancelled' }], [], 'G2', today);
  assert.equal(r.want, 'backup');
  // a past week is left alone
  r = X.planWeek('2026-12-07', [], [], 'G2', today);
  assert.equal(r.skipped, true);
  // an open Sunday from a drop is a placeholder too: a claim elsewhere clears it
  r = X.planWeek(mon, [{ id: 'O', date: sun, status: 'open' }, { id: 'K', date: '2026-12-26', status: 'claimed' }], [], 'G2', today);
  assert.deepEqual(Array.from(r.removeIds), ['O']);
});

test('two backup groups share a Sunday', () => {
  const today = '2026-12-16', mon = '2026-12-21', sun = '2026-12-27';
  assert.deepEqual(Array.from(X.backupList('G2, G5')), ['G2', 'G5']);
  // both free: one backup Sunday for both groups (a kiss)
  let r = X.planWeek(mon, [], [], 'G2, G5', today);
  assert.equal(r.createStatus, 'backup'); assert.deepEqual(Array.from(r.backupHosts), ['G2', 'G5']);
  assert.equal(X.kindFor(r.backupHosts, 'dinner'), 'kiss');
  // one group away: the other keeps it as a hug
  r = X.planWeek(mon, [], [{ who: 'G5', start: sun, end: sun }], ['G2', 'G5'], today);
  assert.deepEqual(Array.from(r.backupHosts), ['G2']);
  assert.equal(X.kindFor(r.backupHosts, 'dinner'), 'hug');
  // both away: open
  r = X.planWeek(mon, [], [{ who: 'G5', start: sun, end: sun }, { who: 'G2', start: sun, end: sun }], 'G2, G5', today);
  assert.equal(r.createStatus, 'open');
  // already planned for both, then one adds busy dates: it shrinks to the other
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup', hosts: ['G2', 'G5'] }],
    [{ who: 'G2', start: sun, end: sun }], 'G2, G5', today);
  assert.equal(r.rehostId, 'B'); assert.deepEqual(Array.from(r.backupHosts), ['G5']);
  // a backup Sunday planned before the second group was added picks it up
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup', hosts: ['G2'] }], [], 'G2, G5', today);
  assert.equal(r.rehostId, 'B'); assert.deepEqual(Array.from(r.backupHosts), ['G2', 'G5']);
  // a group that left the backup Sunday isn't put back on it
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup', hosts: ['G5'], left: ['G2'] }], [], 'G2, G5', today);
  assert.equal(r.rehostId, null); assert.equal(r.convertId, null);
  // ...unless it joined again
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup', hosts: ['G2', 'G5'], left: ['G2'] }], [], 'G2, G5', today);
  assert.equal(r.rehostId, null);
  // an open Sunday turns back into a backup Sunday when a backup group is free again
  r = X.planWeek(mon, [{ id: 'O', date: sun, status: 'open', hosts: [] }], [], 'G2, G5', today);
  assert.equal(r.convertId, 'O'); assert.deepEqual(Array.from(r.backupHosts), ['G2', 'G5']);
  // ...but not for groups that both dropped it
  r = X.planWeek(mon, [{ id: 'O', date: sun, status: 'open', hosts: [], left: ['G2', 'G5'] }], [], 'G2, G5', today);
  assert.equal(r.want, 'open'); assert.equal(r.convertId, null);
  // the last one on it now away (and the other left it): open
  r = X.planWeek(mon, [{ id: 'B', date: sun, status: 'backup', hosts: ['G5'], left: ['G2'] }],
    [{ who: 'G5', start: sun, end: sun }], 'G2, G5', today);
  assert.equal(r.want, 'open'); assert.equal(r.convertId, 'B');
  // a dropped Sunday goes to both backups, or to the one who didn't drop it
  const sunday = { date: sun, type: 'dinner', status: 'claimed', hosts: ['G1'] };
  assert.deepEqual(Array.from(X.afterDrop(sunday, 'G1', [], 'G2, G5').hosts), ['G2', 'G5']);
  assert.deepEqual(Array.from(X.afterDrop({ ...sunday, hosts: ['G5'] }, 'G5', [], 'G2, G5').hosts), ['G2']);
  assert.equal(X.afterDrop({ ...sunday, hosts: ['G5'] }, 'G5', [{ who: 'G2', start: sun }], 'G2, G5').status, 'open');
});

test('dropping a day', () => {
  const sunday = { date: '2026-12-27', type: 'dinner', status: 'claimed', hosts: ['G1'] };
  assert.deepEqual(JSON.parse(JSON.stringify(X.afterDrop(sunday, 'G1', [], 'G2'))), { status: 'backup', hosts: ['G2'] });
  assert.equal(X.afterDrop(sunday, 'G1', [{ who: 'G2', start: '2026-12-27' }], 'G2').status, 'open');
  assert.equal(X.afterDrop({ ...sunday, hosts: ['G2'] }, 'G2', [], 'G2').status, 'open');
  const wed = { date: '2026-12-23', type: 'dinner', status: 'claimed', hosts: ['G1'] };
  assert.equal(X.afterDrop(wed, 'G1', [], 'G2').status, 'cancelled');
  // leaving a kiss keeps it for the other group
  const kiss = { date: '2026-12-23', type: 'dinner', status: 'claimed', hosts: ['G1', 'G3'] };
  assert.deepEqual(Array.from(X.afterDrop(kiss, 'G1', [], 'G2').hosts), ['G3']);
});

test('dietary notes show only for people coming', () => {
  const notes = [
    { person: 'Grandma', note: 'n1' },
    { person: 'Person A', note: 'n2' },
    { person: 'Person B', note: 'n3' }];
  const shown = X.notesForAttendees(notes, ['person a']).map(n => n.note);
  assert.deepEqual(shown, ['n1', 'n2']);
  assert.deepEqual(X.notesForAttendees(notes, []).map(n => n.note), ['n1']);
});

test("Grandma's card leaves out surprises and street addresses for homes", () => {
  const c = X.grandmaCard({
    date: '2026-12-20', startMin: 960, type: 'dinner', kind: 'hug',
    hostNames: ['Fay & Gus'], placeType: 'home', address: '123 Example St',
    meal: 'Lasagna', surprise: 'yes', ride: 'Grandma drives herself'
  });
  assert.equal(c.title, 'XOXO, Grandma! A hug is coming Sunday');
  assert.ok(c.lead.startsWith('Fay & Gus are bringing you a hug'));
  const text = JSON.stringify(c);
  assert.ok(!text.includes('123 Example St'));
  assert.ok(!text.includes('Lasagna'));
  assert.ok(!text.includes('ride'));
  const r = X.grandmaCard({
    date: '2026-12-22', startMin: 1080, type: 'dinner', kind: 'kiss',
    hostNames: ['Ada & Ben', 'Hal & Ivy'], placeType: 'restaurant',
    placeName: 'A Restaurant', address: '1 Main St', ride: 'driver', driver: 'Ada', pickupMin: 1050
  });
  assert.ok(r.lead.includes('Ada & Ben and Hal & Ivy are bringing you a kiss'));
  assert.ok(JSON.stringify(r).includes('Ada will pick you up at 5:30 PM'));
  assert.ok(r.mapUrl.startsWith('https://www.google.com/maps/search/'));
});

test('dietary notes carry a kind, and allergies come first', () => {
  assert.equal(X.noteKind('Allergy'), 'allergy');
  assert.equal(X.noteKind('avoids'), 'avoid');
  assert.equal(X.noteKind(''), 'preference');
  assert.equal(X.noteKind('something else'), 'preference');
  assert.equal(X.noteLabel('allergy'), '⚠️ Allergy');
  assert.equal(X.noteLabel('avoid'), '🚫 Avoids');
  const notes = [
    { person: 'Bea', note: 'x', kind: 'preference' },
    { person: 'Al', note: 'y', kind: 'avoid' },
    { person: 'Cy', note: 'z', kind: 'allergy' },
    { person: 'Grandma', note: 'w', kind: '' }
  ];
  assert.deepEqual(Array.from(X.sortNotes(notes).map(n => n.person)), ['Cy', 'Al', 'Bea', 'Grandma']);
  // Only people coming (plus Grandma) and still sorted
  assert.deepEqual(Array.from(X.notesForAttendees(notes, ['Bea', 'cy']).map(n => n.person)), ['Cy', 'Bea', 'Grandma']);
});

test('anniversary is an invitation theme', () => {
  assert.equal(X.themeFor('Anniversary', 'dinner').label, 'Anniversary');
  assert.equal(X.themeFor('anniversary', 'dinner').emoji, '💞');
});

test("Grandma's guest on her card", () => {
  const base = { date: '2026-12-27', startMin: 960, type: 'dinner', kind: 'hug', hostNames: ['Ada & Ben'], placeType: 'home' };
  assert.ok(!X.grandmaCard(base).lines.some(l => l.name === 'Bring a friend'));
  const c = X.grandmaCard({ ...base, guestName: 'Pat' });
  const line = c.lines.find(l => l.name === 'Bring a friend');
  assert.equal(line.value, 'Pat is welcome to come too. Just let Ada & Ben know.');
});

test('week outlook shows which Sundays could use someone', () => {
  const today = '2027-01-12'; // a Tuesday
  const entries = [
    { id: 'A', date: '2027-01-17', status: 'backup', hosts: ['G2', 'G5'] },
    { id: 'B', date: '2027-01-24', status: 'backup', hosts: ['G5'] },
    { id: 'C', date: '2027-01-29', status: 'claimed', hosts: ['G3'] },
    { id: 'D', date: '2027-01-31', status: 'backup', hosts: ['G5'] },
    { id: 'E', date: '2027-02-07', status: 'open', hosts: [] },
    { id: 'X', date: '2027-01-10', status: 'claimed', hosts: ['G1'] }, // last week
    { id: 'Z', date: '2027-01-15', status: 'cancelled', hosts: ['G4'] }
  ];
  const blackouts = [
    { who: 'G2', start: '2027-01-19', end: '2027-02-02' },
    { who: 'G2', start: '2027-02-07', end: '2027-02-07' },
    { who: 'G5', start: '2027-02-07', end: '2027-02-07' },
    { who: 'Grandma', start: '2027-02-14', end: '2027-02-14' }
  ];
  const w = X.weekOutlook(today, 5, entries, blackouts, 'G2, G5');
  assert.equal(w.length, 5);
  assert.equal(w[0].sunday, '2027-01-17');
  assert.deepEqual(Array.from(w[0].entryIds), ['A']); // the cancelled one is left out
  assert.equal(w[0].need, 'backup');
  assert.deepEqual(Array.from(w[0].backupsAway), []);
  assert.equal(w[1].need, 'backup'); // Jan 24: one backup group is away
  assert.deepEqual(Array.from(w[1].backupsAway), ['G2']);
  assert.deepEqual(Array.from(w[1].backupsFree), ['G5']);
  assert.equal(w[2].covered, true); // a Friday hug covers the week
  assert.equal(w[2].need, null);
  assert.deepEqual(Array.from(w[2].backupsAway), []);
  assert.equal(w[3].need, 'open'); // both backup groups away
  assert.deepEqual(Array.from(w[3].backupsAway), ['G2', 'G5']);
  assert.equal(w[4].grandmaAway, true);
  assert.equal(w[4].need, null);
});

test('move options skip the same week and Sundays a host is busy', () => {
  const weeks = [
    { monday: '2027-01-04', sunday: '2027-01-10', need: 'backup', backupsAway: [], backupsFree: ['G2', 'G5'] },
    { monday: '2027-01-11', sunday: '2027-01-17', need: null, backupsAway: [], backupsFree: [] },
    { monday: '2027-01-18', sunday: '2027-01-24', need: 'backup', backupsAway: ['G2'], backupsFree: ['G5'] },
    { monday: '2027-01-25', sunday: '2027-01-31', need: 'open', backupsAway: ['G2', 'G5'], backupsFree: [] },
    { monday: '2027-02-01', sunday: '2027-02-07', need: 'backup', backupsAway: [], backupsFree: ['G2', 'G5'] },
    { monday: '2027-02-08', sunday: '2027-02-14', need: 'backup', backupsAway: [], backupsFree: ['G2', 'G5'] }
  ];
  const busy = [{ who: 'G1', start: '2027-01-31', end: '2027-01-31' }, { who: 'G9', start: '2027-01-24', end: '2027-01-24' }];
  const o = X.moveOptions(weeks, ['G1'], busy, '2027-01-08', 3);
  assert.deepEqual(Array.from(o.map(x => x.date)), ['2027-01-24', '2027-02-07', '2027-02-14']); // own week, covered week and busy Sunday left out
  assert.equal(o[0].need, 'backup');
  assert.deepEqual(Array.from(o[0].backupsAway), ['G2']);
  assert.equal(X.moveOptions(weeks, ['G1'], [], '2027-01-08', 2).length, 2);
});
