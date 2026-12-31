/**
 * XOXO for Grandma: the server side.
 *
 * Runs as Gordon. The Sheet is the database; the family uses the web page
 * (Index.html). Scheduling rules live in Logic.gs.
 *
 * Public functions the page calls start with api_. Functions ending in _
 * are private helpers Google won't let the page call.
 */

const APP_NAME = 'XOXO for Grandma';

const TABS = {
  groups: 'Groups', members: 'Members', entries: 'Entries', blackouts: 'Blackouts',
  notes: 'Dietary notes', holidays: 'Holidays', signups: 'Holiday sign-ups',
  settings: 'Settings', log: 'Log'
};

// Short names used in the code for each column header in the Sheet.
const COLS = {
  groups: { id: 'Group ID', name: 'Group name', kind: 'Kind', backup: 'Default backup', reminders: 'Reminder days before', rundown: 'Monthly rundown', address: 'Home address', theme: 'Favorite theme', active: 'Active' },
  members: { id: 'Member ID', name: 'Name', group: 'Group ID', email: 'Email', notices: 'Gets notices' },
  entries: { id: 'Entry ID', date: 'Date', time: 'Start time', type: 'Type', title: 'Title', hosts: 'Host groups', kind: 'Kind', status: 'Status', placeType: 'Place type', placeName: 'Place name', address: 'Address', ride: 'Ride', driver: 'Driver', pickup: 'Pickup time', meal: 'Meal', surprise: 'Meal is a surprise', coming: "Who's coming", notes: 'Notes', theme: 'Invitation theme', eventId: 'Calendar event ID', createdBy: 'Created by', updated: 'Updated at', cardSent: 'Grandma card sent', guestWelcome: "Grandma's guest welcome", closed: 'Closed to joining' },
  blackouts: { id: 'Blackout ID', who: 'Who', start: 'Start', end: 'End', note: 'Note', source: 'Source' },
  notes: { id: 'Note ID', person: 'Person', group: 'Group ID', note: 'Note', kind: 'Kind', updated: 'Updated' },
  holidays: { date: 'Date', name: 'Name', kind: 'Kind', handling: 'Handling', source: 'Source' },
  signups: { id: 'Row ID', entry: 'Entry ID', rowType: 'Row type', group: 'Group', headcount: 'Headcount', coming: "Who's coming", dish: 'Dish', dishKind: 'Dish kind', note: 'Note', updated: 'Updated' },
  log: { time: 'Time', action: 'Action', group: 'Group', entry: 'Entry ID', emails: 'Emails sent', details: 'Details', key: 'Key' }
};
const DATE_FIELDS = { entries: ['date'], blackouts: ['start', 'end'], holidays: ['date'] };
const TIME_FIELDS = { entries: ['time', 'pickup'] };

const SETTING_DEFAULTS = [
  ['Default time', '4:00 PM', 'Start time for new hugs and backup Sundays.'],
  ['Dinner length (hours)', '2', 'How long each calendar event lasts.'],
  ['Backup group', 'G2', 'Group IDs that cover Sundays nobody claims, with commas between them, like G2, G5. Two or more share the Sunday as a kiss.'],
  ['Weeks to plan ahead', '8', 'How far ahead backup Sundays are added.'],
  ['Rundown day of month', '25', 'The monthly rundown for next month goes out on this day.'],
  ["Grandma's email", '', 'Used only if her cards by email are on.'],
  ["Grandma's guest", '', 'A friend Grandma may bring (their first name). Groups tick a box on a hug, kiss or holiday meal to tell Grandma she is welcome. Leave blank to hide the box.'],
  ["Grandma's Discord user ID", '', 'Her Discord user ID (a long number), so her phone gets notified.'],
  ["Grandma's monthly card", 'on', 'Her card with the month\'s lineup, sent with the rundown.'],
  ["Grandma's per-dinner card", 'on', 'Her invitation before each hug or kiss.'],
  ["Grandma's card days before", '3', 'How many days ahead her invitation goes out.'],
  ["Grandma's cards in Discord", 'on', 'Post her cards in #xoxo-for-grandma.'],
  ["Grandma's cards by email", 'off', 'Also email her cards (needs her email above).'],
  ['Ride nudge after', 'sunset', 'Suggest a ride when a dinner ends after this: sunset, or a time like 6:00 PM.'],
  ['Grandma brings plates, napkins and utensils', 'on', 'Fill this in on holiday sign-ups that are not at a restaurant.'],
  ['Holiday dish check days before', '3', 'Post unclaimed holiday dishes in #xoxo-planning this many days before.'],
  ['Calendar name', APP_NAME, 'Name of the shared calendar the setup creates.'],
  ['Calendar ID', '', 'Filled in by the setup. Leave as is.'],
  ['Test mode', 'on', 'While on, every email goes only to Gordon and Discord posts go only to the test channel link, if set.']
];

// =====================================================================
// Menu, setup and the web page
// =====================================================================

function onOpen() {
  SpreadsheetApp.getUi().createMenu(APP_NAME)
    .addItem('1. Run first-time setup', 'setup')
    .addItem('2. Set the #xoxo-planning link', 'setPlanningWebhook')
    .addItem('3. Set the #xoxo-for-grandma link', 'setGrandmaWebhook')
    .addItem('Set a test channel link (optional)', 'setTestWebhook')
    .addSeparator()
    .addItem('Send a test Discord post', 'sendTestPost')
    .addItem('Plan backup Sundays now', 'nightlyJob')
    .addItem('Run today\'s reminders now', 'dailyJob')
    .addItem('Send Grandma\'s card for the next dinner now', 'sendNextCardNow')
    .addToUi();
}

/** Run once from the menu. Safe to run again. */
function setup() {
  const ss = ss_();
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', ss.getId());
  ss.setSpreadsheetTimeZone('America/Phoenix');
  ensureTabs_();
  const s = settings_(true);

  // The shared calendar, made once in Gordon's account.
  let calId = s['Calendar ID'];
  let cal = calId ? CalendarApp.getCalendarById(calId) : null;
  if (!cal) {
    cal = CalendarApp.createCalendar(s['Calendar name'] || APP_NAME, { timeZone: 'America/Phoenix', color: CalendarApp.Color.PINK });
    setSetting_('Calendar ID', cal.getId());
  }

  // Two daily jobs: planning at 2 AM, reminders and cards at 8 AM.
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['nightlyJob', 'dailyJob'].indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('nightlyJob').timeBased().everyDays(1).atHour(2).inTimezone('America/Phoenix').create();
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(8).inTimezone('America/Phoenix').create();

  nightlyJob();
  log_('setup', '', '', 0, 'Setup ran: tabs checked, calendar ready, 2 daily jobs set.');
  alert_('Setup is done. The calendar "' + cal.getName() + '" is ready, backup Sundays are planned, and the daily jobs are on. Test mode is ' + (isTest_() ? 'ON, so emails only go to you.' : 'off.'));
}

function setPlanningWebhook() { askWebhook_('PLANNING_WEBHOOK', '#xoxo-planning'); }
function setGrandmaWebhook() { askWebhook_('GRANDMA_WEBHOOK', '#xoxo-for-grandma'); }
function setTestWebhook() { askWebhook_('TEST_WEBHOOK', 'a test channel'); }

function askWebhook_(prop, label) {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Discord link for ' + label, 'Paste the webhook URL Discord gave you for ' + label + '. It is kept in the script\'s private settings, not in the Sheet.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const url = r.getResponseText().trim();
  if (!/^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d+\/[\w-]+$/.test(url)) {
    ui.alert('That doesn\'t look like a Discord webhook link. It should start with https://discord.com/api/webhooks/');
    return;
  }
  PropertiesService.getScriptProperties().setProperty(prop, url);
  ui.alert('Saved the link for ' + label + '.');
}

function sendTestPost() {
  const sent = [];
  ['planning', 'grandma'].forEach(ch => {
    const ok = discord_(ch, { content: 'Testing the ' + APP_NAME + ' link for this channel. All good!' }, true);
    sent.push(ch + ': ' + (ok ? 'posted' : 'not set or failed'));
  });
  alert_('Test posts. ' + sent.join('. ') + '. These go out even in test mode.');
}

// The heart icon on the browser tab. It loads from the GitHub repo, so it only
// shows once that repo is public. Until then browsers keep Google's icon.
const FAVICON_URL = 'https://raw.githubusercontent.com/ExploreLearnMake/xoxo-for-grandma/main/icons/favicon-32.png';

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle(APP_NAME)
    .setFaviconUrl(FAVICON_URL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

/**
 * Pulls Stylesheet.html or JavaScript.html into Index.html.
 * Apps Script can't serve .css or .js files, so each lives in its own
 * HTML file and is included by name when the page is built.
 */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/** The name of Grandma's guest when this entry says she's welcome, otherwise ''. */
function guestWelcome_(e) {
  const name = String(settings_()["Grandma's guest"] || '').trim();
  return name && e && yes_(e.guestWelcome) ? name : '';
}

/** The backup groups named in Settings that exist and are active. */
function backupGroups_(s, groups) {
  const ids = Array.isArray(groups) ? groups.map(g => g.id) : Object.keys(groups);
  return XOXO.backupList(s['Backup group']).filter(g => ids.indexOf(g) !== -1);
}

/** A dietary note as the page sees it, with its kind cleaned up and labeled. */
function clientNote_(n) {
  const kind = XOXO.noteKind(n.kind);
  return { id: n.id, person: n.person, note: n.note, kind: kind, label: XOXO.noteLabel(kind) };
}

/** Dietary notes for an email: allergies first and in bold, each with its kind. */
function notesHtml_(notes) {
  const list = XOXO.sortNotes(notes);
  const hasAllergy = list.some(n => XOXO.noteKind(n.kind) === 'allergy');
  return '<p><b>Dietary notes for people coming:</b></p><ul>' + list.map(n => {
    const kind = XOXO.noteKind(n.kind);
    const line = esc_(XOXO.noteLabel(kind)) + ' · ' + esc_(n.person) + ': ' + esc_(n.note);
    return '<li>' + (kind === 'allergy' ? '<b>' + line + '</b>' : line) + '</li>';
  }).join('') + '</ul>' +
    (hasAllergy ? '<p style="color:#8A4200"><b>Someone coming has an allergy.</b> Check ingredients with them before you cook or order, keep their food apart, and label dishes.</p>' : '');
}

// =====================================================================
// API for the page
// =====================================================================

function api_bootstrap() {
  return wrap_(() => bootData_());
}

/** What every page needs: groups with their people's first names, settings, holiday buttons. */
function bootData_() {
  const s = settings_();
  const today = today_();
  const groups = read_('groups').filter(g => yes_(g.active, true));
  const upcoming = read_('entries')
    // Only holiday meals that use the app's sign-up get a front-page button.
    .filter(e => e.type === 'holiday meal' && e.status === 'claimed' && e.date >= today && XOXO.daysBetween(today, e.date) <= 60)
    .filter(e => read_('signups').some(r => r.entry === e.id))
    .sort(byDate_)
    .map(e => ({ id: e.id, date: e.date, title: e.title || 'Holiday meal' }));
  return {
    today: today,
    // People's names (never emails) show on "Which group are you?", so nobody has to guess who is in a group from its name.
    groups: groups.map(g => ({ id: g.id, name: g.name, kind: g.kind, people: read_('members').filter(m => m.group === g.id).map(m => m.name).filter(String) })),
    backupGroups: backupGroups_(s, groups),
    grandmaGuest: s["Grandma's guest"] || '',
    defaultTime: s['Default time'] || '4:00 PM',
    themes: Object.keys(XOXO.THEMES).map(k => ({ key: k, label: XOXO.THEMES[k].label, emoji: XOXO.THEMES[k].emoji })),
    holidays: upcoming,
    upcoming: upcomingData_(8),
    testMode: isTest_()
  };
}

/** The next dinner and the weeks ahead, for the home page and the upcoming list. */
function api_upcoming(weeks) {
  return wrap_(() => upcomingData_(Math.max(1, Math.min(26, +weeks || 8))));
}

function upcomingData_(count) {
  const s = settings_();
  const groups = groupsById_();
  const today = today_();
  const backups = backupGroups_(s, groups);
  const entries = read_('entries');
  const byId = {};
  entries.forEach(e => { byId[e.id] = e; });
  const plain = entries.map(e => ({ id: e.id, date: e.date, status: e.status, type: e.type, hosts: XOXO.splitList(e.hosts) }));
  const names = ids => ids.map(id => groups[id] ? groups[id].name : id);
  const weeks = XOXO.weekOutlook(today, count, plain, blackoutsPlain_(), backups.join(', ')).map(w => ({
    monday: w.monday, sunday: w.sunday, sundayLabel: XOXO.longDate(w.sunday),
    entries: w.entryIds.map(id => Object.assign(clientEntry_(byId[id], groups), { where: whereLine_(byId[id], groups) })),
    covered: w.covered, grandmaAway: w.grandmaAway, need: w.need,
    backupsAway: names(w.backupsAway), backupsFree: names(w.backupsFree)
  }));
  const next = entries.filter(e => e.date >= today && (e.status === 'claimed' || e.status === 'backup')).sort(byDate_)[0];
  return {
    today: today,
    nextUp: next ? Object.assign(clientEntry_(next, groups), { where: whereLine_(next, groups) }) : null,
    weeks: weeks
  };
}

/** Where a dinner is, in a few words for the page ("At Ada & Ben's"). */
function whereLine_(e, groups) {
  if (e.status === 'open') return '';
  const p = placeForPost_(e, groups);
  return p === 'place to be shared' ? 'Place to be shared' : p.charAt(0).toUpperCase() + p.slice(1);
}

/** Adds a column that newer code uses, if the Sheet doesn't have it yet. */
function ensureColumn_(tab, key) {
  if (headerIndex_(tab, sheet_(tab)).idx[key] === -1) ensureTabs_();
}

/** Everything the month view needs for one month. */
function api_getMonth(y, m) {
  return wrap_(() => {
    const groups = groupsById_();
    const days = XOXO.monthDays(y, m);
    const first = days[0], last = days[days.length - 1];
    const entries = read_('entries').filter(e => e.date >= first && e.date <= last && e.status !== 'cancelled');
    const blackouts = read_('blackouts').filter(b => b.start && b.start <= last && (b.end || b.start) >= first);
    const holidays = read_('holidays').filter(h => h.date >= first && h.date <= last);
    return {
      y: y, m: m, label: XOXO.monthName(y, m), today: today_(),
      days: days.map(d => ({
        date: d,
        label: XOXO.shortDate(d),
        entries: entries.filter(e => e.date === d).map(e => clientEntry_(e, groups)),
        away: blackouts.filter(b => XOXO.inRange(d, b.start, b.end)).map(b => ({ who: whoName_(b.who, groups), note: b.note })),
        holidays: holidays.filter(h => h.date === d).map(h => (h.kind === 'birthday' ? '🎂 ' : h.kind === 'anniversary' ? '💞 ' : '') + h.name)
      }))
    };
  });
}

/** Data for the hug or kiss form: members, opt-in notes, recent meals, warnings. */
function api_getFormData(date, groupIds, entryId) {
  return wrap_(() => {
    const groups = groupsById_();
    const s = settings_();
    let entry = null;
    if (entryId) {
      const e = findEntry_(entryId);
      if (!e) throw new Error('That hug or kiss was not found. It may have been removed.');
      entry = clientEntry_(e, groups);
      date = e.date;
      groupIds = uniq_(groupIds.concat(entry.hosts));
    }
    const members = read_('members');
    const membersByGroup = {};
    Object.keys(groups).forEach(gid => {
      membersByGroup[gid] = members.filter(mm => mm.group === gid).map(mm => mm.name);
    });
    const blackouts = read_('blackouts').filter(b => XOXO.inRange(date, b.start, b.end));
    const sameDay = read_('entries').filter(e => e.date === date && e.status === 'claimed' && e.id !== entryId);
    const backupRow = entryId ? null : read_('entries').filter(e => e.date === date && e.status === 'backup')[0];
    return {
      date: date,
      backupHosts: backupRow ? XOXO.splitList(backupRow.hosts).filter(h => groups[h]) : [],
      dateLabel: XOXO.longDate(date),
      entry: entry,
      groups: Object.keys(groups).map(k => ({ id: k, name: groups[k].name, address: groups[k].address || '', active: yes_(groups[k].active, true) })).filter(g => g.active),
      membersByGroup: membersByGroup,
      recentMeals: recentMeals_(6),
      warnings: blackouts.map(b => whoName_(b.who, groups) + (String(b.who).toLowerCase() === 'grandma' ? ' is away' : ' marked this day busy') + (b.note ? ' (' + b.note + ')' : '') + '.')
        .concat(sameDay.map(e => clientEntry_(e, groups).label + ' is already on this day.')),
      sunsetMin: XOXO.sunsetMinutes(date),
      rideNudgeAfter: s['Ride nudge after'] || 'sunset',
      lengthHours: +s['Dinner length (hours)'] || 2,
      defaultTime: s['Default time'] || '4:00 PM'
    };
  });
}

/**
 * Dietary notes for the people checked as coming, plus Grandma's own.
 * The page asks again whenever the list changes, so a note only reaches the
 * page when that person is coming.
 */
function api_notesFor(names) {
  return wrap_(() => XOXO.notesForAttendees(read_('notes'), names || [])
    .map(clientNote_));
}

/**
 * Creates or updates a hug or kiss.
 * p: {id?, actingGroup, date, time, type, title, hosts:[ids], placeType, placeName,
 *     address, saveAddress, ride, driver, pickup, meal, surprise, coming:[names], notes, theme}
 */
function api_saveEntry(p) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const s = settings_();
    if (!p.actingGroup || !groups[p.actingGroup]) throw new Error('Pick your group first.');
    if (!XOXO.isYmd(p.date)) throw new Error('Pick a date.');
    if (p.date < today_()) throw new Error('That date has passed.');
    const hosts = uniq_((p.hosts || []).filter(h => groups[h]));
    if (!hosts.length) throw new Error('Pick at least one group.');
    const time = XOXO.parseTime(p.time);
    if (time === null) throw new Error('Pick a time.');
    const type = p.type === 'holiday meal' ? 'holiday meal' : 'dinner';

    // "Our home" uses the group's saved address; a new one can be saved for next time.
    let address = clean_(p.address);
    if (p.placeType === 'home' && p.saveAddress && address) {
      const g = groups[hosts[0]];
      updateRow_('groups', g._row, { address: address });
    }
    if (p.placeType === 'home' && !address) address = groups[hosts[0]].address || '';

    const fields = {
      date: p.date, time: XOXO.formatTime(time), type: type, title: clean_(p.title),
      hosts: hosts.join(', '), kind: XOXO.kindFor(hosts, type), status: 'claimed',
      placeType: ['home', 'restaurant', 'other'].indexOf(p.placeType) !== -1 ? p.placeType : 'home',
      placeName: clean_(p.placeName), address: address,
      ride: p.ride === 'driver' ? 'driver' : 'Grandma drives herself',
      driver: p.ride === 'driver' ? clean_(p.driver) : '',
      pickup: p.ride === 'driver' && XOXO.parseTime(p.pickup) !== null ? XOXO.formatTime(XOXO.parseTime(p.pickup)) : '',
      meal: clean_(p.meal), surprise: p.surprise ? 'yes' : 'no', guestWelcome: p.guestWelcome ? 'yes' : 'no',
      closed: p.closed ? 'yes' : 'no',
      coming: (p.coming || []).map(clean_).filter(String).join(', '),
      notes: clean_(p.notes), theme: clean_(p.theme) || groups[hosts[0]].theme || '',
      updated: nowText_()
    };

    if (p.closed) ensureColumn_('entries', 'closed');

    let entry, action, before = null;
    if (p.id) {
      entry = findEntry_(p.id);
      if (!entry || entry.status === 'cancelled') throw new Error('That hug or kiss was not found.');
      if (!canChangeWholeEntry_(entry, p.actingGroup)) throw new Error('Only a group on this one can change it.');
      before = Object.assign({}, entry);
      // A new date gets a fresh invitation for Grandma on her usual schedule.
      if (before.date !== fields.date) fields.cardSent = '';
      updateRow_('entries', entry._row, fields);
      entry = findEntry_(p.id);
      action = 'updated';
    } else {
      // Claiming a backup or open Sunday takes over that row instead of adding a second one.
      const placeholder = read_('entries').filter(e => e.date === p.date && (e.status === 'backup' || e.status === 'open'))[0];
      if (placeholder) {
        before = Object.assign({}, placeholder);
        updateRow_('entries', placeholder._row, Object.assign({ createdBy: groups[p.actingGroup].name, cardSent: placeholder.cardSent }, fields));
        entry = findEntry_(placeholder.id);
      } else {
        const id = newId_('E');
        insert_('entries', Object.assign({ id: id, createdBy: groups[p.actingGroup].name }, fields));
        entry = findEntry_(id);
      }
      action = 'claimed';
    }

    syncCalendar_(entry);
    planWeekFor_(entry.date);
    if (before && before.date !== entry.date) planWeekFor_(before.date);

    const ce = clientEntry_(entry, groups);
    if (action === 'updated') announceChange_(before, entry, p.actingGroup, groups);
    if (action === 'claimed') {
      discord_('planning', { content: '💌 ' + groups[p.actingGroup].name + ' ' + (ce.kind === 'kiss' ? 'planned a kiss' : 'claimed a hug') + ' for ' + XOXO.longDate(entry.date) + ' at ' + entry.time + ': ' + ce.hostNames.join(' + ') + ', ' + placeForPost_(entry, groups) + '.' + (ce.closed ? ' It\'s closed, so only the groups on it can add others.' : '') });
    } else if (before && before.hosts !== entry.hosts) {
      discord_('planning', { content: '💌 ' + XOXO.longDate(entry.date) + ' is now ' + ce.label + '.' });
    }
    grandmaChangeIfNeeded_(before, entry, groups);
    log_(action, groups[p.actingGroup].name, entry.id, 0, ce.label + ' on ' + entry.date);
    return { ok: true, id: entry.id };
  }));
}

/** Every group tied to an entry: its hosts, plus groups on a holiday meal's sign-up. */
function groupsOnEntry_(e) {
  const ids = XOXO.splitList(e.hosts);
  if (e.type === 'holiday meal') {
    read_('signups').filter(r => r.entry === e.id && r.group && r.group !== 'Grandma').forEach(r => ids.push(r.group));
  }
  return uniq_(ids);
}

/** Any host can change or cancel a hug or kiss for everyone. A holiday meal belongs to the whole family. */
function canChangeWholeEntry_(e, groupId) {
  return e.type === 'holiday meal' || XOXO.splitList(e.hosts).indexOf(groupId) !== -1;
}

function entryName_(e, dateForName) {
  return e.type === 'holiday meal' ? (e.title || 'The holiday meal') : 'The ' + (e.kind || 'hug') + ' on ' + XOXO.longDate(dateForName || e.date);
}

/**
 * After a change made for everyone: if the date, time or place changed, post it in
 * #xoxo-planning and email every other group on it. Returns how many emails went.
 */
function announceChange_(before, after, actingGroup, groups) {
  if (!before) return 0;
  const changed = ['date', 'time', 'placeType', 'placeName', 'address'].some(k => String(before[k] || '') !== String(after[k] || ''));
  if (!changed) return 0;
  const moved = before.date !== after.date;
  const who = groups[actingGroup] ? groups[actingGroup].name : 'Someone';
  const now = XOXO.longDate(after.date) + ' at ' + after.time + ', ' + placeForPost_(after, groups);
  const line = entryName_(after, before.date) + (moved ? ' moved to ' : ' changed. It\'s now ') + now + '.';
  discord_('planning', { content: '📅 ' + who + ': ' + line + ' ' + appLink_() });
  const to = groupsOnEntry_(after).filter(g => g !== actingGroup).reduce((all, g) => all.concat(groupEmails_(g)), []);
  const html = '<p>' + esc_(who) + ' changed this for everyone. ' + esc_(line) + '</p>' + entryDetailsHtml_(after, groups) + linkHtml_();
  const sent = mail_(to, (moved ? 'Moved: ' : 'Changed: ') + (after.type === 'holiday meal' ? (after.title || 'Holiday meal') : 'Grandma\'s ' + (after.kind || 'hug')) + ' is now ' + XOXO.longDate(after.date), html);
  log_(moved ? 'moved' : 'changed', who, after.id, sent, line);
  return sent;
}

/** Changes a holiday meal's details for everyone: name, date, time, host and place. */
function api_updateHoliday(p) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const e = findEntry_(p.id);
    if (!e || e.type !== 'holiday meal' || e.status === 'cancelled') throw new Error('That holiday meal was not found.');
    if (!groups[p.actingGroup]) throw new Error('Pick your group first.');
    const title = clean_(p.title);
    if (!title) throw new Error('Name the holiday meal, like "Easter dinner".');
    if (!XOXO.isYmd(p.date) || p.date < today_()) throw new Error('Pick a date that hasn\'t passed.');
    if (!groups[p.host]) throw new Error('Pick the host group.');
    const time = XOXO.parseTime(p.time);
    if (time === null) throw new Error('Pick a time.');
    const placeType = ['home', 'restaurant', 'other'].indexOf(p.placeType) !== -1 ? p.placeType : 'home';
    const before = Object.assign({}, e);
    const upd = {
      title: title, date: p.date, time: XOXO.formatTime(time), hosts: p.host, placeType: placeType,
      placeName: clean_(p.placeName), address: clean_(p.address) || (placeType === 'home' ? groups[p.host].address || '' : ''),
      meal: clean_(p.meal), notes: clean_(p.notes), guestWelcome: p.guestWelcome ? 'yes' : 'no', updated: nowText_()
    };
    if (before.date !== p.date) upd.cardSent = '';
    updateRow_('entries', e._row, upd);
    const after = findEntry_(e.id);
    syncCalendar_(after);
    planWeekFor_(after.date);
    if (before.date !== after.date) planWeekFor_(before.date);
    announceChange_(before, after, p.actingGroup, groups);
    grandmaChangeIfNeeded_(before, after, groups);
    log_('holiday updated', groups[p.actingGroup].name, e.id, 0, title);
    return { ok: true, id: e.id };
  }));
}

/**
 * Cancels a hug, kiss or holiday meal for everyone at once: takes it off the
 * calendar, tells every group on it, and lets Grandma know if she was invited.
 * If that leaves the week without a hug, the backup Sunday comes back.
 */
function api_cancelEntry(id, actingGroup, reason) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const e = findEntry_(id);
    if (!e || e.status === 'cancelled') throw new Error('That one was not found. It may already be cancelled.');
    if (e.status !== 'claimed') throw new Error('Only a planned hug, kiss or holiday meal can be cancelled.');
    if (!groups[actingGroup]) throw new Error('Pick your group first.');
    if (!canChangeWholeEntry_(e, actingGroup)) throw new Error('Only a group on this one can cancel it.');
    const before = Object.assign({}, e);
    const tell = groupsOnEntry_(e).filter(g => g !== actingGroup);
    updateRow_('entries', e._row, { status: 'cancelled', updated: nowText_() });
    const after = findEntry_(id);
    syncCalendar_(after);
    planWeekFor_(e.date);
    const who = groups[actingGroup].name;
    const why = clean_(reason);
    const line = entryName_(e) + ' is cancelled for everyone.' + (why ? ' ' + who + ' says: ' + why : '');
    discord_('planning', { content: '🚫 ' + line + ' ' + appLink_() });
    const html = '<p>' + esc_(who) + ' cancelled this for everyone.</p><p>' + esc_(line) + '</p>' + linkHtml_();
    const sent = mail_(tell.reduce((all, g) => all.concat(groupEmails_(g)), []), 'Cancelled: ' + (e.type === 'holiday meal' ? (e.title || 'Holiday meal') : 'Grandma\'s ' + e.kind) + ' on ' + XOXO.longDate(e.date), html);
    grandmaChangeIfNeeded_(before, after, groups);
    log_('cancelled', who, id, sent, line);
    return { ok: true };
  }));
}

/** Up to 3 Sundays to move a hug or kiss to, the ones that need someone first in line by date. */
function api_moveOptions(id, groupId) {
  return wrap_(() => {
    const groups = groupsById_();
    const s = settings_();
    const e = findEntry_(id);
    if (!e || e.status !== 'claimed' || e.type === 'holiday meal') return { options: [] };
    const backups = backupGroups_(s, groups);
    const plain = read_('entries').map(x => ({ id: x.id, date: x.date, status: x.status, type: x.type, hosts: XOXO.splitList(x.hosts) }));
    const weeks = XOXO.weekOutlook(today_(), 8, plain, blackoutsPlain_(), backups.join(', '));
    const names = ids => ids.map(g => groups[g] ? groups[g].name : g);
    const options = XOXO.moveOptions(weeks, XOXO.splitList(e.hosts), blackoutsPlain_(), e.date, 3).map(o => {
      const away = names(o.backupsAway), free = names(o.backupsFree);
      return {
        date: o.date, label: XOXO.longDate(o.date), hot: o.need === 'open' || away.length > 0,
        why: o.need === 'open' ? 'Nobody has it yet.'
          : away.length ? XOXO.joinNames(away) + (manyPeople_(away) ? ' are' : ' is') + ' away, so only ' + XOXO.joinNames(free) + (manyPeople_(free) ? ' have' : ' has') + ' it.'
          : 'Only the backup groups have it.'
      };
    });
    return { options: options };
  });
}

/** Moves a hug or kiss to another day, keeping its time and details. Everyone on it is told. */
function api_moveEntry(id, actingGroup, newDate) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const e = findEntry_(id);
    if (!e || e.status !== 'claimed') throw new Error('That one was not found. It may have been cancelled.');
    if (!groups[actingGroup]) throw new Error('Pick your group first.');
    if (!canChangeWholeEntry_(e, actingGroup)) throw new Error('Only a group on this one can move it.');
    if (!XOXO.isYmd(newDate) || newDate < today_()) throw new Error('Pick a date that hasn\'t passed.');
    if (newDate === e.date) return { ok: true, id: id };
    const before = Object.assign({}, e);
    // A fresh invitation goes to Grandma before the new day.
    updateRow_('entries', e._row, { date: newDate, cardSent: '', updated: nowText_() });
    const after = findEntry_(id);
    syncCalendar_(after);
    // The new week drops its backup Sunday; the old week gets one back if it needs it.
    planWeekFor_(after.date);
    planWeekFor_(before.date);
    announceChange_(before, after, actingGroup, groups);
    grandmaChangeIfNeeded_(before, after, groups);
    return { ok: true, id: id };
  }));
}

/** Adds a group to someone's hug, which makes it a kiss. */
function api_joinEntry(id, groupId) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const e = findEntry_(id);
    if (!e || !groups[groupId]) throw new Error('Not found.');
    if (e.status !== 'claimed') throw new Error('Only a claimed hug can be joined. You can claim this day instead.');
    const hosts = XOXO.splitList(e.hosts);
    if (hosts.indexOf(groupId) !== -1) return { ok: true };
    if (yes_(e.closed, false)) throw new Error('This one is closed. A group on it can add your group, or you can plan another day.');
    const before = Object.assign({}, e);
    hosts.push(groupId);
    updateRow_('entries', e._row, { hosts: hosts.join(', '), kind: XOXO.kindFor(hosts, e.type), updated: nowText_() });
    const after = findEntry_(id);
    syncCalendar_(after);
    discord_('planning', { content: '💋 ' + groups[groupId].name + ' joined ' + XOXO.longDate(e.date) + '. It\'s a kiss now: ' + clientEntry_(after, groups).hostNames.join(' + ') + '.' });
    grandmaChangeIfNeeded_(before, after, groups);
    log_('joined', groups[groupId].name, id, 0, 'Now ' + after.hosts);
    return { ok: true };
  }));
}

/** A host group drops a day, or leaves a kiss. */
function api_dropEntry(id, groupId) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const s = settings_();
    const e = findEntry_(id);
    if (!e) throw new Error('Not found.');
    const before = Object.assign({}, e);
    const ent = { date: e.date, type: e.type, status: e.status, hosts: XOXO.splitList(e.hosts) };
    const res = XOXO.afterDrop(ent, groupId, blackoutsPlain_(), backupGroups_(s, groups));
    const upd = { status: res.status, hosts: res.hosts.join(', '), kind: XOXO.kindFor(res.hosts, e.type), updated: nowText_() };
    if (res.status === 'backup') Object.assign(upd, { time: s['Default time'] || '4:00 PM', placeType: 'home', placeName: '', address: '', meal: '', surprise: 'no', guestWelcome: 'no', notes: '', coming: '', ride: 'Grandma drives herself', driver: '', pickup: '', theme: '' });
    updateRow_('entries', e._row, upd);
    const after = findEntry_(id);
    syncCalendar_(after);

    const name = groups[groupId] ? groups[groupId].name : 'A group';
    const day = XOXO.longDate(e.date);
    let msg;
    if (res.status === 'backup' && e.status === 'backup') msg = name + " can't make the backup Sunday on " + day + '. ' + XOXO.joinNames(res.hosts.map(h => groups[h].name)) + ' still have it unless someone takes it.';
    else if (res.hosts.length && res.status === 'claimed') msg = name + ' left the kiss on ' + day + '. ' + clientEntry_(after, groups).hostNames.join(' + ') + ' still have it.';
    else if (res.status === 'backup') msg = day + ' is open. ' + XOXO.joinNames(res.hosts.map(h => groups[h].name)) + ' have it unless someone takes it.';
    else if (res.status === 'open') msg = day + ' is open and nobody has it yet. Can someone give Grandma this hug?';
    else msg = name + ' dropped ' + day + '.';
    discord_('planning', { content: '📅 ' + msg + ' ' + appLink_() });
    grandmaChangeIfNeeded_(before, after, groups);
    // Logged before re-planning the week, so the planner knows this group left on purpose.
    log_('dropped', name, id, 0, msg, 'left:' + id + ':' + groupId);
    planWeekFor_(e.date);
    return { ok: true };
  }));
}

/** Hands a day to another group that already agreed (in Discord). Only the new group is emailed. */
function api_handOff(id, fromGroup, toGroup) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const e = findEntry_(id);
    if (!e || !groups[toGroup]) throw new Error('Not found.');
    const before = Object.assign({}, e);
    const hosts = XOXO.splitList(e.hosts).map(h => h === fromGroup ? toGroup : h);
    if (hosts.indexOf(toGroup) === -1) hosts.push(toGroup);
    const finalHosts = uniq_(hosts);
    const upd = { hosts: finalHosts.join(', '), kind: XOXO.kindFor(finalHosts, e.type), status: 'claimed', updated: nowText_() };
    if (e.placeType === 'home') Object.assign(upd, { address: groups[toGroup].address || '', placeName: '' });
    updateRow_('entries', e._row, upd);
    const after = findEntry_(id);
    syncCalendar_(after);
    planWeekFor_(e.date);
    const fromName = groups[fromGroup] ? groups[fromGroup].name : 'Another group';
    const html = '<p>' + esc_(fromName) + ' handed you ' + esc_(XOXO.longDate(e.date)) + ' at ' + esc_(e.time) + '.</p>' + entryDetailsHtml_(after, groups) + linkHtml_();
    const sent = mail_(groupEmails_(toGroup), 'You have Grandma\'s ' + after.kind + ' on ' + XOXO.longDate(e.date), html);
    discord_('planning', { content: '🔁 ' + fromName + ' handed ' + XOXO.longDate(e.date) + ' to ' + groups[toGroup].name + '.' });
    grandmaChangeIfNeeded_(before, after, groups);
    log_('handed off', fromName, id, sent, 'To ' + groups[toGroup].name);
    return { ok: true };
  }));
}

/** One group's settings, members, blackouts and their opt-in notes. */
function api_getGroup(groupId) {
  return wrap_(() => groupData_(groupId));
}

function groupData_(groupId) {
  const groups = groupsById_();
  const g = groups[groupId];
  if (!g) throw new Error('Group not found.');
  return {
    group: { id: g.id, name: g.name, address: g.address || '', reminders: String(g.reminders || '7'), rundown: yes_(g.rundown, true), theme: g.theme || '' },
    members: read_('members').filter(m => m.group === groupId).map(m => ({ id: m.id, name: m.name, email: m.email, notices: yes_(m.notices, true) })),
    blackouts: read_('blackouts').filter(b => b.who === groupId && (b.end || b.start) >= today_()).sort((a, b) => a.start < b.start ? -1 : 1)
      .map(b => ({ id: b.id, start: b.start, end: b.end || b.start, note: b.note })),
    notes: XOXO.sortNotes(read_('notes').filter(n => n.group === groupId)).map(clientNote_)
  };
}

/** Saves "My group". Gordon gets a heads-up when emails change. */
function api_saveGroup(p) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const g = groups[p.id];
    if (!g) throw new Error('Group not found.');
    const name = clean_(p.name) || g.name;
    updateRow_('groups', g._row, {
      name: name, address: clean_(p.address), reminders: clean_(p.reminders) || '7',
      rundown: p.rundown ? 'yes' : 'no', theme: clean_(p.theme)
    });
    const changed = saveMembers_(p.id, p.members || []);
    if (changed.length) headsUp_('Emails changed for ' + name, changed);
    log_('group saved', name, '', 0, changed.length ? 'Emails changed' : '');
    // Sends the fresh page data back in the same trip, so the page doesn't make two more calls after saving.
    return { ok: true, group: groupData_(p.id), boot: bootData_() };
  }));
}

/** "Add your group", for adult grandkids. No approval step; Gordon gets a heads-up. */
function api_addGroup(p) {
  return wrap_(() => withLock_(() => {
    const name = clean_(p.name);
    if (!name) throw new Error('Give your group a name.');
    const groups = groupsById_();
    if (Object.keys(groups).some(k => groups[k].name.toLowerCase() === name.toLowerCase())) throw new Error('A group with that name already exists.');
    const id = nextGroupId_(groups);
    insert_('groups', { id: id, name: name, kind: 'grandkid', backup: 'no', reminders: '7', rundown: 'yes', address: clean_(p.address), theme: '', active: 'yes' });
    const changed = saveMembers_(id, p.members || []);
    headsUp_('New group added: ' + name, ['Members: ' + (p.members || []).map(m => clean_(m.name)).filter(String).join(', ')].concat(changed));
    discord_('planning', { content: '👋 Welcome ' + name + '! They just joined ' + APP_NAME + '.' });
    log_('group added', name, '', 0, '');
    return { ok: true, id: id };
  }));
}

/** Blackout dates for Grandma ("Grandma") or a group (its ID). */
function api_saveBlackout(p) {
  return wrap_(() => withLock_(() => {
    if (!XOXO.isYmd(p.start)) throw new Error('Pick a start date.');
    const end = XOXO.isYmd(p.end) ? p.end : p.start;
    if (end < p.start) throw new Error('The end date is before the start date.');
    const who = p.who === 'Grandma' ? 'Grandma' : p.who;
    if (who !== 'Grandma' && !groupsById_()[who]) throw new Error('Group not found.');
    insert_('blackouts', { id: newId_('B'), who: who, start: p.start, end: end, note: clean_(p.note), source: 'manual' });
    planRange_(p.start, end);
    log_('blackout added', who, '', 0, p.start + ' to ' + end);
    return { ok: true };
  }));
}

function api_deleteBlackout(id) {
  return wrap_(() => withLock_(() => {
    const b = read_('blackouts').filter(x => x.id === id)[0];
    if (!b) return { ok: true };
    deleteRows_('blackouts', [b._row]);
    planRange_(b.start, b.end || b.start);
    log_('blackout removed', b.who, '', 0, b.start);
    return { ok: true };
  }));
}

/**
 * Dietary and allergy notes are opt-in: each person adds their own (or
 * Grandma's, by the family). A note shows on an event only when that
 * person is coming, and never in Discord.
 */
function api_saveNote(p) {
  return wrap_(() => withLock_(() => {
    const person = clean_(p.person), note = clean_(p.note);
    if (!person || !note) throw new Error('Pick a person and write the note.');
    const kind = ['allergy', 'avoid', 'preference'].indexOf(p.kind) !== -1 ? p.kind : 'preference';
    const group = person.toLowerCase() === 'grandma' ? 'GRANDMA' : clean_(p.group);
    if (p.id) {
      const n = read_('notes').filter(x => x.id === p.id)[0];
      if (n) updateRow_('notes', n._row, { person: person, group: group, note: note, kind: kind, updated: nowText_() });
    } else {
      insert_('notes', { id: newId_('N'), person: person, group: group, note: note, kind: kind, updated: nowText_() });
    }
    log_('note saved', group, '', 0, 'Note for one person');
    return { ok: true };
  }));
}

function api_deleteNote(id) {
  return wrap_(() => withLock_(() => {
    const n = read_('notes').filter(x => x.id === id)[0];
    if (n) deleteRows_('notes', [n._row]);
    log_('note removed', n ? n.group : '', '', 0, '');
    return { ok: true };
  }));
}

/** Grandma info: her away dates, her notes and the holidays list. */
function api_getGrandma() {
  return wrap_(() => ({
    blackouts: read_('blackouts').filter(b => String(b.who).toLowerCase() === 'grandma' && (b.end || b.start) >= today_())
      .sort((a, b) => a.start < b.start ? -1 : 1).map(b => ({ id: b.id, start: b.start, end: b.end || b.start, note: b.note })),
    notes: XOXO.sortNotes(read_('notes').filter(n => String(n.person).toLowerCase() === 'grandma')).map(clientNote_),
    holidays: read_('holidays').filter(h => h.date >= today_()).sort(byDate_).slice(0, 20).map(h => ({ date: h.date, label: XOXO.shortDate(h.date), name: h.name, kind: h.kind }))
  }));
}

function api_addHoliday(p) {
  return wrap_(() => withLock_(() => {
    if (!XOXO.isYmd(p.date) || !clean_(p.name)) throw new Error('Give the holiday a date and a name.');
    insert_('holidays', { date: p.date, name: clean_(p.name), kind: ['birthday', 'anniversary'].indexOf(p.kind) !== -1 ? p.kind : 'holiday', handling: 'separate event', source: 'manual' });
    return { ok: true };
  }));
}

/** Plan a holiday meal: one big kiss with its own sign-up page. */
function api_createHoliday(p) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const s = settings_();
    const title = clean_(p.title);
    if (!title) throw new Error('Name the holiday meal, like "Easter dinner".');
    if (!XOXO.isYmd(p.date) || p.date < today_()) throw new Error('Pick a date that hasn\'t passed.');
    if (!groups[p.host]) throw new Error('Pick the host group.');
    const time = XOXO.parseTime(p.time);
    if (time === null) throw new Error('Pick a time.');
    const placeType = ['home', 'restaurant', 'other'].indexOf(p.placeType) !== -1 ? p.placeType : 'home';
    const id = newId_('E');
    insert_('entries', {
      id: id, date: p.date, time: XOXO.formatTime(time), type: 'holiday meal', title: title,
      hosts: p.host, kind: 'kiss', status: 'claimed', placeType: placeType,
      placeName: clean_(p.placeName), address: clean_(p.address) || (placeType === 'home' ? groups[p.host].address || '' : ''),
      ride: 'Grandma drives herself', meal: clean_(p.meal), surprise: 'no', notes: clean_(p.notes),
      guestWelcome: p.guestWelcome ? 'yes' : 'no', theme: 'holiday', createdBy: groups[p.actingGroup] ? groups[p.actingGroup].name : '', updated: nowText_()
    });
    // What the host needs, one sign-up slot per line.
    String(p.needed || '').split('\n').map(clean_).filter(String).forEach(line => {
      insert_('signups', { id: newId_('S'), entry: id, rowType: 'dish', group: '', dish: line, dishKind: guessDishKind_(line), updated: nowText_() });
    });
    if (placeType !== 'restaurant' && yes_(s['Grandma brings plates, napkins and utensils'], true)) {
      insert_('signups', { id: newId_('S'), entry: id, rowType: 'dish', group: 'Grandma', dish: 'Plates, napkins and utensils', dishKind: 'supplies', updated: nowText_() });
    }
    const e = findEntry_(id);
    syncCalendar_(e);
    planWeekFor_(e.date);
    discord_('planning', { content: '🎉 The sign-up for ' + title + ' is open: ' + XOXO.longDate(e.date) + ' at ' + e.time + ', hosted by ' + groups[p.host].name + '. Add your headcount and pick a dish: ' + appLink_() });
    log_('holiday created', groups[p.host].name, id, 0, title);
    return { ok: true, id: id };
  }));
}

/** The holiday sign-up page. */
function api_getHoliday(entryId) {
  return wrap_(() => {
    const groups = groupsById_();
    const e = findEntry_(entryId);
    if (!e) throw new Error('That holiday meal was not found.');
    const rows = read_('signups').filter(r => r.entry === entryId);
    const heads = rows.filter(r => r.rowType === 'headcount');
    const coming = [];
    heads.forEach(h => XOXO.splitList(h.coming).forEach(n => coming.push(n)));
    const notes = XOXO.notesForAttendees(read_('notes'), coming);
    const members = read_('members');
    const membersByGroup = {};
    Object.keys(groups).forEach(gid => { membersByGroup[gid] = members.filter(m => m.group === gid).map(m => m.name); });
    return {
      entry: clientEntry_(e, groups),
      total: heads.reduce((t, h) => t + (+h.headcount || 0), 0),
      headcounts: heads.map(h => ({ group: h.group, groupName: whoName_(h.group, groups), headcount: +h.headcount || 0, coming: XOXO.splitList(h.coming) })),
      dishes: rows.filter(r => r.rowType === 'dish').map(r => ({ id: r.id, dish: r.dish, kind: r.dishKind, note: r.note, group: r.group, groupName: r.group ? whoName_(r.group, groups) : '' })),
      notes: notes.map(clientNote_),
      membersByGroup: membersByGroup
    };
  });
}

function api_saveHeadcount(entryId, groupId, count, comingNames) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    if (!groups[groupId]) throw new Error('Pick your group first.');
    const n = Math.max(0, Math.min(99, Math.round(+count || 0)));
    const coming = (comingNames || []).map(clean_).filter(String).join(', ');
    const row = read_('signups').filter(r => r.entry === entryId && r.rowType === 'headcount' && r.group === groupId)[0];
    if (row) updateRow_('signups', row._row, { headcount: n, coming: coming, updated: nowText_() });
    else insert_('signups', { id: newId_('S'), entry: entryId, rowType: 'headcount', group: groupId, headcount: n, coming: coming, updated: nowText_() });
    log_('headcount', groups[groupId].name, entryId, 0, String(n));
    return { ok: true };
  }));
}

function api_claimDish(rowId, groupId, release) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    const r = read_('signups').filter(x => x.id === rowId)[0];
    if (!r) throw new Error('Not found.');
    if (release) {
      if (r.group !== groupId) throw new Error('Only the group that picked it can let it go.');
      updateRow_('signups', r._row, { group: '', updated: nowText_() });
    } else {
      if (r.group && r.group !== groupId) throw new Error(whoName_(r.group, groups) + ' already picked this one.');
      updateRow_('signups', r._row, { group: groupId, updated: nowText_() });
    }
    return { ok: true };
  }));
}

function api_addDish(entryId, groupId, dish, kind, note) {
  return wrap_(() => withLock_(() => {
    const groups = groupsById_();
    if (!groups[groupId]) throw new Error('Pick your group first.');
    if (!clean_(dish)) throw new Error('Name the dish.');
    const same = read_('signups').filter(r => r.entry === entryId && r.rowType === 'dish' && String(r.dish).trim().toLowerCase() === clean_(dish).toLowerCase());
    if (same.length) throw new Error('Someone already listed that dish.');
    insert_('signups', { id: newId_('S'), entry: entryId, rowType: 'dish', group: groupId, dish: clean_(dish), dishKind: clean_(kind) || guessDishKind_(dish), note: clean_(note), updated: nowText_() });
    return { ok: true };
  }));
}

// =====================================================================
// Daily jobs
// =====================================================================

/** 2 AM: keeps a hug in every week (backup Sundays), and a weekly "all is well" note. */
function nightlyJob() {
  withLock_(() => {
    const s = settings_();
    const weeks = Math.max(1, Math.min(26, +s['Weeks to plan ahead'] || 8));
    XOXO.weekMondays(today_(), weeks).forEach(mon => planWeek_(mon));
    // Keeps every upcoming calendar event current: rows typed straight into the Sheet
    // (like this year's Christmas) get an event, and guest lists catch up after email
    // changes or when test mode is turned off.
    const today = today_();
    read_('entries').filter(e => e.date >= today && (e.status === 'claimed' || e.status === 'backup'))
      .forEach(e => { try { syncCalendar_(e); } catch (err) { log_('calendar error', '', e.id, 0, String(err.message || err)); } });
  });
  if (XOXO.dayOfWeek(today_()) === 1) allIsWell_();
}

/** 8 AM: host reminders, Grandma's cards, holiday dish checks and the monthly rundown. */
function dailyJob() {
  const s = settings_();
  const today = today_();
  const groups = groupsById_();
  const keys = logKeys_();
  const upcoming = read_('entries').filter(e => e.date >= today && (e.status === 'claimed' || e.status === 'backup')).sort(byDate_);

  // Host reminders, on each group's own days.
  upcoming.forEach(e => {
    XOXO.splitList(e.hosts).forEach(gid => {
      const g = groups[gid];
      if (!g) return;
      const days = XOXO.reminderDays(g.reminders);
      const diff = XOXO.daysBetween(today, e.date);
      const key = 'remind|' + e.id + '|' + gid + '|' + diff;
      if (!XOXO.reminderDue(e.date, today, days) || keys[key]) return;
      const subject = 'Reminder: your ' + (e.type === 'holiday meal' ? (e.title || 'holiday meal') : e.kind) + ' for Grandma is ' + XOXO.longDate(e.date);
      const sent = mail_(groupEmails_(gid), subject, reminderHtml_(e, groups, s));
      log_('reminder', g.name, e.id, sent, diff + ' days before', key);
    });
  });

  // Grandma's invitation before each hug or kiss.
  if (yes_(s["Grandma's per-dinner card"], true)) {
    const before = +s["Grandma's card days before"] || 3;
    upcoming.forEach(e => {
      if (!XOXO.grandmaCardDue(e.date, today, before, !!e.cardSent)) return;
      sendGrandmaCard_(e, groups, s);
      updateRow_('entries', e._row, { cardSent: today });
    });
  }

  // Mondays: this week's lineup and the Sundays that could use someone, in #xoxo-planning.
  if (XOXO.dayOfWeek(today) === 1 && !keys['monday|' + today]) {
    discord_('planning', { content: mondayPost_() });
    log_('monday post', '', '', 0, today, 'monday|' + today);
  }

  // Holiday meals: post dishes nobody has picked, a few days before.
  const dishDays = +s['Holiday dish check days before'] || 3;
  upcoming.filter(e => e.type === 'holiday meal' && XOXO.daysBetween(today, e.date) === dishDays).forEach(e => {
    const key = 'dishes|' + e.id;
    if (keys[key]) return;
    const open = read_('signups').filter(r => r.entry === e.id && r.rowType === 'dish' && !r.group).map(r => r.dish);
    if (open.length) discord_('planning', { content: '🍽️ ' + (e.title || 'The holiday meal') + ' is ' + XOXO.longDate(e.date) + '. Still needed: ' + open.join(', ') + '. Pick one here: ' + appLink_() });
    log_('dish check', '', e.id, 0, open.length + ' open', key);
  });

  // Monthly rundown for next month.
  if (XOXO.rundownDue(today, s['Rundown day of month'])) {
    const p = XOXO.parseYmd(today);
    const nm = XOXO.nextMonth(p.y, p.m);
    const key = 'rundown|' + nm.y + '-' + nm.m;
    if (!keys[key]) {
      const sent = sendRundown_(nm.y, nm.m, groups, s);
      if (sent !== null) log_('rundown', '', '', sent, XOXO.monthName(nm.y, nm.m), key);
    }
  }
}

// =====================================================================
// Scheduling helpers
// =====================================================================

function planWeekFor_(date) { planWeek_(XOXO.mondayOf(date)); }

function planRange_(start, end) {
  let mon = XOXO.mondayOf(start);
  const last = XOXO.mondayOf(end || start);
  for (let i = 0; i < 60 && mon <= last; i++) { planWeek_(mon); mon = XOXO.addDays(mon, 7); }
}

/** Applies Logic.planWeek to the Sheet and the calendar for one week. */
function planWeek_(monday) {
  const s = settings_();
  const groups = groupsById_();
  const backup = backupGroups_(s, groups);
  const entries = read_('entries');
  // Groups that dropped a day, so a backup group that left a backup Sunday isn't put back on it.
  const left = {};
  read_('log').forEach(l => {
    const m = /^left:([^:]+):(.+)$/.exec(String(l.key || ''));
    if (m) (left[m[1]] = left[m[1]] || []).push(m[2]);
  });
  const plain = entries.map(e => ({ id: e.id, date: e.date, status: e.status, hosts: XOXO.splitList(e.hosts), left: left[e.id] || [] }));
  const r = XOXO.planWeek(monday, plain, blackoutsPlain_(), backup, today_());
  if (r.skipped) return;
  const byId = {};
  entries.forEach(e => { byId[e.id] = e; });

  if (r.convertId) {
    const e = byId[r.convertId];
    const hosts = r.want === 'backup' ? r.backupHosts : [];
    updateRow_('entries', e._row, { status: r.want, hosts: hosts.join(', '), kind: XOXO.kindFor(hosts, 'dinner'), updated: nowText_() });
    syncCalendar_(findEntry_(e.id));
    if (r.want === 'open') postOpenSunday_(r.sunday);
  }
  if (r.rehostId) {
    const e = byId[r.rehostId];
    updateRow_('entries', e._row, { hosts: r.backupHosts.join(', '), kind: XOXO.kindFor(r.backupHosts, 'dinner'), updated: nowText_() });
    syncCalendar_(findEntry_(e.id));
  }
  if (r.createStatus) {
    const id = newId_('E');
    const hosts = r.createStatus === 'backup' ? r.backupHosts : [];
    insert_('entries', {
      id: id, date: r.sunday, time: s['Default time'] || '4:00 PM', type: 'dinner',
      hosts: hosts.join(', '), kind: XOXO.kindFor(hosts, 'dinner'), status: r.createStatus,
      placeType: 'home', ride: 'Grandma drives herself', surprise: 'no',
      createdBy: 'automatic', updated: nowText_()
    });
    syncCalendar_(findEntry_(id));
    if (r.createStatus === 'open') postOpenSunday_(r.sunday);
    log_(r.createStatus === 'backup' ? 'backup added' : 'open Sunday', hosts.map(h => groups[h].name).join(' + '), id, 0, r.sunday);
  }
  // Remove placeholders the week no longer needs (deleting from the bottom up).
  const rows = r.removeIds.map(id => byId[id]).filter(Boolean);
  rows.forEach(e => { if (e.eventId) deleteEvent_(e.eventId); });
  if (rows.length) {
    deleteRows_('entries', rows.map(e => e._row));
    log_('backup removed', '', rows.map(e => e.id).join(', '), 0, 'Week of ' + monday + ' is covered or skipped');
  }
}

/** The Monday note in #xoxo-planning. Names and days only, never emails or dietary notes. */
function mondayPost_() {
  const data = upcomingData_(6);
  const lines = ['📋 **This week with Grandma**'];
  const week = data.weeks[0];
  const planned = week.entries.filter(e => e.status !== 'open');
  if (planned.length) planned.forEach(e => lines.push('• ' + XOXO.shortDate(e.date) + ' at ' + e.time + ': ' + e.label + (e.where ? ', ' + e.where.charAt(0).toLowerCase() + e.where.slice(1) : '') + (e.closed ? ' (closed)' : '')));
  else if (week.grandmaAway) lines.push('• Grandma is away this Sunday.');
  else lines.push('• Nobody has ' + week.sundayLabel + ' yet.');

  const help = data.weeks.filter(w => w.need === 'open' || (w.need === 'backup' && w.backupsAway.length));
  if (help.length) {
    lines.push('', '🙋 **Sundays that could use you**');
    help.forEach(w => lines.push('• ' + w.sundayLabel + ': ' + (w.need === 'open'
      ? 'nobody has it yet.'
      : XOXO.joinNames(w.backupsAway) + (manyPeople_(w.backupsAway) ? ' are' : ' is') + ' away, so ' + XOXO.joinNames(w.backupsFree) + (manyPeople_(w.backupsFree) ? ' have' : ' has') + ' it as a backup.')));
  }
  const plainBackups = data.weeks.filter(w => w.need === 'backup' && !w.backupsAway.length).length;
  if (plainBackups) lines.push('', 'Plus ' + plainBackups + ' backup Sunday' + (plainBackups === 1 ? '' : 's') + ' in the next 6 weeks that anyone can claim.');
  lines.push('', 'Claim a day here: ' + appLink_());
  return lines.join('\n');
}

/** "Ada & Ben are", "Cal is": a group name with & or "and" in it, or several groups, takes "are". */
function manyPeople_(names) { return names.length > 1 || /&| and /.test(names[0] || ''); }

function postOpenSunday_(sunday) {
  const key = 'open|' + sunday;
  if (logKeys_()[key]) return;
  discord_('planning', { content: '📅 ' + XOXO.longDate(sunday) + ' is open and nobody has it yet. Can someone give Grandma this hug? ' + appLink_() });
  log_('open posted', '', '', 0, sunday, key);
}

function blackoutsPlain_() {
  return read_('blackouts').map(b => ({ who: b.who, start: b.start, end: b.end || b.start }));
}

// =====================================================================
// Calendar
// =====================================================================

function calendar_() {
  const id = settings_()['Calendar ID'];
  return id ? CalendarApp.getCalendarById(id) : null;
}

/** Keeps one calendar event per hug or kiss, with the host groups as guests. */
function syncCalendar_(e) {
  try {
    const cal = calendar_();
    if (!cal || !e) return;
    if (e.status === 'cancelled' || e.status === 'open') {
      if (e.eventId) { deleteEvent_(e.eventId); updateRow_('entries', e._row, { eventId: '' }); }
      return;
    }
    const groups = groupsById_();
    const s = settings_();
    const ce = clientEntry_(e, groups);
    const startMin = XOXO.parseTime(e.time) !== null ? XOXO.parseTime(e.time) : 960;
    const start = XOXO.phoenixDate(e.date, startMin);
    const end = new Date(start.getTime() + (+s['Dinner length (hours)'] || 2) * 3600000);
    let title = e.type === 'holiday meal' ? (e.title || 'Holiday meal') + ' (kiss)' : (e.kind === 'kiss' ? 'Kiss: ' : 'Hug: ') + ce.hostNames.join(' + ');
    if (e.status === 'backup') title += ' (backup)';
    const desc = [
      'Hosts: ' + ce.hostNames.join(', '),
      e.meal ? 'Meal: ' + e.meal + (yes_(e.surprise) ? ' (a surprise for Grandma)' : '') : '',
      e.ride === 'driver' && e.driver ? 'Ride: ' + e.driver + (e.pickup ? ' picks Grandma up at ' + e.pickup : '') : '',
      e.notes ? 'Notes: ' + e.notes : '',
      guestWelcome_(e) ? guestWelcome_(e) + ' is welcome to come.' : '',
      '',
      'Change or drop it here: ' + appLink_()
    ].filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== '')).join('\n');
    const location = e.address || e.placeName || '';
    const guests = isTest_() ? [] : uniq_(XOXO.splitList(e.hosts).reduce((all, gid) => all.concat(groupEmails_(gid)), []));

    let ev = e.eventId ? safeEvent_(cal, e.eventId) : null;
    if (!ev) {
      ev = cal.createEvent(title, start, end, { location: location, description: desc, guests: guests.join(','), sendInvites: guests.length > 0 });
      updateRow_('entries', e._row, { eventId: ev.getId() });
      return;
    }
    // Small edits (meal, notes) don't notify guests; changing guests does.
    ev.setTitle(title);
    ev.setTime(start, end);
    ev.setLocation(location);
    ev.setDescription(desc);
    const have = ev.getGuestList().map(g => g.getEmail().toLowerCase());
    guests.forEach(g => { if (have.indexOf(g.toLowerCase()) === -1) ev.addGuest(g); });
    have.forEach(g => { if (guests.map(x => x.toLowerCase()).indexOf(g) === -1) ev.removeGuest(g); });
  } catch (err) {
    log_('calendar error', '', e && e.id, 0, String(err && err.message || err));
  }
}

function safeEvent_(cal, id) { try { return cal.getEventById(id); } catch (err) { return null; } }

function deleteEvent_(id) {
  try { const cal = calendar_(); const ev = cal && safeEvent_(cal, id); if (ev) ev.deleteEvent(); } catch (err) { /* already gone */ }
}

// =====================================================================
// Grandma's cards, reminders and the rundown
// =====================================================================

function cardData_(e, groups) {
  // Grandma brings plates, napkins and utensils: from the sign-up when there is one,
  // otherwise from the setting (this year's Christmas uses a separate sheet).
  const rows = read_('signups').filter(r => r.entry === e.id);
  const supplies = e.type === 'holiday meal' && (rows.length
    ? rows.some(r => r.group === 'Grandma')
    : e.placeType !== 'restaurant' && yes_(settings_()['Grandma brings plates, napkins and utensils'], true));
  return {
    date: e.date, startMin: XOXO.parseTime(e.time), type: e.type, kind: e.kind,
    hostNames: XOXO.splitList(e.hosts).map(h => groups[h] ? groups[h].name : h),
    placeType: e.placeType, placeName: e.placeName, address: e.address,
    ride: e.ride, driver: e.driver, pickupMin: XOXO.parseTime(e.pickup),
    meal: e.meal, surprise: e.surprise, holidayName: e.title, grandmaSupplies: supplies,
    guestName: guestWelcome_(e)
  };
}

/** Menu: sends Grandma's invitation for the next hug or kiss in the coming week right away, instead of waiting for its usual day. */
function sendNextCardNow() {
  const s = settings_();
  const today = today_();
  const next = read_('entries').filter(e => e.date >= today && XOXO.daysBetween(today, e.date) <= 7 && (e.status === 'claimed' || e.status === 'backup') && !e.cardSent).sort(byDate_)[0];
  if (!next) { alert_('No hug or kiss in the next 7 days is waiting for Grandma\'s card.'); return; }
  const groups = groupsById_();
  sendGrandmaCard_(next, groups, s);
  updateRow_('entries', next._row, { cardSent: today });
  alert_('Sent Grandma\'s card for ' + XOXO.longDate(next.date) + '.' + (isTest_() ? ' Test mode is on, so it went to the test channel.' : ''));
}

function sendGrandmaCard_(e, groups, s) {
  const card = XOXO.grandmaCard(cardData_(e, groups));
  const theme = XOXO.themeFor(e.theme, e.type);
  if (yes_(s["Grandma's cards in Discord"], true)) {
    discord_('grandma', {
      content: mention_(s) + 'You have a new invitation! 💌',
      embeds: [{
        title: theme.emoji + ' ' + card.title, description: card.lead, color: theme.color,
        url: card.mapUrl || undefined,
        fields: card.lines.map(l => ({ name: l.name, value: l.value })),
        footer: { text: 'XOXO, your family' }
      }]
    });
  }
  let sent = 0;
  if (yes_(s["Grandma's cards by email"], false) && s["Grandma's email"]) {
    sent = mail_([s["Grandma's email"]], card.title, grandmaCardHtml_(card, theme));
  }
  log_('grandma card', '', e.id, sent, card.title);
}

/** After her invitation went up, a change of hosts, time, place or a cancel gets one short update. */
function grandmaChangeIfNeeded_(before, after, groups) {
  if (!before || !before.cardSent) return;
  const s = settings_();
  if (!yes_(s["Grandma's cards in Discord"], true)) return;
  const changed = ['date', 'time', 'hosts', 'status', 'placeName', 'address', 'placeType'].some(k => String(before[k] || '') !== String(after[k] || ''))
    || guestWelcome_(before) !== guestWelcome_(after);
  if (!changed) return;
  let text;
  if (after.status === 'cancelled' || after.status === 'open') {
    text = 'Change of plans: ' + XOXO.longDate(before.date) + ' isn\'t happening after all. We\'ll let you know the new plan soon.';
  } else {
    const c = XOXO.grandmaCard(cardData_(after, groups));
    text = 'Change of plans: ' + c.lead + ' ' + c.lines.map(l => l.name + ': ' + l.value).join('. ') + '.';
  }
  discord_('grandma', { content: mention_(s) + text });
  log_('grandma update', '', after.id, 0, 'Change after her invitation');
}

function reminderHtml_(e, groups, s) {
  const ce = clientEntry_(e, groups);
  const notes = XOXO.notesForAttendees(read_('notes'), XOXO.splitList(e.coming));
  const startMin = XOXO.parseTime(e.time);
  const nudge = XOXO.rideNudge(e.date, startMin, +s['Dinner length (hours)'] || 2, e.ride, s['Ride nudge after']);
  let html = '<p>Here are the details for Grandma\'s ' + esc_(ce.kind) + ' on <b>' + esc_(XOXO.longDate(e.date)) + '</b>.</p>' + entryDetailsHtml_(e, groups);
  if (nudge) html += '<p>💡 It will be dark by the time dinner ends. Could someone offer Grandma a ride?</p>';
  if (notes.length) html += notesHtml_(notes);
  const meals = recentMeals_(4);
  if (meals.length) html += '<p><b>Recent meals:</b> ' + esc_(meals.map(m => m.meal).join(', ')) + '</p>';
  return html + linkHtml_();
}

function entryDetailsHtml_(e, groups) {
  const ce = clientEntry_(e, groups);
  const rows = [
    ['When', XOXO.longDate(e.date) + ' at ' + e.time],
    ['Hosts', ce.hostNames.join(', ')],
    ['Where', [e.placeName, e.address].filter(String).join(', ') || 'Not set yet'],
    ['Ride', e.ride === 'driver' && e.driver ? e.driver + (e.pickup ? ' picks Grandma up at ' + e.pickup : '') : 'Grandma drives herself'],
    e.meal ? ['Meal', e.meal + (yes_(e.surprise) ? ' (a surprise for Grandma)' : '')] : null,
    e.notes ? ['Notes', e.notes] : null,
    guestWelcome_(e) ? ['Guest', guestWelcome_(e) + ' is welcome to come'] : null
  ].filter(Boolean);
  return '<table cellpadding="4">' + rows.map(r => '<tr><td><b>' + esc_(r[0]) + '</b></td><td>' + esc_(r[1]) + '</td></tr>').join('') + '</table>';
}

/** Returns recipients emailed, or null when held for quota. */
function sendRundown_(y, m, groups, s) {
  const days = XOXO.monthDays(y, m);
  const first = days[0], last = days[days.length - 1];
  const entries = read_('entries').filter(e => e.date >= first && e.date <= last && e.status !== 'cancelled').sort(byDate_);
  const away = read_('blackouts').filter(b => String(b.who).toLowerCase() === 'grandma' && b.start <= last && (b.end || b.start) >= first);
  const holidays = read_('holidays').filter(h => h.date >= first && h.date <= last);
  const label = XOXO.monthName(y, m);

  const lines = entries.map(e => {
    const ce = clientEntry_(e, groups);
    if (e.status === 'open') return { date: e.date, text: 'Open, nobody has it yet. Can you give this hug?' };
    if (e.status === 'backup') return { date: e.date, text: ce.hostNames.join(' + ') + ' (backup). Want to give this hug? Claim it.' };
    return { date: e.date, text: ce.label + ', ' + placeForPost_(e, groups) + (e.meal && !yes_(e.surprise) ? '. Meal: ' + e.meal : '') + (guestWelcome_(e) ? '. ' + guestWelcome_(e) + ' is welcome' : '') };
  });
  let html = '<h2>' + esc_(APP_NAME) + ': ' + esc_(label) + '</h2><ul>' +
    (lines.length ? lines.map(l => '<li><b>' + esc_(XOXO.shortDate(l.date)) + '</b>: ' + esc_(l.text) + '</li>').join('') : '<li>Nothing planned yet.</li>') + '</ul>';
  if (away.length) html += '<p><b>Grandma is away:</b> ' + esc_(away.map(b => XOXO.shortDate(b.start) + (b.end && b.end !== b.start ? ' to ' + XOXO.shortDate(b.end) : '')).join('; ')) + '</p>';
  if (holidays.length) html += '<p><b>Holidays, birthdays and anniversaries:</b> ' + esc_(holidays.map(h => XOXO.shortDate(h.date) + ' ' + h.name).join('; ')) + '</p>';
  html += linkHtml_();

  const to = uniq_(Object.keys(groups).filter(k => yes_(groups[k].active, true) && yes_(groups[k].rundown, true)).reduce((all, k) => all.concat(groupEmails_(k)), []));
  if (!isTest_() && to.length > MailApp.getRemainingDailyQuota() - 5) {
    log_('rundown held', '', '', 0, 'Daily email limit is close; trying again tomorrow.');
    return null;
  }
  const sent = mail_(to, APP_NAME + ': ' + label + ' lineup', html);
  discord_('planning', { content: '🗓️ ' + label + ' lineup:\n' + lines.map(l => '• ' + XOXO.shortDate(l.date) + ': ' + l.text).join('\n') + '\n' + appLink_() });

  if (yes_(s["Grandma's monthly card"], true)) {
    const mine = entries.filter(e => e.status === 'claimed' || e.status === 'backup');
    const fields = mine.slice(0, 25).map(e => {
      const c = XOXO.grandmaCard(cardData_(e, groups));
      return { name: XOXO.shortDate(e.date) + ' at ' + e.time, value: c.lead };
    });
    if (yes_(s["Grandma's cards in Discord"], true) && fields.length) {
      discord_('grandma', { content: mention_(s) + 'Here\'s your ' + label + ' with the family! 💌', embeds: [{ title: '💌 Your hugs and kisses in ' + label, color: 0xC17F3E, fields: fields, footer: { text: 'XOXO, your family' } }] });
    }
    if (yes_(s["Grandma's cards by email"], false) && s["Grandma's email"] && fields.length) {
      mail_([s["Grandma's email"]], 'Your hugs and kisses in ' + label, '<h2>💌 Your hugs and kisses in ' + esc_(label) + '</h2><ul>' + fields.map(f => '<li><b>' + esc_(f.name) + '</b>: ' + esc_(f.value) + '</li>').join('') + '</ul><p>XOXO, your family</p>');
    }
  }
  return sent;
}

function grandmaCardHtml_(card, theme) {
  const hex = '#' + ('000000' + theme.color.toString(16)).slice(-6);
  // ELM card: Cream background, theme color as the border and top band,
  // Forest heading and Ink text so every theme stays readable.
  return '<div style="font-family:\'Atkinson Hyperlegible Next\',Verdana,Arial,sans-serif;color:#211C16;background:#F5EEE0;max-width:520px;border:4px solid ' + hex + ';border-top-width:12px;border-radius:16px;padding:24px">' +
    '<div style="font-size:40px">' + theme.emoji + '</div>' +
    '<h1 style="color:#34503A;margin:8px 0">' + esc_(card.title) + '</h1>' +
    '<p style="font-size:18px">' + esc_(card.lead) + '</p>' +
    card.lines.map(l => '<p style="font-size:18px;margin:6px 0"><b>' + esc_(l.name) + ':</b> ' + esc_(l.value) + '</p>').join('') +
    (card.mapUrl ? '<p><a href="' + esc_(card.mapUrl) + '" style="color:#34503A">Open the map</a></p>' : '') +
    '<p style="font-size:18px">XOXO, your family</p></div>';
}

function allIsWell_() {
  const since = Date.now() - 7 * 86400000;
  const rows = read_('log').filter(l => l.time && new Date(l.time).getTime() >= since);
  const errors = rows.filter(l => /error/i.test(l.action)).length;
  const emails = rows.reduce((t, l) => t + (+l.emails || 0), 0);
  mail_([owner_()], APP_NAME + ': weekly check',
    '<p>' + APP_NAME + ' ran this week: ' + rows.length + ' logged actions, ' + emails + ' email recipients, ' + errors + ' errors.' +
    (isTest_() ? ' Test mode is still on.' : '') + '</p>', true);
}

function headsUp_(subject, lines) {
  mail_([owner_()], APP_NAME + ': ' + subject, '<p>' + esc_(subject) + '.</p><ul>' + lines.map(l => '<li>' + esc_(l) + '</li>').join('') + '</ul><p>If this wasn\'t family, remove it in the Sheet.</p>', true);
}

// =====================================================================
// Email and Discord
// =====================================================================

/** Sends one email. In test mode it goes only to Gordon. Returns recipients counted. */
function mail_(to, subject, html, ownerOnly) {
  to = uniq_((to || []).filter(validEmail_));
  if (!to.length) return 0;
  const test = isTest_() && !ownerOnly;
  const recipients = test ? [owner_()] : to;
  const body = test ? '<p style="color:#6B4A32">[Test mode. Would have gone to ' + to.length + ' address' + (to.length === 1 ? '' : 'es') + ': ' + esc_(to.join(', ')) + ']</p>' + html : html;
  try {
    MailApp.sendEmail({
      to: recipients.join(','), subject: (test ? '[Test] ' : '') + subject,
      htmlBody: wrapEmail_(body), body: stripHtml_(body), name: APP_NAME
    });
    return recipients.length;
  } catch (err) {
    log_('email error', '', '', 0, String(err && err.message || err));
    return 0;
  }
}

/**
 * Posts to a Discord channel through its webhook. Webhook links live in the
 * script's private settings. In test mode posts go to the test link, if set,
 * and are only logged otherwise.
 */
function discord_(channel, payload, force) {
  const props = PropertiesService.getScriptProperties();
  let url = props.getProperty(channel === 'grandma' ? 'GRANDMA_WEBHOOK' : 'PLANNING_WEBHOOK');
  if (isTest_() && !force) {
    url = props.getProperty('TEST_WEBHOOK');
    if (payload.content) payload.content = '[Test, for #xoxo-' + (channel === 'grandma' ? 'for-grandma' : 'planning') + '] ' + payload.content;
  }
  if (!url) { log_('discord skipped', channel, '', 0, (payload.content || '').slice(0, 200)); return false; }
  const s = settings_();
  const body = Object.assign({ username: APP_NAME, allowed_mentions: { parse: [], users: s["Grandma's Discord user ID"] ? [String(s["Grandma's Discord user ID"])] : [] } }, payload);
  try {
    // Discord answers 429 when posts come too fast (seen Dec 21). It says how long to wait, so wait and try again, up to 3 tries.
    let res;
    for (let tries = 0; tries < 3; tries++) {
      res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
      if (res.getResponseCode() !== 429) break;
      let wait = 2;
      try { wait = Number(JSON.parse(res.getContentText()).retry_after) || 2; } catch (e2) { }
      Utilities.sleep(Math.min(10, Math.max(0.5, wait)) * 1000);
    }
    if (res.getResponseCode() >= 300) { log_('discord error', channel, '', 0, 'Code ' + res.getResponseCode()); return false; }
    return true;
  } catch (err) {
    log_('discord error', channel, '', 0, String(err && err.message || err));
    return false;
  }
}

function mention_(s) {
  const id = String(s["Grandma's Discord user ID"] || '').trim();
  return /^\d{5,25}$/.test(id) ? '<@' + id + '> ' : '';
}

function wrapEmail_(html) {
  return '<div style="font-family:\'Atkinson Hyperlegible Next\',Verdana,Arial,sans-serif;font-size:17px;line-height:1.45;color:#211C16;max-width:600px">' + html +
    '<p style="color:#6B4A32;font-size:13px">Sent by ' + APP_NAME + ' for the family.</p></div>';
}

function linkHtml_() {
  const url = appLink_();
  return url ? '<p><a href="' + esc_(url) + '" style="background:#C17F3E;color:#211C16;font-weight:bold;padding:12px 18px;border-radius:12px;text-decoration:none">Open ' + APP_NAME + '</a></p>' : '';
}

function appLink_() { try { return ScriptApp.getService().getUrl() || ''; } catch (err) { return ''; } }

// =====================================================================
// Sheet access
// =====================================================================

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet() ||
    SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'));
}

function sheet_(tab) {
  const sh = ss_().getSheetByName(TABS[tab]);
  if (!sh) throw new Error('The "' + TABS[tab] + '" tab is missing. Run the setup from the ' + APP_NAME + ' menu.');
  return sh;
}

function headerIndex_(tab, sh) {
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const idx = {};
  Object.keys(COLS[tab]).forEach(k => { idx[k] = headers.indexOf(COLS[tab][k]); });
  return { headers: headers, idx: idx };
}

const READ_CACHE_ = {};

/** Reads a tab into objects with short keys, plus _row (the Sheet row number). */
function read_(tab) {
  if (READ_CACHE_[tab]) return READ_CACHE_[tab].map(o => Object.assign({}, o));
  const sh = sheet_(tab);
  const h = headerIndex_(tab, sh);
  const last = sh.getLastRow();
  const values = last > 1 ? sh.getRange(2, 1, last - 1, h.headers.length).getValues() : [];
  const out = [];
  values.forEach((r, i) => {
    if (r.every(v => v === '' || v === null)) return;
    const o = { _row: i + 2 };
    Object.keys(h.idx).forEach(k => { o[k] = h.idx[k] === -1 ? '' : r[h.idx[k]]; });
    (DATE_FIELDS[tab] || []).forEach(k => { o[k] = toYmd_(o[k]); });
    (TIME_FIELDS[tab] || []).forEach(k => { const t = XOXO.parseTime(o[k] instanceof Date ? o[k].getHours() * 60 + o[k].getMinutes() : o[k]); o[k] = t === null ? '' : XOXO.formatTime(t); });
    Object.keys(o).forEach(k => { if (typeof o[k] === 'string') o[k] = o[k].trim(); });
    if (tab === 'log' && o.time instanceof Date) o.time = o.time.toISOString();
    out.push(o);
  });
  READ_CACHE_[tab] = out;
  return out.map(o => Object.assign({}, o));
}

function forget_(tab) { delete READ_CACHE_[tab]; }

function insert_(tab, obj) {
  const sh = sheet_(tab);
  const h = headerIndex_(tab, sh);
  const row = h.headers.map(() => '');
  Object.keys(obj).forEach(k => { if (h.idx[k] !== undefined && h.idx[k] !== -1) row[h.idx[k]] = safeCell_(obj[k]); });
  sh.appendRow(row);
  forget_(tab);
}

function updateRow_(tab, rowNum, obj) {
  const sh = sheet_(tab);
  const h = headerIndex_(tab, sh);
  const range = sh.getRange(rowNum, 1, 1, h.headers.length);
  const row = range.getValues()[0];
  Object.keys(obj).forEach(k => { if (h.idx[k] !== undefined && h.idx[k] !== -1) row[h.idx[k]] = safeCell_(obj[k]); });
  range.setValues([row]);
  forget_(tab);
}

function deleteRows_(tab, rowNums) {
  const sh = sheet_(tab);
  rowNums.slice().sort((a, b) => b - a).forEach(r => sh.deleteRow(r));
  forget_(tab);
}

/** Text typed by the family is stored as text, never run as a formula. */
function safeCell_(v) {
  if (typeof v === 'string' && /^[=+\-@]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) return "'" + v;
  return v;
}

function settings_(fresh) {
  if (fresh) forget_('settingsMap');
  if (READ_CACHE_.settingsMap) return READ_CACHE_.settingsMap;
  const sh = ss_().getSheetByName(TABS.settings);
  const map = {};
  SETTING_DEFAULTS.forEach(d => { map[d[0]] = d[1]; });
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(r => { if (r[0]) map[String(r[0]).trim()] = String(r[1]).trim(); });
  }
  READ_CACHE_.settingsMap = map;
  return map;
}

function setSetting_(name, value) {
  const sh = ss_().getSheetByName(TABS.settings);
  const vals = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim() === name) { sh.getRange(i + 1, 2).setValue(value); forget_('settingsMap'); return; }
  }
  sh.appendRow([name, value, '']);
  forget_('settingsMap');
}

/** Adds any missing tab or column, so the setup can be run again safely. */
function ensureTabs_() {
  const ss = ss_();
  Object.keys(COLS).forEach(tab => {
    let sh = ss.getSheetByName(TABS[tab]);
    const want = Object.keys(COLS[tab]).map(k => COLS[tab][k]);
    if (!sh) { sh = ss.insertSheet(TABS[tab]); sh.getRange(1, 1, 1, want.length).setValues([want]).setFontWeight('bold'); sh.setFrozenRows(1); return; }
    const have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    want.filter(w => have.indexOf(w) === -1).forEach(w => {
      // A new column needs room: Sheets refuses a cell past the last column of the grid.
      if (sh.getLastColumn() >= sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), 1);
      sh.getRange(1, sh.getLastColumn() + 1).setValue(w).setFontWeight('bold');
    });
  });
  let st = ss.getSheetByName(TABS.settings);
  if (!st) { st = ss.insertSheet(TABS.settings); st.getRange(1, 1, 1, 3).setValues([['Setting', 'Value', 'What it does']]).setFontWeight('bold'); }
  const names = st.getLastRow() > 1 ? st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().map(r => String(r[0]).trim()) : [];
  SETTING_DEFAULTS.filter(d => names.indexOf(d[0]) === -1).forEach(d => st.appendRow(d));
  forget_('settingsMap');
}

// =====================================================================
// Small helpers
// =====================================================================

function wrap_(fn) {
  try { return fn(); } catch (err) {
    try { log_('page error', '', '', 0, String(err && err.message || err)); } catch (e2) { /* ignore */ }
    return { ok: false, error: String(err && err.message || err) };
  }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Someone else is saving right now. Please try again in a moment.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function log_(action, group, entryId, emails, details, key) {
  try {
    insert_('log', { time: new Date(), action: action, group: group || '', entry: entryId || '', emails: emails || 0, details: String(details || '').slice(0, 500), key: key || '' });
  } catch (err) { console.error(err); }
}

function logKeys_() {
  const keys = {};
  read_('log').forEach(l => { if (l.key) keys[l.key] = true; });
  return keys;
}

function groupsById_() {
  const out = {};
  read_('groups').forEach(g => { if (g.id) out[g.id] = g; });
  return out;
}

function groupEmails_(gid) {
  return read_('members').filter(m => m.group === gid && yes_(m.notices, true) && validEmail_(m.email)).map(m => m.email);
}

/** Saves a group's member list. Returns lines describing email changes. */
function saveMembers_(gid, list) {
  const existing = read_('members').filter(m => m.group === gid);
  const keepIds = {};
  const changes = [];
  list.forEach(m => {
    const name = clean_(m.name);
    if (!name) return;
    const email = clean_(m.email);
    if (email && !validEmail_(email)) throw new Error('"' + email + '" doesn\'t look like an email address.');
    const old = m.id ? existing.filter(x => x.id === m.id)[0] : null;
    if (old) {
      keepIds[old.id] = true;
      if (String(old.email || '').toLowerCase() !== email.toLowerCase()) changes.push(name + ': email changed');
      updateRow_('members', old._row, { name: name, email: email, notices: m.notices === false ? 'no' : 'yes' });
    } else {
      if (email) changes.push(name + ': email added');
      insert_('members', { id: newId_('M'), name: name, group: gid, email: email, notices: m.notices === false ? 'no' : 'yes' });
    }
  });
  const gone = read_('members').filter(x => x.group === gid && existing.some(e => e.id === x.id) && !keepIds[x.id]);
  gone.forEach(x => { if (x.email) changes.push(x.name + ': removed'); });
  if (gone.length) deleteRows_('members', gone.map(x => x._row));
  return changes;
}

function clientEntry_(e, groups) {
  const hosts = XOXO.splitList(e.hosts);
  const hostNames = hosts.map(h => groups[h] ? groups[h].name : h);
  let label;
  if (e.status === 'open') label = 'Open';
  else if (e.type === 'holiday meal') label = (e.title || 'Holiday meal') + ' (' + hostNames.join(' + ') + ')';
  else label = (e.kind === 'kiss' ? 'Kiss: ' : 'Hug: ') + hostNames.join(' + ') + (e.status === 'backup' ? ' (backup)' : '');
  return {
    id: e.id, date: e.date, dateLabel: XOXO.isYmd(e.date) ? XOXO.longDate(e.date) : e.date, time: e.time, type: e.type, title: e.title, hosts: hosts, hostNames: hostNames,
    kind: e.kind || XOXO.kindFor(hosts, e.type), status: e.status, label: label,
    placeType: e.placeType, placeName: e.placeName, address: e.address,
    ride: e.ride, driver: e.driver, pickup: e.pickup, meal: e.meal, surprise: yes_(e.surprise),
    coming: XOXO.splitList(e.coming), notes: e.notes, theme: e.theme, guestWelcome: yes_(e.guestWelcome),
    closed: yes_(e.closed, false)
  };
}

function placeForPost_(e, groups) {
  if (e.placeType === 'restaurant') return 'at ' + (e.placeName || 'a restaurant');
  if (e.placeType === 'home') {
    const names = XOXO.splitList(e.hosts).map(h => groups[h] ? groups[h].name : h);
    return e.placeName ? 'at ' + e.placeName : 'at ' + names[0] + "'s";
  }
  return e.placeName ? 'at ' + e.placeName : 'place to be shared';
}

function recentMeals_(n) {
  const today = today_();
  return read_('entries').filter(e => e.meal && e.status !== 'cancelled' && e.date <= today)
    .sort((a, b) => a.date < b.date ? 1 : -1).slice(0, n).map(e => ({ date: e.date, meal: e.meal }));
}

function findEntry_(id) { return read_('entries').filter(e => e.id === id)[0] || null; }

function whoName_(who, groups) {
  if (String(who).toLowerCase() === 'grandma') return 'Grandma';
  return groups[who] ? groups[who].name : String(who);
}

function guessDishKind_(s) {
  const t = String(s).toLowerCase();
  if (/plate|napkin|utensil|cup|ice/.test(t)) return 'supplies';
  if (/drink|soda|juice|punch|coffee|tea|wine/.test(t)) return 'drinks';
  if (/dessert|cookie|cake|pie|sweet|brownie/.test(t)) return 'dessert';
  if (/main|ham|turkey|roast|brisket/.test(t)) return 'main';
  if (/side|salad|potato|roll|veg/.test(t)) return 'side';
  return '';
}

function nextGroupId_(groups) {
  let n = 1;
  Object.keys(groups).forEach(k => { const m = /^G(\d+)$/.exec(k); if (m) n = Math.max(n, +m[1] + 1); });
  return 'G' + n;
}

function newId_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 8).toUpperCase(); }
function today_() { return Utilities.formatDate(new Date(), 'America/Phoenix', 'yyyy-MM-dd'); }
function nowText_() { return Utilities.formatDate(new Date(), 'America/Phoenix', 'yyyy-MM-dd HH:mm'); }
function owner_() { return Session.getEffectiveUser().getEmail(); }
function isTest_() { return yes_(settings_()['Test mode'], true); }
function yes_(v, dflt) { return XOXO.isOnOff(v, dflt); }
function uniq_(a) { return a.filter((x, i) => a.indexOf(x) === i); }
function clean_(v) { return String(v === undefined || v === null ? '' : v).trim().slice(0, 300); }
function byDate_(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }
function validEmail_(e) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(e || '').trim()); }
function esc_(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function stripHtml_(h) { return String(h).replace(/<br\s*\/?>/g, '\n').replace(/<\/(p|li|tr|h\d)>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }
function alert_(msg) { try { SpreadsheetApp.getUi().alert(msg); } catch (err) { console.log(msg); } }

function toYmd_(v) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, 'America/Phoenix', 'yyyy-MM-dd');
  const s = String(v || '').trim();
  if (XOXO.isYmd(s)) { const p = XOXO.parseYmd(s); return XOXO.ymd(p.y, p.m, p.d); }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return XOXO.ymd(+m[3], +m[1], +m[2]);
  return s;
}
