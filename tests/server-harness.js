// Runs Code.gs and Logic.gs against a fake Sheet, Discord and email. Usage: node tests/server-harness.js <folder with the .gs files>
const fs = require('fs'), vm = require('vm');
const dir = process.argv[2];
const sent = { mail: [], discord: [] };
function mkSheet(name) {
  const sh = { name, data: [] };
  const cell = (r, c) => (sh.data[r - 1] || [])[c - 1] ?? '';
  const set = (r, c, v) => { while (sh.data.length < r) sh.data.push([]); sh.data[r - 1][c - 1] = v; };
  sh.getLastRow = () => { for (let i = sh.data.length; i > 0; i--) if ((sh.data[i - 1] || []).some(v => v !== '' && v != null)) return i; return 0; };
  sh.getLastColumn = () => Math.max(0, ...sh.data.map(r => r.length));
  sh.maxCols = 26;
  sh.getMaxColumns = () => sh.maxCols;
  sh.insertColumnsAfter = (c, n) => { sh.maxCols += n; };
  sh.getRange = (r, c, nr = 1, nc = 1) => {
    if (c + nc - 1 > sh.maxCols) throw new Error('outside the grid: ' + name);
    const rg = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r + i, c + j))),
      setValues: (v) => { v.forEach((row, i) => row.forEach((x, j) => set(r + i, c + j, x))); return rg; },
      setValue: (x) => { set(r, c, x); return rg; },
      setFontWeight: () => rg
    };
    rg.getDisplayValues = () => rg.getValues().map(row => row.map(String));
    return rg;
  };
  sh.appendRow = (row) => { const r = sh.getLastRow() + 1; row.forEach((x, j) => set(r, j + 1, x)); };
  sh.deleteRow = (r) => sh.data.splice(r - 1, 1);
  sh.setFrozenRows = () => {};
  return sh;
}
const sheets = {};
const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet(n)), getId: () => 'SS', setSpreadsheetTimeZone() {} };
const props = {};
const pad = n => String(n).padStart(2, '0');
let fail429 = 0, tries429 = 0;
let NOW = new Date('2026-12-14T20:00:00Z');
const ctx = {
  console,
  SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss, getUi: () => { throw new Error('no ui'); } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {}, waitLock() {} }) },
  Utilities: {
    getUuid: () => require('crypto').randomUUID(),
    sleep: () => {},
    formatDate: (d, tz, f) => { const p = new Date(d.getTime() - 7 * 3600000); const Y = p.getUTCFullYear(), M = pad(p.getUTCMonth() + 1), D = pad(p.getUTCDate()), h = pad(p.getUTCHours()), m = pad(p.getUTCMinutes());
      return f.replace('yyyy', Y).replace('MM', M).replace('dd', D).replace('HH', h).replace('mm', m).replace('ss', '00'); }
  },
  Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' }) },
  MailApp: { sendEmail: (o) => sent.mail.push(o), getRemainingDailyQuota: () => 100 },
  UrlFetchApp: { fetch: (u, o) => { if (fail429 > 0) { fail429--; tries429++; return { getResponseCode: () => 429, getContentText: () => '{"retry_after":0.6}' }; } sent.discord.push(JSON.parse(o.payload)); return { getResponseCode: () => 204 }; } },
  CalendarApp: { getCalendarById: () => null },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://script.example/exec' }) },
  HtmlService: {}
};
ctx.Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW.getTime()); } static now() { return NOW.getTime(); } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(dir + '/Logic.gs', 'utf8') + '\n' + fs.readFileSync(dir + '/Code.gs', 'utf8') + '\nthis.__api = {ensureTabs_, nightlyJob, dailyJob, api_bootstrap, api_getMonth, api_getFormData, api_notesFor, api_saveEntry, api_joinEntry, api_dropEntry, api_handOff, api_getGroup, api_saveGroup, api_addGroup, api_saveBlackout, api_getGrandma, api_saveNote, api_createHoliday, api_getHoliday, api_addHoliday, notesHtml_, api_updateHoliday, api_cancelEntry, grandmaCardFor_: (e) => XOXO.grandmaCard(cardData_(e, groupsById_())), api_saveHeadcount, api_claimDish, api_addDish, sendNextCardNow, discord_, api_upcoming, mondayPost_, api_moveOptions, api_moveEntry, read_, forget_, READ_CACHE_};', ctx);
const A = ctx.__api;
const clear = () => Object.keys(A.READ_CACHE_).forEach(k => delete A.READ_CACHE_[k]);
const ok = (label, r) => { if (r && r.ok === false) { console.log('FAIL', label, r.error); process.exitCode = 1; } else console.log('ok  ', label); return r; };
A.ensureTabs_();
const g = sheets['Groups'];
[['G1','Ada & Ben','sibling','no','7','yes','','','yes'],['G2','Cal, Dee & Eli','sibling','yes','7','yes','','','yes'],['G3','Fay & Gus','sibling','no','7','yes','','','yes'],['G4','Hal & Ivy','sibling','no','7','yes','','','yes']].forEach(r => g.appendRow(r));
sheets['Entries'].appendRow(['EXMAS2026','2026-12-26','3:00 PM','holiday meal','Christmas dinner','G4','kiss','claimed','home',"Hal's house",'','Grandma drives herself','','','Finger-food potluck','no','','','holiday','','setup','','']);
props.TEST_WEBHOOK = 'https://discord.com/api/webhooks/1/x';
clear();
const b = ok('bootstrap', A.api_bootstrap());
console.log('  holiday buttons:', b.holidays.length, 'groups:', b.groups.length, 'today:', b.today);
A.nightlyJob(); clear();
const ents = () => { clear(); return A.read_('entries').map(e => e.date + ' ' + e.status + ' ' + e.hosts + ' ' + e.kind); };
console.log('  after nightly:', ents());
const m = ok('getMonth', A.api_getMonth(2026, 12));
console.log('  Dec 20 chips:', m.days.find(d => d.date === '2026-12-20').entries.map(e => e.label));
ok('saveGroup', A.api_saveGroup({ id: 'G1', name: 'Ada & Ben', address: '1 Test St', reminders: '7, 1', rundown: true, theme: '', members: [{ name: 'Ada', email: 'm@example.com', notices: true }, { name: 'Ben', email: '', notices: true }] }));
ok('note', A.api_saveNote({ person: 'Ben', group: 'G1', kind: 'allergy', note: 'test note' }));
ok('grandma note', A.api_saveNote({ person: 'Grandma', group: '', kind: 'preference', note: 'g note' }));
clear();
const fd = ok('formData', A.api_getFormData('2026-12-20', ['G1'], ''));
console.log('  members G1:', fd.membersByGroup.G1, 'sunset', fd.sunsetMin, 'notes key present?', 'notes' in fd);
console.log('  notesFor [Ada]:', A.api_notesFor(['Ada']).map(n => n.person), ' [Ben]:', A.api_notesFor(['Ben']).map(n => n.person));
const s1 = ok('claim backup Sunday Dec 20 as hug', A.api_saveEntry({ actingGroup: 'G1', date: '2026-12-20', time: '5:00 PM', hosts: ['G1'], placeType: 'home', ride: 'self', meal: 'Tacos', coming: ['Ada','Ben'] }));
console.log('  entries:', ents());
ok('join', A.api_joinEntry(s1.id, 'G3'));
ok('drop (G3 leaves)', A.api_dropEntry(s1.id, 'G3'));
ok('drop (G1 drops)', A.api_dropEntry(s1.id, 'G1'));
console.log('  entries:', ents());
ok('blackout backup group Jan 3', A.api_saveBlackout({ who: 'G2', start: '2027-01-03', end: '2027-01-03', note: 'away' }));
console.log('  entries:', ents());
const h = ok('create holiday', A.api_createHoliday({ actingGroup: 'G2', title: 'New Year lunch', date: '2027-01-01', time: '1:00 PM', host: 'G2', placeType: 'home', needed: 'Main\nDessert' }));
console.log('  after holiday:', ents()); ok('headcount', A.api_saveHeadcount(h.id, 'G1', 2, ['Ben']));
clear();
const hv = ok('getHoliday', A.api_getHoliday(h.id));
console.log('  total', hv.total, 'dishes', hv.dishes.map(d => d.dish + '/' + (d.groupName || '-')), 'notes', hv.notes.map(n => n.person));
ok('notes labeled, allergy first', hv.notes[0].kind === 'allergy' && hv.notes[0].label === '⚠️ Allergy' ? { ok: true } : { ok: false, error: JSON.stringify(hv.notes) });
ok('anniversary date', A.api_addHoliday({ date: '2027-03-14', name: 'Test anniversary', kind: 'anniversary' }));
clear(); ok('anniversary kept', A.read_('holidays').some(x => x.kind === 'anniversary') ? { ok: true } : { ok: false, error: 'kind lost' });
ok('email notes labeled', /Allergy.*Ben/.test(A.notesHtml_(hv.notes)) && /has an allergy/.test(A.notesHtml_(hv.notes)) ? { ok: true } : { ok: false, error: A.notesHtml_(hv.notes) });
ok('claim dish', A.api_claimDish(hv.dishes[0].id, 'G1', false));
ok('add dish', A.api_addDish(h.id, 'G3', 'Fruit tray', 'sweet', ''));
ok('dup dish rejected?', (r => r.ok === false ? { ok: true } : { ok: false, error: 'dup allowed' })(A.api_addDish(h.id, 'G3', 'fruit tray', '', '')));
clear(); console.log('  bootstrap holiday buttons:', A.api_bootstrap().holidays.map(x => x.title));
ok('addGroup', A.api_addGroup({ name: 'Sam & Riley', address: '', members: [{ name: 'Sam', email: 's@example.com' }] }));
// Daily job on Dec 23 (Christmas card 3 days ahead) and Dec 25 (rundown)
for (const day of ['2026-12-23', '2026-12-25']) {
  NOW = new Date(day + 'T16:00:00Z'); clear(); sent.mail.length = 0; sent.discord.length = 0;
  A.dailyJob();
  console.log('  dailyJob', day, 'mails:', sent.mail.map(x => x.to + ' | ' + x.subject), 'discord:', sent.discord.map(d => (d.content || '').slice(0, 60) + (d.embeds ? ' [card: ' + d.embeds[0].title + ' / ' + d.embeds[0].fields.map(f => f.name + '=' + f.value).join('; ') + ']' : '')));
}
clear(); console.log('  log tail:', A.read_('log').slice(-6).map(l => l.action + ':' + l.details));

// Change or cancel for everyone
NOW = new Date('2026-12-21T16:00:00Z'); clear(); sent.mail.length = 0; sent.discord.length = 0;
const k = ok('plan a kiss Dec 30', A.api_saveEntry({ actingGroup: 'G1', date: '2026-12-30', time: '5:00 PM', hosts: ['G1', 'G3'], placeType: 'home', ride: 'self' }));
clear(); sent.mail.length = 0; sent.discord.length = 0;
ok('outsider cannot move it?', (r => r.ok === false ? { ok: true } : { ok: false, error: 'outsider moved it' })(A.api_saveEntry({ id: k.id, actingGroup: 'G4', date: '2026-12-31', time: '5:00 PM', hosts: ['G4'], placeType: 'home', ride: 'self' })));
clear();
ok('move kiss to Dec 31', A.api_saveEntry({ id: k.id, actingGroup: 'G1', date: '2026-12-31', time: '6:00 PM', hosts: ['G1', 'G3'], placeType: 'home', ride: 'self' }));
clear(); const moved = A.read_('entries').find(e => e.id === k.id);
ok('kiss moved', moved.date === '2026-12-31' && moved.time === '6:00 PM' ? { ok: true } : { ok: false, error: moved.date + ' ' + moved.time });
ok('move posted', sent.discord.some(d => /moved to Thursday, December 31/.test(d.content || '')) ? { ok: true } : { ok: false, error: JSON.stringify(sent.discord.map(d => d.content)) });
console.log('  move mails:', sent.mail.map(x => x.subject));
sent.discord.length = 0; sent.mail.length = 0; clear();
ok('cancel kiss for everyone', A.api_cancelEntry(k.id, 'G3', 'Grandma has a cold'));
clear(); ok('kiss cancelled', A.read_('entries').find(e => e.id === k.id).status === 'cancelled' ? { ok: true } : { ok: false, error: 'not cancelled' });
ok('cancel posted with reason', sent.discord.some(d => /cancelled for everyone.*Grandma has a cold/.test(d.content || '')) ? { ok: true } : { ok: false, error: JSON.stringify(sent.discord.map(d => d.content)) });
console.log('  cancel mails:', sent.mail.map(x => x.subject));
clear(); sent.discord.length = 0;
ok('move holiday for everyone', A.api_updateHoliday({ id: 'EXMAS2026', actingGroup: 'G1', title: 'Christmas dinner', date: '2026-12-27', time: '2:00 PM', host: 'G4', placeType: 'home', placeName: "Hal's house" }));
clear(); const xm = A.read_('entries').find(e => e.id === 'EXMAS2026');
ok('holiday moved, invitation reset', xm.date === '2026-12-27' && !xm.cardSent ? { ok: true } : { ok: false, error: xm.date + ' card ' + xm.cardSent });
console.log('  holiday move post:', sent.discord.map(d => (d.content || '').slice(0, 90)));

// Two backup groups (Settings: "G2, G5")
NOW = new Date('2026-12-21T16:00:00Z'); clear(); sent.discord.length = 0;
g.appendRow(['G5', 'Eli', 'sibling', 'yes', '7', 'yes', '', '', 'yes']);
{ const st = sheets['Settings']; const i = st.data.findIndex(r => r[0] === 'Backup group'); st.data[i][1] = 'G2, G5'; }
clear();
ok('bootstrap lists both backups', (r => JSON.stringify(r.backupGroups) === '["G2","G5"]' ? { ok: true } : { ok: false, error: JSON.stringify(r.backupGroups) })(A.api_bootstrap()));
A.nightlyJob(); clear();
const jan10 = A.read_('entries').find(e => e.date === '2027-01-10' && e.status === 'backup');
ok('backup Sunday is a kiss for both', jan10 && jan10.hosts === 'G2, G5' && jan10.kind === 'kiss' ? { ok: true } : { ok: false, error: JSON.stringify(jan10) });
ok('Eli busy Jan 17', A.api_saveBlackout({ who: 'G5', start: '2027-01-17', end: '2027-01-17', note: 'away' })); clear();
A.nightlyJob(); clear();
const jan17 = A.read_('entries').find(e => e.date === '2027-01-17' && e.status === 'backup');
ok('one backup away: hug for the other', jan17 && jan17.hosts === 'G2' && jan17.kind === 'hug' ? { ok: true } : { ok: false, error: JSON.stringify(jan17) });
const sJan24 = ok('G1 claims Jan 24', A.api_saveEntry({ actingGroup: 'G1', date: '2027-01-24', time: '5:00 PM', hosts: ['G1'], placeType: 'home', ride: 'self' }));
clear(); sent.discord.length = 0;
ok('G1 drops Jan 24', A.api_dropEntry(sJan24.id, 'G1')); clear();
const d24 = A.read_('entries').find(e => e.id === sJan24.id);
ok('dropped Sunday goes to both', d24.hosts === 'G2, G5' && d24.kind === 'kiss' ? { ok: true } : { ok: false, error: JSON.stringify(d24) });
ok('drop message names both', sent.discord.some(d => /Cal, Dee & Eli and Eli have it/.test(d.content || '')) ? { ok: true } : { ok: false, error: JSON.stringify(sent.discord.map(d => d.content)) });
sent.discord.length = 0;
ok('G5 leaves Jan 24', A.api_dropEntry(sJan24.id, 'G5'));
ok('leave message', sent.discord.some(d => /Eli can't make the backup Sunday on Sunday, January 24\. Cal, Dee & Eli still have it/.test(d.content || '')) ? { ok: true } : { ok: false, error: JSON.stringify(sent.discord.map(d => d.content)) }); clear(); A.nightlyJob(); clear();
const l24 = A.read_('entries').find(e => e.id === sJan24.id);
ok('G5 stays off after the nightly plan', l24.hosts === 'G2' && l24.kind === 'hug' ? { ok: true } : { ok: false, error: JSON.stringify(l24) });

// Grandma's guest (Settings name, ticked per dinner)
NOW = new Date('2026-12-21T16:00:00Z'); clear();
{ const st = sheets['Settings']; const i = st.data.findIndex(r => r[0] === "Grandma's guest"); st.data[i][1] = 'Pat'; }
clear();
ok('bootstrap sends the guest name', (r => r.grandmaGuest === 'Pat' ? { ok: true } : { ok: false, error: r.grandmaGuest })(A.api_bootstrap()));
const gw = ok('hug with guest welcome', A.api_saveEntry({ actingGroup: 'G3', date: '2027-02-03', time: '5:00 PM', hosts: ['G3'], placeType: 'home', ride: 'self', guestWelcome: true }));
const gw2 = ok('hug without guest', A.api_saveEntry({ actingGroup: 'G4', date: '2027-02-04', time: '5:00 PM', hosts: ['G4'], placeType: 'home', ride: 'self' }));
clear();
const eg = A.read_('entries').find(e => e.id === gw.id), en = A.read_('entries').find(e => e.id === gw2.id);
ok('guest saved', eg.guestWelcome === 'yes' && en.guestWelcome === 'no' ? { ok: true } : { ok: false, error: eg.guestWelcome + '/' + en.guestWelcome });
const gc = A.grandmaCardFor_(eg), nc = A.grandmaCardFor_(en);
ok('card line only when ticked', gc.lines.some(l => /Pat is welcome to come too/.test(l.value)) && !nc.lines.some(l => /Pat/.test(l.value)) ? { ok: true } : { ok: false, error: JSON.stringify(gc.lines) });

// Setup adds a missing column even when the grid has no spare columns
{ const en = sheets['Entries']; const hdr = en.data[0]; const i = hdr.indexOf("Grandma's guest welcome");
  en.data.forEach(r => r.splice(i, 1)); en.maxCols = en.getLastColumn(); clear();
  try { A.ensureTabs_(); ok('setup grows a full grid', en.data[0].indexOf("Grandma's guest welcome") !== -1 ? { ok: true } : { ok: false, error: 'column missing' }); }
  catch (err) { ok('setup grows a full grid', { ok: false, error: String(err.message) }); } }

// Dec 29 round: people on the group picker, one-trip save, card now, Discord 429 retry
clear();
ok('bootstrap lists people per group', (r => { const g1 = r.groups.find(x => x.id === 'G1'); return g1 && g1.people.join(',') === 'Ada,Ben' && !JSON.stringify(r.groups).includes('@') ? { ok: true } : { ok: false, error: JSON.stringify(r.groups) }; })(A.api_bootstrap()));
{ const r = A.api_saveGroup({ id: 'G1', name: 'Ada & Ben', address: '1 Test St', reminders: '7', rundown: true, theme: '', members: [{ name: 'Ada', email: 'ada@example.com', notices: true }, { name: 'Ben', email: '', notices: true }] });
  ok('save returns the group and page data', r.ok && r.group && r.group.members.some(m => m.email === 'ada@example.com') && r.boot && r.boot.groups.length ? { ok: true } : { ok: false, error: JSON.stringify(r).slice(0, 200) }); }
NOW = new Date('2027-01-27T17:00:00Z'); clear();
{ const before = sent.discord.length;
  ok('card-now hug saved', A.api_saveEntry({ actingGroup: 'G1', date: '2027-02-01', time: '5:00 PM', hosts: ['G1'], placeType: 'home', ride: 'self' }));
  clear(); const n0 = sent.discord.length;
  for (let i = 0; i < 4; i++) { A.sendNextCardNow(); clear(); }
  const cards = sent.discord.slice(n0).filter(p => p.embeds && p.embeds.length);
  const due = A.read_('entries').filter(x => x.date >= '2027-01-27' && x.date <= '2027-02-03' && (x.status === 'claimed' || x.status === 'backup'));
  ok('card now: each dinner this week gets one card, marked sent', due.length >= 2 && cards.length === due.length && due.every(x => x.cardSent === '2027-01-27') ? { ok: true } : { ok: false, error: cards.length + ' cards, ' + JSON.stringify(due.map(x => x.date + ':' + x.cardSent)) }); }
{ fail429 = 2; tries429 = 0; const n = sent.discord.length; const r = A.discord_('planning', { content: 'retry test' });
  ok('Discord 429 retried', r === true && tries429 === 2 && sent.discord.length === n + 1 ? { ok: true } : { ok: false, error: r + ' ' + tries429 });
  fail429 = 5; const r2 = A.discord_('planning', { content: 'give up' }); fail429 = 0;
  ok('Discord gives up after 3 tries', r2 === false ? { ok: true } : { ok: false, error: String(r2) }); }

// Dec 29 round 2: next up, upcoming weeks, Monday post, closed hugs
NOW = new Date('2027-02-01T16:00:00Z'); clear(); // a Monday, 9 AM in Phoenix
ok('G2 away Feb 14', A.api_saveBlackout({ who: 'G2', start: '2027-02-14', end: '2027-02-14', note: 'away' })); clear(); A.nightlyJob(); clear();
{ const u = ok('upcoming', A.api_upcoming(4));
  const g2 = A.read_('groups').find(g => g.id === 'G2').name;
  ok('upcoming has 4 weeks from this Sunday', u.weeks.length === 4 && u.weeks[0].sunday === '2027-02-07' ? { ok: true } : { ok: false, error: JSON.stringify(u.weeks.map(w => w.sunday)) });
  ok('next up is today', u.nextUp && u.nextUp.date === '2027-02-01' && /^At /.test(u.nextUp.where) ? { ok: true } : { ok: false, error: JSON.stringify(u.nextUp) });
  const w14 = u.weeks.find(w => w.sunday === '2027-02-14');
  ok('away backup group is named for Feb 14', w14 && w14.need === 'backup' && w14.backupsAway.indexOf(g2) !== -1 && w14.backupsFree.length === 1 ? { ok: true } : { ok: false, error: JSON.stringify(w14) });
  ok('upcoming has no emails', !JSON.stringify(u).includes('@') ? { ok: true } : { ok: false, error: 'email found' }); }
{ const c = ok('closed hug saved', A.api_saveEntry({ actingGroup: 'G3', date: '2027-02-05', time: '5:00 PM', hosts: ['G3'], placeType: 'home', ride: 'self', closed: true })); clear();
  const row = A.read_('entries').find(e => e.id === c.id);
  ok('closed is kept', row.closed === 'yes' ? { ok: true } : { ok: false, error: String(row.closed) });
  ok('outsider cannot join a closed hug', (r => r.ok === false && /closed/i.test(r.error) ? { ok: true } : { ok: false, error: JSON.stringify(r) })(A.api_joinEntry(c.id, 'G4')));
  ok('a host can add a group to it', A.api_saveEntry({ id: c.id, actingGroup: 'G3', date: '2027-02-05', time: '5:00 PM', hosts: ['G3', 'G4'], placeType: 'home', ride: 'self', closed: true })); clear();
  const row2 = A.read_('entries').find(e => e.id === c.id);
  ok('now a closed kiss', row2.hosts === 'G3, G4' && row2.kind === 'kiss' && row2.closed === 'yes' ? { ok: true } : { ok: false, error: JSON.stringify(row2) });
  const m = A.api_getMonth(2027, 2); const ce = m.days.find(d => d.date === '2027-02-05').entries.find(e => e.id === c.id);
  ok('page sees it as closed', ce && ce.closed === true ? { ok: true } : { ok: false, error: JSON.stringify(ce) });
  const open = A.api_saveEntry({ actingGroup: 'G1', date: '2027-02-06', time: '5:00 PM', hosts: ['G1'], placeType: 'home', ride: 'self' }); clear();
  ok('an open hug can still be joined', A.api_joinEntry(open.id, 'G4')); }
{ clear(); const n = sent.discord.length; A.dailyJob(); clear(); A.dailyJob(); clear();
  const posts = sent.discord.slice(n).filter(d => /This week with Grandma/.test(d.content || ''));
  ok('one Monday post', posts.length === 1 ? { ok: true } : { ok: false, error: posts.length + ' posts' });
  const t = posts[0] ? posts[0].content : '';
  ok('Monday post lists the week and Sundays to claim', /Sundays that could use you/.test(t) && /February 14: .* are away, so Eli has it/.test(t) && /\(closed\)/.test(t) && /script\.example/.test(t) && !t.includes('@') ? { ok: true } : { ok: false, error: t });
  console.log(t.split('\n').map(l => '    ' + l).join('\n'));
  NOW = new Date('2027-02-02T16:00:00Z'); clear(); const n2 = sent.discord.length; A.dailyJob();
  ok('no Monday post on Tuesday', !sent.discord.slice(n2).some(d => /This week with Grandma/.test(d.content || '')) ? { ok: true } : { ok: false, error: 'posted' }); }

// Dec 31 round: claim a backup Sunday as a kiss, and move instead of cancel
NOW = new Date('2027-02-09T16:00:00Z'); clear(); A.nightlyJob(); clear();
{ const fd = ok('form data for a backup Sunday', A.api_getFormData('2027-02-21', ['G5'], ''));
  ok('form data names the backup groups', JSON.stringify(fd.backupHosts) === '["G2","G5"]' ? { ok: true } : { ok: false, error: JSON.stringify(fd.backupHosts) });
  const k = ok('claim the backup Sunday as a kiss', A.api_saveEntry({ actingGroup: 'G5', date: '2027-02-21', time: '4:00 PM', hosts: ['G5', 'G2'], placeType: 'home', ride: 'self' })); clear();
  const day = A.read_('entries').filter(e => e.date === '2027-02-21' && e.status !== 'cancelled');
  ok('the backup row became one claimed kiss', day.length === 1 && day[0].status === 'claimed' && day[0].kind === 'kiss' && day[0].hosts === 'G5, G2' ? { ok: true } : { ok: false, error: JSON.stringify(day) }); }
{ const h = ok('G1 hug on Thursday Feb 25', A.api_saveEntry({ actingGroup: 'G1', date: '2027-02-25', time: '5:00 PM', hosts: ['G1'], placeType: 'home', ride: 'self' })); clear();
  let o = ok('move options', A.api_moveOptions(h.id, 'G1'));
  ok('options skip its own week and covered weeks', JSON.stringify(o.options.map(x => x.date)) === '["2027-02-14","2027-03-07","2027-03-14"]' && o.options[0].hot && /away, so only Eli has it/.test(o.options[0].why) ? { ok: true } : { ok: false, error: JSON.stringify(o.options) });
  ok('G1 busy Mar 7', A.api_saveBlackout({ who: 'G1', start: '2027-03-07', end: '2027-03-07', note: 'away' })); clear();
  o = A.api_moveOptions(h.id, 'G1');
  ok('options skip a Sunday the host is busy', JSON.stringify(o.options.map(x => x.date)) === '["2027-02-14","2027-03-14","2027-03-21"]' ? { ok: true } : { ok: false, error: JSON.stringify(o.options) });
  ok('an outsider cannot move it', (r => r.ok === false ? { ok: true } : { ok: false, error: 'moved' })(A.api_moveEntry(h.id, 'G4', '2027-03-14')));
  const n = sent.discord.length;
  ok('move to Mar 14', A.api_moveEntry(h.id, 'G1', '2027-03-14')); clear();
  const m = A.read_('entries').find(e => e.id === h.id);
  ok('moved, same time, fresh card', m.date === '2027-03-14' && m.time === '5:00 PM' && !m.cardSent && m.status === 'claimed' ? { ok: true } : { ok: false, error: JSON.stringify(m) });
  const mar14 = A.read_('entries').filter(e => e.date === '2027-03-14' && e.status !== 'cancelled');
  ok('the backup on Mar 14 is gone', mar14.length === 1 ? { ok: true } : { ok: false, error: JSON.stringify(mar14) });
  ok('Feb 28 gets a backup again', A.read_('entries').some(e => e.date === '2027-02-28' && e.status === 'backup') ? { ok: true } : { ok: false, error: 'no backup' });
  ok('move posted', sent.discord.slice(n).some(d => /moved to Sunday, March 14/.test(d.content || '')) ? { ok: true } : { ok: false, error: JSON.stringify(sent.discord.slice(n).map(d => d.content)) }); }
