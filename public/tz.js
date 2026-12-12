'use strict';
// Time helpers shared by the browser (window.OurTime) and the server/tests (require).
// Every moment in Our Room is stored and sent as UTC epoch milliseconds. Nothing here ever
// guesses a time zone from a bare string: a timestamp with no zone is treated as UTC, never "local".
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OurTime = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const AUTO = 'auto';

  // Anything a database / JSON / older client might hand us -> UTC epoch ms, or null.
  function toMs(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) { const n = v.getTime(); return Number.isFinite(n) ? n : null; }
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'bigint') return Number(v);
    if (typeof v !== 'string') return null;
    let s = v.trim();
    if (/^-?\d+$/.test(s)) return Number(s); // bigint columns come back from pg as strings
    // "2026-12-02 15:00:00", "2026-12-02T15:00:00.123", "2026-12-02 15:00:00+00" (Postgres style)
    const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(s);
    if (!m) { const n = Date.parse(s); return Number.isFinite(n) ? n : null; }
    let z = m[3];
    if (!z) z = 'Z'; // naive timestamp: the server only ever writes UTC, so read it as UTC on every device
    else if (/^z$/i.test(z)) z = 'Z';
    else { const d = z.replace(':', ''); z = d.slice(0, 3) + ':' + (d.slice(3) || '00'); }
    s = m[1] + 'T' + m[2] + z;
    const n = Date.parse(s);
    return Number.isFinite(n) ? n : null;
  }
  const toIso = (v) => { const n = toMs(v); return n == null ? null : new Date(n).toISOString(); }; // always ends in Z

  const valid = new Map();
  function isValidZone(z) {
    if (typeof z !== 'string' || !z || z.length > 64) return false;
    if (valid.has(z)) return valid.get(z);
    let ok = false; try { new Intl.DateTimeFormat('en-US', { timeZone: z }); ok = true; } catch { ok = false; }
    valid.set(z, ok); return ok;
  }
  function deviceZone() {
    try { const z = new Intl.DateTimeFormat().resolvedOptions().timeZone; if (z && isValidZone(z)) return z; } catch {}
    return 'UTC';
  }
  // 'auto' / missing / junk -> the device's own zone; a real IANA name -> itself
  const resolveZone = (pref) => (pref && pref !== AUTO && isValidZone(pref) ? pref : deviceZone());
  // what we are willing to store for a person
  const cleanPref = (pref) => (pref === AUTO || pref === '' || pref == null ? AUTO : isValidZone(pref) ? pref : null);

  const fmts = new Map();
  function fmt(zone, key, opts) {
    const k = zone + '|' + key;
    let f = fmts.get(k);
    if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }); fmts.set(k, f); }
    return f;
  }
  const dayKey = (ms, zone) => fmt(zone, 'day', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)).replace(/(\d+)\/(\d+)\/(\d+)/, '$3-$1-$2');
  const fmtTime = (v, pref) => fmt(resolveZone(pref), 'time', { hour: 'numeric', minute: '2-digit' }).format(new Date(toMs(v)));
  const fmtDayShort = (v, pref) => fmt(resolveZone(pref), 'ds', { month: 'short', day: 'numeric' }).format(new Date(toMs(v)));
  const fmtDayLong = (v, pref) => fmt(resolveZone(pref), 'dl', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(toMs(v)));
  // "Dec 3 · 4:05 PM" (adds the year when it is not this year)
  function fmtWhen(v, pref) {
    const z = resolveZone(pref); const ms = toMs(v);
    const yr = (x) => fmt(z, 'y', { year: 'numeric' }).format(new Date(x));
    const date = yr(ms) === yr(Date.now()) ? fmtDayShort(ms, z) : fmt(z, 'dy', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(ms));
    return date + ' · ' + fmtTime(ms, z);
  }
  // chat bubbles: time today, "Yesterday · time", otherwise the date and time
  function fmtChatTime(v, nowMs, pref) {
    const z = resolveZone(pref); const ms = toMs(v); const now = nowMs == null ? Date.now() : nowMs;
    const d = dayKey(ms, z), today = dayKey(now, z);
    if (d === today) return fmtTime(ms, z);
    const [y, m, dd] = today.split('-').map(Number); // calendar math on the date itself, so 23/25-hour days can't confuse it
    if (d === new Date(Date.UTC(y, m - 1, dd - 1)).toISOString().slice(0, 10)) return 'Yesterday · ' + fmtTime(ms, z);
    return fmtWhen(ms, z);
  }
  // "GMT-5" style label for a zone at a moment
  function gmtLabel(zone, ms) {
    try {
      const p = fmt(zone, 'off', { timeZoneName: 'shortOffset' }).formatToParts(new Date(ms == null ? Date.now() : ms)).find((x) => x.type === 'timeZoneName');
      if (p) return p.value;
    } catch {}
    return '';
  }
  // How far ahead of UTC a zone is at a moment, in ms
  function offsetMs(zone, ms) {
    const p = {}; for (const x of fmt(zone, 'parts', { hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(ms))) p[x.type] = x.value;
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000;
  }
  // "2026-12-24T18:30" typed on a datetime-local picker, meant as wall-clock time in 'pref' -> UTC ms
  function wallToMs(str, pref) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(str || '')); if (!m) return null;
    const z = resolveZone(pref);
    const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    let t = guess - offsetMs(z, guess);
    const o2 = offsetMs(z, t); if (o2 !== guess - t) t = guess - o2;
    return t;
  }

  // [group, [[iana, label], ...]]
  const ZONES = [
    ['United States & Canada', [['America/New_York', 'Eastern Time (ET)'], ['America/Chicago', 'Central Time (CT)'], ['America/Denver', 'Mountain Time (MT)'], ['America/Phoenix', 'Arizona (MST, no daylight saving)'], ['America/Los_Angeles', 'Pacific Time (PT)'], ['America/Anchorage', 'Alaska Time (AKT)'], ['Pacific/Honolulu', 'Hawaii Time (HST)'], ['America/Halifax', 'Atlantic Time (AT)'], ['America/St_Johns', 'Newfoundland Time']]],
    ['Latin America', [['America/Mexico_City', 'Mexico City'], ['America/Bogota', 'Bogotá, Lima'], ['America/Sao_Paulo', 'Brasília (São Paulo)'], ['America/Argentina/Buenos_Aires', 'Buenos Aires']]],
    ['UK, Europe & Africa', [['Europe/London', 'UK (London)'], ['Europe/Dublin', 'Ireland (Dublin)'], ['Europe/Lisbon', 'Portugal (Lisbon)'], ['Europe/Paris', 'Central Europe (Paris, Berlin, Madrid)'], ['Europe/Athens', 'Eastern Europe (Athens, Helsinki)'], ['Europe/Istanbul', 'Türkiye (Istanbul)'], ['Europe/Moscow', 'Moscow'], ['Africa/Cairo', 'Egypt (Cairo)'], ['Africa/Lagos', 'West Africa (Lagos)'], ['Africa/Nairobi', 'East Africa (Nairobi)'], ['Africa/Johannesburg', 'South Africa (Johannesburg)']]],
    ['Asia', [['Asia/Dubai', 'Gulf (Dubai)'], ['Asia/Karachi', 'Pakistan (Karachi)'], ['Asia/Kolkata', 'India (Kolkata)'], ['Asia/Dhaka', 'Bangladesh (Dhaka)'], ['Asia/Bangkok', 'Indochina (Bangkok)'], ['Asia/Singapore', 'Singapore'], ['Asia/Manila', 'Philippines (Manila)'], ['Asia/Hong_Kong', 'Hong Kong'], ['Asia/Shanghai', 'China (Shanghai)'], ['Asia/Tokyo', 'Japan (Tokyo)'], ['Asia/Seoul', 'Korea (Seoul)']]],
    ['Australia & Pacific', [['Australia/Perth', 'Western Australia (Perth)'], ['Australia/Adelaide', 'Adelaide'], ['Australia/Brisbane', 'Queensland (Brisbane)'], ['Australia/Sydney', 'Sydney, Melbourne'], ['Pacific/Auckland', 'New Zealand (Auckland)']]],
    ['Other', [['UTC', 'UTC']]],
  ];
  const zoneLabel = (z) => { for (const [, list] of ZONES) for (const [id, l] of list) if (id === z) return l; return String(z).replace(/_/g, ' '); };

  return { AUTO, toMs, toIso, isValidZone, deviceZone, resolveZone, cleanPref, dayKey, fmtTime, fmtDayShort, fmtDayLong, fmtWhen, fmtChatTime, gmtLabel, offsetMs, wallToMs, ZONES, zoneLabel };
});
