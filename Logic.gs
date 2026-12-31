/**
 * XOXO for Grandma: the pure logic.
 *
 * Nothing in this file touches the Sheet, email, Discord or the calendar,
 * so every function here can be tested on its own. Dates are plain text in
 * the form "2026-12-20" (year-month-day), which avoids time zone surprises.
 * Times are minutes after midnight (4:00 PM is 960).
 */

var XOXO = XOXO || {};

(function (X) {
  // Phoenix, Arizona: no daylight saving, always UTC-7.
  X.TZ_OFFSET_HOURS = -7;
  X.PHOENIX = { lat: 33.4484, lon: -112.0740 };

  // ---------- Dates ----------

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  X.parseYmd = function (s) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(s || '').trim());
    if (!m) return null;
    return { y: +m[1], m: +m[2], d: +m[3] };
  };

  X.isYmd = function (s) { return !!X.parseYmd(s); };

  X.ymd = function (y, m, d) {
    var t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
  };

  function toUtc(s) { var p = X.parseYmd(s); return Date.UTC(p.y, p.m - 1, p.d); }

  X.addDays = function (s, n) {
    var t = new Date(toUtc(s) + n * 86400000);
    return X.ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  };

  /** Whole days from a to b (b later gives a positive number). */
  X.daysBetween = function (a, b) { return Math.round((toUtc(b) - toUtc(a)) / 86400000); };

  /** 0 = Sunday ... 6 = Saturday */
  X.dayOfWeek = function (s) { return new Date(toUtc(s)).getUTCDay(); };

  /** Weeks run Monday to Sunday. */
  X.mondayOf = function (s) {
    var dow = X.dayOfWeek(s);
    return X.addDays(s, dow === 0 ? -6 : 1 - dow);
  };
  X.sundayOf = function (s) { return X.addDays(X.mondayOf(s), 6); };

  X.daysInMonth = function (y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); };

  X.monthDays = function (y, m) {
    var out = [];
    for (var d = 1; d <= X.daysInMonth(y, m); d++) out.push(X.ymd(y, m, d));
    return out;
  };

  X.nextMonth = function (y, m) { return m === 12 ? { y: y + 1, m: 1 } : { y: y, m: m + 1 }; };

  X.inRange = function (s, start, end) {
    if (!start) return false;
    end = end || start;
    return s >= start && s <= end; // text dates in this form sort correctly
  };

  /** Mondays of the weeks to plan: this week plus the next (count - 1). */
  X.weekMondays = function (today, count) {
    var first = X.mondayOf(today), out = [];
    for (var i = 0; i < count; i++) out.push(X.addDays(first, 7 * i));
    return out;
  };

  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  X.DAY_NAMES = DAY_NAMES;
  X.MONTH_NAMES = MONTH_NAMES;

  /** "Sunday, December 20" */
  X.longDate = function (s) {
    var p = X.parseYmd(s);
    return DAY_NAMES[X.dayOfWeek(s)] + ', ' + MONTH_NAMES[p.m - 1] + ' ' + p.d;
  };
  /** "Sun, Dec 20" */
  X.shortDate = function (s) {
    var p = X.parseYmd(s);
    return DAY_NAMES[X.dayOfWeek(s)].slice(0, 3) + ', ' + MONTH_NAMES[p.m - 1].slice(0, 3) + ' ' + p.d;
  };
  X.monthName = function (y, m) { return MONTH_NAMES[m - 1] + ' ' + y; };

  // ---------- Times ----------

  /** Reads "4:00 PM", "4 pm", "16:00" or a minute count. Returns minutes, or null. */
  X.parseTime = function (v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return v < 1 ? Math.round(v * 1440) : Math.round(v);
    var s = String(v).trim().toLowerCase().replace(/\./g, '');
    var m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/.exec(s);
    if (!m) return null;
    var h = +m[1], min = m[2] ? +m[2] : 0;
    if (min > 59) return null;
    if (m[3]) {
      if (h < 1 || h > 12) return null;
      if (m[3] === 'pm' && h !== 12) h += 12;
      if (m[3] === 'am' && h === 12) h = 0;
    } else if (h > 23) return null;
    return h * 60 + min;
  };

  /** 960 -> "4:00 PM" */
  X.formatTime = function (min) {
    if (min === null || min === undefined) return '';
    min = ((Math.round(min) % 1440) + 1440) % 1440;
    var h = Math.floor(min / 60), mm = min % 60;
    var ap = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + pad(mm) + ' ' + ap;
  };

  /** A JavaScript Date for a Phoenix day and time (used for calendar events). */
  X.phoenixDate = function (s, minutes) {
    var p = X.parseYmd(s);
    return new Date(Date.UTC(p.y, p.m - 1, p.d, 0, minutes - X.TZ_OFFSET_HOURS * 60));
  };

  // ---------- Sunset ----------

  /**
   * Sunset in minutes after local midnight, using the standard sunrise
   * equation. Good to a minute or two, which is plenty for a ride reminder.
   */
  X.sunsetMinutes = function (s, lat, lon, tzHours) {
    lat = lat === undefined ? X.PHOENIX.lat : lat;
    lon = lon === undefined ? X.PHOENIX.lon : lon;
    tzHours = tzHours === undefined ? X.TZ_OFFSET_HOURS : tzHours;
    var rad = Math.PI / 180;
    var jd0 = toUtc(s) / 86400000 + 2440587.5;
    var n = Math.ceil(jd0 - 2451545.0 + 0.0008);
    var jStar = n - lon / 360;
    var M = (357.5291 + 0.98560028 * jStar) % 360;
    var C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
    var lambda = (M + C + 180 + 102.9372) % 360;
    var jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad);
    var sinDec = Math.sin(lambda * rad) * Math.sin(23.4397 * rad);
    var cosDec = Math.cos(Math.asin(sinDec));
    var cosW = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * sinDec) / (Math.cos(lat * rad) * cosDec);
    var w = Math.acos(Math.max(-1, Math.min(1, cosW))) / rad;
    var jSet = jTransit + w / 360;
    var utcMinutes = ((jSet - 2440587.5) * 1440) % 1440;
    return Math.round(((utcMinutes + tzHours * 60) % 1440 + 1440) % 1440);
  };

  /**
   * Should the page suggest offering Grandma a ride? Yes when she is driving
   * herself and the dinner ends after the cut-off (sunset, or a set time),
   * so she would be driving home in the dark.
   */
  X.rideNudge = function (s, startMin, lengthHours, rideSetting, cutoffSetting) {
    if (rideSetting && String(rideSetting).toLowerCase() !== 'grandma drives herself') return false;
    if (startMin === null || startMin === undefined) return false;
    var cutoff = String(cutoffSetting || 'sunset').trim().toLowerCase() === 'sunset'
      ? X.sunsetMinutes(s) : X.parseTime(cutoffSetting);
    if (cutoff === null) cutoff = X.sunsetMinutes(s);
    var end = startMin + Math.round((+lengthHours || 2) * 60);
    return end > cutoff;
  };

  // ---------- Hugs and kisses ----------

  X.splitList = function (v) {
    return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(String);
  };

  /** One host group is a hug, two or more a kiss. A holiday meal is always a kiss. */
  X.kindFor = function (hostIds, type) {
    if (String(type || '').toLowerCase() === 'holiday meal') return 'kiss';
    return (hostIds || []).length >= 2 ? 'kiss' : 'hug';
  };

  /** "7, 3, 1" -> [7, 3, 1]. Blank means the default 7. "none" means no reminders. */
  X.reminderDays = function (v) {
    var s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
    if (s === '') return [7];
    if (s === 'none' || s === 'off' || s === 'no' || s === 'rundown only') return [];
    return s.split(/[,\s]+/).map(Number).filter(function (n) { return n >= 0 && Math.floor(n) === n; });
  };

  X.reminderDue = function (entryDate, today, days) {
    return days.indexOf(X.daysBetween(today, entryDate)) !== -1;
  };

  /** Grandma's per-dinner card: due from N days before, sent once. */
  X.grandmaCardDue = function (entryDate, today, daysBefore, alreadySent) {
    if (alreadySent) return false;
    var diff = X.daysBetween(today, entryDate);
    return diff >= 0 && diff <= daysBefore;
  };

  /**
   * Is it time for next month's rundown? True from the rundown day to the
   * end of the month, so a day the job missed (or a quota hold) catches up
   * the next day. The caller makes sure each month's rundown goes once.
   * A day past the end of the month uses the last day.
   */
  X.rundownDue = function (today, rundownDay) {
    var p = X.parseYmd(today);
    var day = Math.min(+rundownDay || 25, X.daysInMonth(p.y, p.m));
    return p.d >= day;
  };

  X.isOnOff = function (v, dflt) {
    var s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
    if (s === '') return !!dflt;
    return ['on', 'yes', 'true', 'y', '1'].indexOf(s) !== -1;
  };

  /**
   * Works out what one Monday-to-Sunday week needs.
   *
   * entries:  [{id, date, status, hosts:[ids]}] (any dates; this picks the week)
   * blackouts: [{who, start, end}]  who is "Grandma" or a group ID
   * Returns {want: null|'backup'|'open', sunday, keepId, convertId, removeIds, createStatus}
   *
   * Rules from the plan:
   *  - A claimed dinner (any day) covers the week: no backup Sunday.
   *  - Otherwise the backup group gets the Sunday.
   *  - Grandma away that Sunday: nothing.
   *  - Backup group away that Sunday: the Sunday shows as open.
   *  - Weeks whose Sunday has passed are left alone.
   */
  /**
   * The backup groups from Settings: "G2" or "G2, G5" (or a list) -> ['G2', 'G5'].
   * With two or more, a backup Sunday is a kiss for all of them.
   */
  X.backupList = function (v) {
    return Array.isArray(v) ? v.filter(String) : X.splitList(v);
  };
  /** Backup groups that aren't away on that day. */
  X.backupsFree = function (backupGroups, blackouts, date) {
    return X.backupList(backupGroups).filter(function (g) {
      return !blackouts.some(function (b) { return b.who === g && X.inRange(date, b.start, b.end); });
    });
  };

  /**
   * The weeks ahead at a glance, for the home page, the upcoming list and the Monday post.
   * Each week says whether a group has claimed it, and, if not, whether it falls to the
   * backup groups or is open. backupsAway lists backup groups that are busy that Sunday,
   * so the family can see which Sundays could use someone else.
   */
  X.weekOutlook = function (today, count, entries, blackouts, backupGroups) {
    var backups = X.backupList(backupGroups);
    return X.weekMondays(today, count).map(function (monday) {
      var sunday = X.addDays(monday, 6);
      var week = entries.filter(function (e) {
        return e.date >= monday && e.date <= sunday && e.date >= today && e.status !== 'cancelled';
      }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
      var covered = entries.some(function (e) {
        return e.date >= monday && e.date <= sunday && e.status === 'claimed';
      });
      var grandmaAway = blackouts.some(function (b) {
        return String(b.who).toLowerCase() === 'grandma' && X.inRange(sunday, b.start, b.end);
      });
      var free = X.backupsFree(backups.join(','), blackouts, sunday);
      var away = backups.filter(function (g) { return free.indexOf(g) === -1; });
      var need = null;
      if (!covered && !grandmaAway && sunday >= today) need = free.length ? 'backup' : 'open';
      return {
        monday: monday, sunday: sunday, entryIds: week.map(function (e) { return e.id; }),
        covered: covered, grandmaAway: grandmaAway, need: need,
        backupsFree: free, backupsAway: need ? away : []
      };
    });
  };

  /**
   * Sundays to suggest when a group can't make its day: the next ones that need
   * someone (open, or held only by backup groups), leaving out the entry's own
   * week and any Sunday a host group marked busy.
   */
  X.moveOptions = function (weeks, hosts, blackouts, fromDate, max) {
    var fromMonday = X.mondayOf(fromDate);
    return weeks.filter(function (w) {
      return w.need && w.monday !== fromMonday && !hosts.some(function (h) {
        return blackouts.some(function (b) { return b.who === h && X.inRange(w.sunday, b.start, b.end); });
      });
    }).slice(0, max || 3).map(function (w) {
      return { date: w.sunday, need: w.need, backupsAway: w.backupsAway, backupsFree: w.backupsFree };
    });
  };

  X.planWeek = function (monday, entries, blackouts, backupGroupId, today) {
    var sunday = X.addDays(monday, 6);
    var res = { sunday: sunday, want: null, keepId: null, convertId: null, removeIds: [], createStatus: null, skipped: false, backupHosts: [], rehostId: null };
    if (sunday < today) { res.skipped = true; return res; }

    var week = entries.filter(function (e) {
      return e.date >= monday && e.date <= sunday && e.status !== 'cancelled';
    });
    var claimed = week.filter(function (e) { return e.status === 'claimed'; });
    var placeholders = week.filter(function (e) { return e.status === 'backup' || e.status === 'open'; });

    var grandmaAway = blackouts.some(function (b) {
      return String(b.who).toLowerCase() === 'grandma' && X.inRange(sunday, b.start, b.end);
    });
    var free = X.backupsFree(backupGroupId, blackouts, sunday);
    res.backupHosts = free;

    if (claimed.length) res.want = null;
    else if (grandmaAway) res.want = null;
    else if (!free.length) res.want = 'open';
    else res.want = 'backup';

    if (!res.want) {
      res.removeIds = placeholders.map(function (e) { return e.id; });
      return res;
    }
    var onSunday = placeholders.filter(function (e) { return e.date === sunday; });
    var same = onSunday.filter(function (e) { return e.status === res.want; })[0];
    var keep = same || onSunday[0] || null;
    if (keep) {
      res.keepId = keep.id;
      // The backup groups free that day, leaving out any group that dropped this
      // Sunday on purpose (unless it joined again).
      var had = keep.hosts || [], left = keep.left || [];
      var avail = free.filter(function (h) { return had.indexOf(h) !== -1 || left.indexOf(h) === -1; });
      if (res.want === 'backup') {
        res.backupHosts = avail;
        if (!avail.length) res.want = 'open';
      }
      if (keep.status !== res.want) res.convertId = keep.id;
      else if (keep.status === 'backup' && avail.join(',') !== had.join(',')) res.rehostId = keep.id;
    } else {
      res.createStatus = res.want;
    }
    res.removeIds = placeholders.filter(function (e) { return !keep || e.id !== keep.id; })
      .map(function (e) { return e.id; });
    return res;
  };

  /**
   * What happens when a host group drops a day.
   * A Sunday goes back to the backup group (or open if they're away);
   * any other day is cancelled, and the week is re-planned after.
   */
  X.afterDrop = function (entry, groupId, blackouts, backupGroupId) {
    var others = (entry.hosts || []).filter(function (h) { return h !== groupId; });
    if (others.length) return { status: entry.status, hosts: others };
    if (X.dayOfWeek(entry.date) === 0 && String(entry.type || 'dinner') === 'dinner') {
      var free = X.backupsFree(backupGroupId, blackouts, entry.date).filter(function (g) { return g !== groupId; });
      if (!free.length) return { status: 'open', hosts: [] };
      return { status: 'backup', hosts: free };
    }
    return { status: 'cancelled', hosts: [] };
  };

  /**
   * Dietary notes to show for an event: only for people coming, plus
   * Grandma's own notes (she is at every event). Notes are opt-in: a person
   * has a note only if they added one.
   */
  X.notesForAttendees = function (notes, comingNames) {
    var coming = {};
    (comingNames || []).forEach(function (n) { coming[String(n).trim().toLowerCase()] = true; });
    return X.sortNotes(notes.filter(function (n) {
      var who = String(n.person || '').trim().toLowerCase();
      return who === 'grandma' || coming[who];
    }));
  };

  /**
   * The three kinds of dietary note, most serious first. An allergy can make
   * someone sick, so it is listed first and gets the strongest label.
   */
  X.NOTE_KINDS = {
    allergy: { label: 'Allergy', icon: '⚠️', order: 0 },
    avoid: { label: 'Avoids', icon: '🚫', order: 1 },
    preference: { label: 'Preference', icon: '💬', order: 2 }
  };
  /** Any value -> 'allergy', 'avoid' or 'preference' (blank or unknown is a preference). */
  X.noteKind = function (k) {
    var key = String(k || '').trim().toLowerCase();
    if (key === 'avoids') key = 'avoid';
    if (key === 'allergies') key = 'allergy';
    return X.NOTE_KINDS[key] ? key : 'preference';
  };
  /** "⚠️ Allergy" style label for a note's kind. */
  X.noteLabel = function (k) {
    var info = X.NOTE_KINDS[X.noteKind(k)];
    return info.icon + ' ' + info.label;
  };
  /** Allergies first, then avoids, then preferences; by person within each. Copies the list. */
  X.sortNotes = function (notes) {
    return (notes || []).slice().sort(function (a, b) {
      var d = X.NOTE_KINDS[X.noteKind(a.kind)].order - X.NOTE_KINDS[X.noteKind(b.kind)].order;
      return d || String(a.person || '').localeCompare(String(b.person || ''));
    });
  };

  // ---------- Words ----------

  /** ["Ada & Ben", "Hal & Ivy"] -> "Ada & Ben and Hal & Ivy" */
  X.joinNames = function (names) {
    names = names.filter(String);
    if (names.length <= 1) return names.join('');
    if (names.length === 2) return names[0] + ' and ' + names[1];
    return names.slice(0, -1).join(', ') + ', and ' + names[names.length - 1];
  };

  // Colors come from the ELM design system. Each color is the card's border and
  // the Discord stripe; card text stays Forest or Ink so it stays readable.
  X.THEMES = {
    'sunday supper': { label: 'Sunday supper', color: 0xC17F3E, emoji: '🍲' }, // Copper
    'birthday': { label: 'Birthday', color: 0xFF8C75, emoji: '🎂' },           // Coral
    'holiday': { label: 'Holiday', color: 0xB3261E, emoji: '🎄' },             // ELM red
    'garden party': { label: 'Garden party', color: 0x3F6644, emoji: '🌷' },   // Leaf Dark
    'night out': { label: 'Night out', color: 0x3FB6D6, emoji: '🌙' },         // Bio Cyan
    'anniversary': { label: 'Anniversary', color: 0xFF3D8A, emoji: '💞' }       // Magenta
  };
  X.themeFor = function (name, type) {
    var key = String(name || '').trim().toLowerCase();
    if (X.THEMES[key]) return X.THEMES[key];
    return String(type).toLowerCase() === 'holiday meal' ? X.THEMES['holiday'] : X.THEMES['sunday supper'];
  };

  /**
   * Grandma's invitation card, as plain parts the Discord and email senders
   * both use. Never includes email addresses, dietary notes or a home street
   * address. The meal is left out when the hosts mark it a surprise.
   *
   * e: {date, startMin, type, kind, hostNames:[], placeType, placeName, address,
   *     ride, driver, pickupMin, meal, surprise, holidayName, grandmaSupplies}
   */
  X.grandmaCard = function (e) {
    var hosts = X.joinNames(e.hostNames || []);
    var when = X.longDate(e.date) + ' at ' + X.formatTime(e.startMin);
    var isHoliday = String(e.type).toLowerCase() === 'holiday meal';
    var what = isHoliday ? (e.holidayName || 'a holiday meal') : (X.dayOfWeek(e.date) === 0 ? 'Sunday dinner' : 'dinner');
    var dayName = X.DAY_NAMES[X.dayOfWeek(e.date)];
    var title, lead;
    if (isHoliday) {
      title = 'XOXO, Grandma! ' + (e.holidayName || 'A holiday meal') + ' is coming ' + dayName;
      lead = 'The whole family is getting together for ' + what + ', hosted by ' + hosts + '.';
    } else if (e.kind === 'kiss') {
      title = 'XOXO, Grandma! A kiss is coming ' + dayName;
      lead = hosts + ' are bringing you a kiss: ' + what + ' together.';
    } else {
      title = 'XOXO, Grandma! A hug is coming ' + dayName;
      lead = hosts + (e.placeType === 'restaurant' ? ' are taking you out for a hug' : ' are bringing you a hug') + ': ' + what + '.';
    }
    var where;
    if (e.placeType === 'restaurant') {
      where = (e.placeName || 'a restaurant') + (e.address ? ', ' + e.address : '');
    } else if (e.placeType === 'home') {
      where = e.placeName || ('at ' + hosts.replace(/ and /g, ' & ') + "'s");
    } else {
      where = e.placeName || 'to be shared soon';
    }
    var lines = [
      { name: 'When', value: when },
      { name: 'Where', value: where }
    ];
    if (e.meal && !X.isOnOff(e.surprise, false)) lines.push({ name: 'On the menu', value: e.meal });
    if (e.meal && X.isOnOff(e.surprise, false)) lines.push({ name: 'On the menu', value: "It's a surprise!" });
    if (String(e.ride || '').toLowerCase() === 'driver' && e.driver) {
      lines.push({ name: 'Your ride', value: e.driver + ' will pick you up' + (e.pickupMin !== null && e.pickupMin !== undefined ? ' at ' + X.formatTime(e.pickupMin) : '') + '.' });
    }
    if (e.guestName) lines.push({ name: 'Bring a friend', value: e.guestName + ' is welcome to come too. Just let ' + hosts + ' know.' });
    if (isHoliday && e.grandmaSupplies) lines.push({ name: 'You bring', value: 'Plates, napkins and utensils. Thank you!' });
    var mapUrl = (e.placeType === 'restaurant' && e.address)
      ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent((e.placeName ? e.placeName + ' ' : '') + e.address)
      : '';
    return { title: title, lead: lead, lines: lines, mapUrl: mapUrl };
  };
})(XOXO);

// Lets the tests load this file in Node. Apps Script ignores it.
if (typeof module !== 'undefined') module.exports = XOXO;
