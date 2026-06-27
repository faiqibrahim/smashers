/* Smashers shared data layer — single source of truth for staff-managed config.
   Both the customer site and the staff portal read/write the same localStorage keys. */
(function () {
  var DEFAULT_CONFIG = {
    arena: 'Smashers',
    heroEyebrow: 'WAPDA TOWN · LAHORE · OPEN 9AM–11PM DAILY',
    heroSub: 'Eight tournament-grade tables. Real-time booking. Leagues, coaching, and corporate nights — all under one roof in the heart of the city.',
    footerBlurb: "Lahore's home for serious table tennis. Eight pro tables, certified coaching, and a community that never stops rallying.",
    tables: 8,
    pricing: {
      defaultRate: 600, membership: 7500, coaching: 1800,
      rules: [
        { id: 'pr1', label: 'Peak evenings', from: 1020, to: 1500, price: 900, tables: [], days: [] }
      ]
    },
    hoursWeekday: '9AM – 11PM',
    hoursWeekend: '9AM – 12AM',
    openFrom: 9,   // grid start hour (24h)
    openTo: 25,    // grid end hour (25 = 1 AM next day)
    contactPhone: '+92 300 000 0000',
    contactEmail: 'hello@smashers.pk',
    address: 'Block J3, Wapda Town\nLahore, Pakistan',
    social: { ig: '#', fb: '#', wa: '#' },
    staffPass: 'smash123',
    events: [
      { id: 'e1', title: 'Friday Night Smash', desc: 'Weekly knockout. 32 players, single elimination, cash pot.', day: '03', month: 'JUL', color: '#ff5e1a', time: 'FRI · 7PM', price: 'Rs 500 entry', public: true, capacity: 32, tables: [1,2,3,4,5,6,7,8], startMin: 1140, endMin: 1320, days: [5], dateISO: null },
      { id: 'e2', title: 'Corporate League', desc: 'Six-week team league for offices across Lahore. Trophies await.', day: '12', month: 'JUL', color: '#2f86d8', time: 'SAT · 5PM', price: 'Team entry', public: false, capacity: 0, tables: [1,2,3,4], startMin: 1020, endMin: 1140, days: [6], dateISO: null },
      { id: 'e3', title: "Ladies' Night", desc: 'Free coaching, music and round-robin play. All levels welcome.', day: '18', month: 'JUL', color: '#7b2ff7', time: 'THU · 6PM', price: 'Free', public: true, capacity: 24, tables: [5,6,7,8], startMin: 1080, endMin: 1260, days: [4], dateISO: null },
      { id: 'e4', title: 'Junior Camp', desc: 'Two-day intensive for ages 8–16 with our national coaches.', day: '26', month: 'JUL', color: '#0f9d58', time: 'SAT–SUN', price: 'Rs 4,000', public: true, capacity: 16, tables: [1,2,3], startMin: 600, endMin: 780, days: [6,0], dateISO: null }
    ],
    maintenance: []  // [{ id, table, dateISO|null (null = every day), note }]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function loadConfig() {
    var c = null;
    try { c = JSON.parse(localStorage.getItem('smashers_config')); } catch (e) {}
    if (!c || typeof c !== 'object') return clone(DEFAULT_CONFIG);
    var merged = clone(DEFAULT_CONFIG);
    Object.keys(c).forEach(function (k) { merged[k] = c[k]; });
    merged.pricing = Object.assign({}, DEFAULT_CONFIG.pricing, c.pricing || {});
    if (merged.pricing.defaultRate == null) merged.pricing.defaultRate = (c.pricing && c.pricing.offPeak) || 600;
    if (!Array.isArray(merged.pricing.rules)) merged.pricing.rules = clone(DEFAULT_CONFIG.pricing.rules);
    merged.social = Object.assign({}, DEFAULT_CONFIG.social, c.social || {});
    if (!Array.isArray(merged.events)) merged.events = clone(DEFAULT_CONFIG.events);
    if (!Array.isArray(merged.maintenance)) merged.maintenance = [];
    return merged;
  }

  function saveConfig(c) { try { localStorage.setItem('smashers_config', JSON.stringify(c)); } catch (e) {} }

  function read(k, fallback) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  // Money like 600 -> "Rs 600", 7500 -> "Rs 7,500", short(7500) -> "Rs 7.5k"
  function money(n) { return 'Rs ' + Number(n).toLocaleString('en-US'); }
  function moneyShort(n) { n = Number(n); return n >= 1000 ? 'Rs ' + (n / 1000).toString().replace(/\.0$/, '') + 'k' : 'Rs ' + n; }
  // Does an event occur on a given date? dow = 0..6.
  function eventOn(e, dateISO, dow) {
    if (!e.tables || !e.tables.length) return false;
    if (e.dateISO) return e.dateISO === dateISO;
    if (e.days && e.days.length) return e.days.indexOf(dow) >= 0;
    return false;
  }

  function hourLabel(h24) { var ap = (h24 % 24) >= 12 ? 'PM' : 'AM'; var h = (h24 % 24) % 12; if (h === 0) h = 12; return h + ' ' + ap; }
  function minLabel(min) { var h24 = Math.floor(min / 60) % 24, m = min % 60; var ap = h24 >= 12 ? 'PM' : 'AM'; var h = h24 % 12; if (h === 0) h = 12; return h + (m ? ':' + (m < 10 ? '0' : '') + m : '') + ' ' + ap; }

  // Hourly rate for a given table at a given day-minute on a given weekday (0=Sun..6=Sat).
  function rateAt(cfg, table, min, dow) {
    var p = cfg.pricing || {}; var rules = p.rules || [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      var inT = min >= r.from && min < r.to;
      var inTab = !r.tables || r.tables.length === 0 || r.tables.indexOf(table) >= 0;
      var inDay = !r.days || r.days.length === 0 || r.days.indexOf(dow) >= 0;
      if (inT && inTab && inDay) return r.price;
    }
    return p.defaultRate != null ? p.defaultRate : 600;
  }
  // Total for a booking, summing each 30-min slot across each table (handles price windows + per-table pricing).
  function computeTotal(cfg, tables, startMin, durSlots, dow) {
    var total = 0;
    for (var k = 0; k < durSlots; k++) { var min = startMin + k * 30; for (var j = 0; j < tables.length; j++) { total += rateAt(cfg, tables[j], min, dow) / 2; } }
    return Math.round(total);
  }

  window.SmashersData = {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    clone: clone, loadConfig: loadConfig, saveConfig: saveConfig,
    read: read, write: write, money: money, moneyShort: moneyShort, hourLabel: hourLabel, minLabel: minLabel, rateAt: rateAt, computeTotal: computeTotal, eventOn: eventOn
  };
})();
