// Clicks through the page in a fake browser. Needs jsdom: npm i jsdom. Usage: node tests/click.test.js <folder>
const { JSDOM } = require('jsdom');
const fs = require('fs');
const dir = process.argv[2];
const js = fs.readFileSync(dir + '/JavaScript.html', 'utf8').replace(/<\/?script>/g, '');
const css = fs.readFileSync(dir + '/Stylesheet.html', 'utf8');
const html = fs.readFileSync(dir + '/Index.html', 'utf8').replace("<?!= include('Stylesheet'); ?>", css).replace("<?!= include('JavaScript'); ?>", '');
const calls = [];
const today = '2026-12-18';
const fixtures = {
  api_bootstrap: () => ({ today, groups: [{ id: 'g1', name: 'Cal, Dee & Eli', people: ['Cal', 'Dee', 'Eli'] }, { id: 'g2', name: 'Ada & Ben', people: [] }], holidays: [{ id: 'h1', title: 'Christmas' }], themes: [{ key: 'sunday supper', label: 'Sunday supper', emoji: '🍲' }], testMode: true, defaultTime: '4:00 PM', backupGroups: ['g1', 'g2'], grandmaGuest: 'Pat' }),
  api_getMonth: () => ({ today, label: 'December 2026', days: [{ date: '2026-12-20', label: 'Sun Dec 20', entries: [{ id: 'e1', status: 'backup', hosts: ['g1'], hostNames: ['Cal'], label: 'Cal (backup)', time: '4:00 PM', type: 'dinner', placeType: 'home' }], away: [], holidays: [] }] }),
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
  check(errors.length === 0, 'no page errors ' + errors.join(';'));
})().catch(e => { console.error(e.message); process.exit(1); });
