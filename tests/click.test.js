// Clicks through the page in a fake browser. Needs jsdom: npm i jsdom. Usage: node tests/click.test.js <folder>
const { JSDOM } = require('jsdom');
const fs = require('fs');
const dir = process.argv[2];
const js = fs.readFileSync(dir + '/JavaScript.html', 'utf8').replace(/<\/?script>/g, '');
const css = fs.readFileSync(dir + '/Stylesheet.html', 'utf8');
const html = fs.readFileSync(dir + '/Index.html', 'utf8').replace("<?!= include('Stylesheet'); ?>", css).replace("<?!= include('JavaScript'); ?>", '');
const calls = [];
const today = '2026-12-18';
const upcomingFx = { today,
  nextUp: { id: 'e9', date: '2026-12-20', dateLabel: 'Sunday, December 20', time: '4:00 PM', label: 'Hug: Ada & Ben', where: "At Ada & Ben's", closed: true, hosts: ['g2'], status: 'claimed' },
  weeks: [
    { monday: '2026-12-14', sunday: '2026-12-20', sundayLabel: 'Sunday, December 20', entries: [{ id: 'e9', date: '2026-12-20', time: '4:00 PM', label: 'Hug: Ada & Ben', where: "At Ada & Ben's", closed: true, hosts: ['g2'], status: 'claimed' }], covered: true, need: null, backupsAway: [], backupsFree: [], grandmaAway: false },
    { monday: '2026-12-21', sunday: '2026-12-27', sundayLabel: 'Sunday, December 27', entries: [{ id: 'e10', date: '2026-12-27', time: '4:00 PM', label: 'Hug: Cal, Dee & Eli (backup)', where: "At Cal, Dee & Eli's", hosts: ['g1'], status: 'backup' }], covered: false, need: 'backup', backupsAway: ['Ada & Ben'], backupsFree: ['Cal, Dee & Eli'], grandmaAway: false },
    { monday: '2026-12-28', sunday: '2027-01-03', sundayLabel: 'Sunday, January 3', entries: [], covered: false, need: 'open', backupsAway: ['Ada & Ben', 'Cal, Dee & Eli'], backupsFree: [], grandmaAway: false },
    { monday: '2027-01-04', sunday: '2027-01-10', sundayLabel: 'Sunday, January 10', entries: [], covered: false, need: 'backup', backupsAway: [], backupsFree: ['Ada & Ben', 'Cal, Dee & Eli'], grandmaAway: false }
  ] };
const fixtures = {
  api_upcoming: () => upcomingFx,
  api_bootstrap: () => ({ today, groups: [{ id: 'g1', name: 'Cal, Dee & Eli', people: ['Cal', 'Dee', 'Eli'] }, { id: 'g2', name: 'Ada & Ben', people: [] }], holidays: [{ id: 'h1', title: 'Christmas' }], themes: [{ key: 'sunday supper', label: 'Sunday supper', emoji: '🍲' }], testMode: true, defaultTime: '4:00 PM', backupGroups: ['g1', 'g2'], grandmaGuest: 'Pat', upcoming: upcomingFx }),
  api_getMonth: () => ({ today, label: 'December 2026', days: [{ date: '2026-12-20', label: 'Sun Dec 20', entries: [{ id: 'e1', status: 'backup', hosts: ['g1'], hostNames: ['Cal'], label: 'Cal (backup)', time: '4:00 PM', type: 'dinner', placeType: 'home' }, { id: 'e9', status: 'claimed', closed: true, hosts: ['g2'], hostNames: ['Ada & Ben'], label: 'Hug: Ada & Ben', time: '4:00 PM', type: 'dinner', placeType: 'home', coming: [] }], away: [], holidays: [] }] }),
  api_getFormData: (date, gids, entryId) => entryId ? Object.assign(fixtures.api_getFormData(), { entry: { id: 'e2', hosts: ['g1', 'g2'], time: '5:00 PM', placeType: 'home', coming: [], type: 'dinner', title: '', meal: '', notes: '', theme: '' } }) : ({ date: '2026-12-20', dateLabel: 'Sunday, December 20', entry: null, groups: [{ id: 'g1', name: 'Cal', address: '' }, { id: 'g2', name: 'Ada', address: '' }], membersByGroup: { g1: ['Eli'], g2: ['Ada'] }, recentMeals: [], warnings: [], sunsetMin: 1050, rideNudgeAfter: 'sunset', lengthHours: 2, defaultTime: '4:00 PM' }),
  api_notesFor: () => [{ person: 'Eli', note: 'test', kind: 'preference', label: '💬 Preference' }, { person: 'Grandma', note: 'test', kind: 'allergy', label: '⚠️ Allergy' }],
  api_saveEntry: () => ({ ok: true }),
  api_getGroup: () => ({ group: { name: 'Cal', address: '', reminders: '7', rundown: true, theme: '' }, members: [{ id: 'm1', name: 'Eli' }], blackouts: [{ id: 'b1', start: '2026-12-24', end: '2026-12-24', note: '' }], notes: [] }),
  api_deleteBlackout: () => ({ ok: true }),
  api_saveGroup: () => ({ ok: true, group: { group: { name: 'Cal', address: '', reminders: '7', rundown: true, theme: '' }, members: [{ id: 'm1', name: 'Eli', email: 'eli@example.com' }], blackouts: [{ id: 'b1', start: '2026-12-24', end: '2026-12-24', note: '' }], notes: [] }, boot: fixtures.api_bootstrap() }),
  api_getHoliday: () => ({ entry: { id: 'h1', date: '2026-12-26', hosts: ['g2'], title: 'Christmas', placeType: 'home', placeName: "Hal's house", hostNames: ['Hal'], dateLabel: 'Dec 26', time: '3:00 PM' }, notes: [], total: 4, headcounts: [], membersByGroup: { g1: ['Eli'] }, dishes: [{ id: 'd1', dish: 'Empanadas', group: '' }] }),
  api_claimDish: () => ({ ok: true }),
  api_updateHoliday: () => ({ ok: true }),
  api_cancelEntry: () => ({ ok: true }),
  api_moveOptions: () => ({ options: [{ date: '2027-01-24', label: 'Sunday, January 24', hot: true, why: 'Ada & Ben are away, so only Cal has it.' }, { date: '2027-01-31', label: 'Sunday, January 31', hot: false, why: 'Only the backup groups have it.' }] }),
  api_moveEntry: () => ({ ok: true }),
  api_dropEntry: () => ({ ok: true }),
  api_getGrandma: () => ({ blackouts: [], notes: [], holidays: [] })
};
const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://example.org/' });
const w = dom.window;
w.scrollTo = () => {};
w.localStorage.setItem('xoxo-group', 'g1');
function runner() {
  let ok, fail;
  const r = new Proxy({}, { get(_, k) {
    if (k === 'withSuccessHandler') return f => { ok = f; return r; };
    if (k === 'withFailureHandler') return f => { fail = f; return r; };
    return (...a) => { calls.push([k, a]); const fx = fixtures[k]; setTimeout(() => fx ? ok(fx(...a)) : fail(new Error('no fixture ' + k)), 0); };
  } });
  return r;
}
w.google = { script: { get run() { return runner(); } } };
const errors = [];
w.addEventListener('error', e => errors.push(e.message));
w.eval(js);
const $ = s => w.document.querySelector(s);
const tick = () => new Promise(r => setTimeout(r, 5));
const click = el => { if (!el) throw new Error('missing element'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
const check = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); };
(async () => {
  await tick();
  check(/A hug/.test($('main').textContent) && $('.intro'), 'home shows the intro');
  check(!$('#tabbar').classList.contains('hidden'), 'tab bar shows once a group is picked');
  check(!$('main [data-act="month"]'), 'big hug and kiss buttons moved off the home page');
  click($('#appbar [data-act="tip"]'));
  check(!$('#tip').classList.contains('hidden') && /What is XOXO/.test($('#tip-title').textContent), 'app help opens');
  check(/Cal, Dee &amp; Eli and Ada &amp; Ben share it as the backup/.test($('#tip-body').innerHTML), 'app help names both backup groups');
  click($('#tip')); // tap outside the sheet
  check($('#tip').classList.contains('hidden'), 'tap outside closes the tip');
  click($('#tabbar [data-tab="hug"]')); await tick();
  check($('#tabbar [data-tab="hug"]').getAttribute('aria-current') === 'page', 'Hug tab marked current');
  check($('[data-act="dayView"]'), 'month shows days');
  click($('[data-act="dayView"] .date')); await tick();  // click on inner span bubbles to the button
  check(/Sun Dec 20/.test($('h1').textContent), 'day view opens from inner span');
  click($('button.big[data-act="openForm"]')); await tick(); await tick();
  check(/Give a hug/.test($('h1').textContent) && $('#t'), 'hug form opens (the bug)');
  const driver = $('input[name=ride][value=driver]'); driver.checked = true; driver.dispatchEvent(new w.Event('change', { bubbles: true }));
  check(!$('#ride-box').classList.contains('hidden'), 'ride radio change shows driver box');
  click($('[data-act="toggle"]'));
  check(!$('#extra').classList.contains('hidden'), 'more details toggles');
  await new Promise(r => setTimeout(r, 350));
  const firstNote = $('#dnotes .dnote');
  check(firstNote && firstNote.classList.contains('k-allergy') && /Allergy/.test(firstNote.textContent), 'notes show their kind label');
  check(/has an allergy/.test($('#dnotes').textContent), 'allergy step shows');
  click($('#extra [data-tip="ride"]'));
  check(/ride/.test($('#tip-title').textContent), 'ride help opens');
  click($('[data-act="closeTip"]'));
  check($('#gw') && !$('#gw').checked && /Pat is welcome/.test($('#gw').parentElement.textContent), 'guest box shows, unticked');
  $('#gw').checked = true;
  click($('[data-act="saveForm"]')); await tick();
  check(calls.some(c => c[0] === 'api_saveEntry'), 'save calls api_saveEntry');
  check(calls.filter(c => c[0] === 'api_saveEntry').pop()[1][0].guestWelcome === true, 'save sends guest welcome');
  click($('#tabbar [data-act="settings"]'));
  check(/Settings/.test($('h1').textContent) && $('#tabbar [data-tab="settings"]').getAttribute('aria-current') === 'page', 'Settings tab opens Settings');
  check(/Cal, Dee, Eli: emails/.test($('[data-act="myGroup"]').textContent), 'My group button names the people');
  click($('[data-act="myGroup"]')); await tick();
  check(/People in your group/.test($('main').textContent) && /change your own email/i.test($('main').textContent), 'My group explains changing your own email');
  const before = w.document.querySelectorAll('.mrow').length;
  click($('[data-act="addPerson"]'));
  check(w.document.querySelectorAll('.mrow').length === before + 1, 'add person');
  click(w.document.querySelectorAll('[data-act="removePerson"]')[1]);
  check(w.document.querySelectorAll('.mrow').length === before, 'remove person');
  const gBefore = calls.filter(c => c[0] === 'api_getGroup').length, bBefore = calls.filter(c => c[0] === 'api_bootstrap').length;
  click($('[data-act="saveGroup"]')); await tick(); await tick();
  check(calls.filter(c => c[0] === 'api_getGroup').length === gBefore && calls.filter(c => c[0] === 'api_bootstrap').length === bBefore && $('.me') && $('.me').value === 'eli@example.com', 'save my group is one trip and shows the saved emails');
  click($('[data-act="deleteBlackout"]')); await tick(); await tick();
  check(calls.filter(c => c[0] === 'api_getGroup').length === gBefore + 1, 'delete busy date refreshes My group');
  click($('main [data-act="settings"]')); click($('[data-act="grandmaInfo"]')); await tick();
  check([...w.document.querySelectorAll('#hk option')].some(o => o.value === 'anniversary'), 'anniversary is a date kind');
  click($('#appbar .brand')); await tick();
  check($('.intro') && !$('#tabbar [aria-current]'), 'app name goes home');
  click($('[data-act="openHoliday"]')); await tick();
  click($('[data-act="claimDish"]')); await tick(); await tick();
  const cd = calls.find(c => c[0] === 'api_claimDish');
  check(cd && cd[1][0] === 'd1' && cd[1][2] === false, 'claim dish passes dish id and release=false');
  click($('[data-act="editHoliday"]'));
  check($('#ht').value === 'Christmas' && $('#hdt').value === '2026-12-26' && $('#hh').value === 'g2', 'holiday edit form is filled in');
  $('#hdt').value = '2026-12-27';
  click($('[data-act="saveHoliday"]')); await tick(); await tick(); await tick();
  const uh = calls.find(c => c[0] === 'api_updateHoliday');
  check(uh && uh[1][0].date === '2026-12-27' && uh[1][0].id === 'h1' && uh[1][0].actingGroup === 'g1', 'holiday move sends the new date');
  click($('[data-act="cancelEntry"]'));
  check(/Cancel for everyone/.test($('h1').textContent), 'cancel screen opens');
  click($('main [data-act="openHoliday"]')); await tick();
  check(/Christmas/.test($('h1').textContent), 'back from cancel returns to the sign-up');
  click($('[data-act="cancelEntry"]'));
  $('#cr').value = 'Snow day';
  click($('[data-act="confirmCancel"]')); await tick(); await tick(); await tick();
  const ce = calls.find(c => c[0] === 'api_cancelEntry');
  check(ce && ce[1][0] === 'h1' && ce[1][1] === 'g1' && ce[1][2] === 'Snow day', 'cancel sends id, group and reason');
  w.eval("openForm({ entryId: 'e2' })"); await tick(); await tick();
  check($('#dt') && $('#dt').value === '2026-12-20', 'edit form has a date field to move it');
  $('#dt').value = '2026-12-22';
  click($('[data-act="saveForm"]')); await tick();
  const mv = calls.filter(c => c[0] === 'api_saveEntry').pop();
  check(mv[1][0].id === 'e2' && mv[1][0].date === '2026-12-22', 'saving the edit sends the new date');
  w.eval('pickGroup()');
  const picks = [...w.document.querySelectorAll('main [data-act="setGroup"]')];
  check(/Cal, Dee, Eli/.test(picks[0].querySelector('small').textContent) && !picks[1].querySelector('small'), 'group picker lists each group\'s people');
  // Next up, Sundays to claim, the 8-week list and closed hugs
  w.eval('home()'); await tick(); await tick();
  check(/Next dinner with Grandma/.test($('.nextup').textContent) && /Sunday, December 20 at 4:00 PM/.test($('.nextup').textContent) && /🔒/.test($('.nextup').textContent), 'home shows Next up with the closed mark');
  const rows = [...w.document.querySelectorAll('.claim')];
  check(/Ada &amp; Ben are away\. Cal, Dee &amp; Eli have it as a backup\./.test(rows[0].innerHTML) && rows[0].classList.contains('hot'), 'a Sunday with a backup group away is highlighted and says who');
  check(/Nobody has it yet/.test(rows[1].textContent) && rows[1].classList.contains('hot'), 'an open Sunday is highlighted');
  check(!rows[2].classList.contains('hot') && /unless someone claims it/.test(rows[2].textContent), 'a plain backup Sunday is listed, not highlighted');
  check(w.document.querySelector('.intro') && $('#nextup').compareDocumentPosition($('.intro')) & 4, 'Next up comes before the intro');
  click(rows[0].querySelector('[data-act="openForm"]')); await tick(); await tick();
  check(/Give a hug/.test($('h1').textContent), 'Claim opens the hug form');
  check($('#closed') && !$('#closed').checked, 'form has an unticked Keep it closed box');
  $('#closed').checked = true;
  click($('[data-act="saveForm"]')); await tick();
  check(calls.filter(c => c[0] === 'api_saveEntry').pop()[1][0].closed === true, 'save sends closed');
  w.eval('home()'); await tick(); await tick();
  click($('[data-act="upcoming"]')); await tick(); await tick();
  check(/next 8 weeks/.test($('h1').textContent) && w.document.querySelectorAll('.week').length === 4, 'the 8-week list opens with a section per week');
  check(/Week of Dec 14/.test($('.week h2').textContent) && $('.week .row'), 'weeks are labeled and dinners are listed');
  click($('.week .row')); await tick(); await tick();
  check(/Sun Dec 20/.test($('h1').textContent), 'a dinner in the list opens its day');
  const closedCard = [...w.document.querySelectorAll('.card')].find(c => /Ada &amp; Ben/.test(c.innerHTML));
  check(closedCard && !closedCard.querySelector('[data-act="join"]') && /Closed/.test(closedCard.textContent), 'a closed hug has no Join button');
  click($('#tabbar [data-tab="calendar"]')); await tick();
  check($('main [data-act="upcoming"]'), 'calendar links to the list');
  w.eval("openForm({ entryId: 'e2' })"); await tick(); await tick();
  check(/Who's coming with/.test($('main').textContent), 'editing a kiss shows its groups');
  // Claim as a hug or a kiss
  const fd0 = fixtures.api_getFormData;
  fixtures.api_getFormData = (...a) => Object.assign(fd0(...a), { backupHosts: ['g1', 'g2'] });
  w.eval("openForm({ date: '2026-12-20', mode: 'claim' })"); await tick(); await tick();
  check(/Plan a kiss/.test($('h1').textContent) && $('input[name=fk][value=kiss]').checked, 'claiming a shared backup Sunday starts as a kiss');
  check($('.partner[value=g2]').checked && !$('#partners-box').classList.contains('hidden') && /You share this backup Sunday with Ada &amp; Ben/.test($('main').innerHTML), 'the other backup group is checked, with the reason');
  click($('[data-act="saveForm"]')); await tick();
  check(JSON.stringify(calls.filter(c => c[0] === 'api_saveEntry').pop()[1][0].hosts) === '["g1","g2"]', 'the kiss saves both groups');
  w.eval("openForm({ date: '2026-12-20', mode: 'claim' })"); await tick(); await tick();
  const hug = $('input[name=fk][value=hug]'); hug.checked = true; hug.dispatchEvent(new w.Event('change', { bubbles: true })); await tick();
  check(/Give a hug/.test($('h1').textContent) && $('#partners-box').classList.contains('hidden'), 'picking a hug hides the other groups');
  click($('[data-act="saveForm"]')); await tick();
  check(JSON.stringify(calls.filter(c => c[0] === 'api_saveEntry').pop()[1][0].hosts) === '["g1"]', 'the hug saves just our group');
  fixtures.api_getFormData = fd0;
  w.eval("openForm({ date: '2026-12-20', mode: 'claim' })"); await tick(); await tick();
  check(/Give a hug/.test($('h1').textContent) && $('input[name=fk][value=hug]').checked, 'claiming any other day starts as a hug');
  const kiss = $('input[name=fk][value=kiss]'); kiss.checked = true; kiss.dispatchEvent(new w.Event('change', { bubbles: true })); await tick();
  check(/Plan a kiss/.test($('h1').textContent) && !$('#partners-box').classList.contains('hidden'), 'switching to a kiss shows the groups to pick');
  // Move instead of drop or cancel
  w.eval("drop('e5', false)"); await tick(); await tick();
  check(/Can't make it/.test($('h1').textContent) && w.document.querySelectorAll('main .claim').length === 2 && $('main .claim').classList.contains('hot'), 'drop offers Sundays to move to');
  check($('[data-act="confirmDrop"]') && /pick a day later/.test($('main').textContent), 'a plain drop is still there');
  click($('[data-act="moveTo"]')); await tick(); await tick();
  const mvE = calls.filter(c => c[0] === 'api_moveEntry').pop();
  check(mvE && mvE[1][0] === 'e5' && mvE[1][1] === 'g1' && mvE[1][2] === '2027-01-24', 'Move here moves the entry');
  w.eval("drop('e5', false)"); await tick(); await tick();
  click($('[data-act="confirmDrop"]')); await tick(); await tick();
  check(calls.filter(c => c[0] === 'api_dropEntry').length === 1, 'Drop this day still drops');
  w.eval("cancelEntry('e2', 'renderMonth')"); await tick(); await tick();
  check(w.document.querySelectorAll('main [data-act="moveTo"]').length === 2 && $('[data-act="confirmCancel"]') && /Or cancel it/.test($('main').textContent), 'cancel for everyone offers Sundays and keeps the cancel');
  check(errors.length === 0, 'no page errors ' + errors.join(';'));
})().catch(e => { console.error(e.message); process.exit(1); });
