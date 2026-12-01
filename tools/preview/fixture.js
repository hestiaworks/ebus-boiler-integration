// A stand-in Home Assistant for the preview: the websocket answers the page
// would get from a heating evening like the canvas mock. Only as true as the
// last person to update it.
(() => {
  const now = Date.now() / 1000;
  // One reading a minute for any moment, so every window (and its comparison) has data: a burn
  // every 75 min, a hot tap every 4 h, quieter at night.
  const at = (t) => {
    const m = Math.floor(t / 60), cyc = ((m % 75) + 75) % 75, night = new Date(t * 1000).getHours() < 6;
    let status = "S.00", mod = 0, flow = 34 - (cyc - 30) * 0.05, ret = 30;
    if (!night && cyc < 18) { status = cyc < 1 ? "S.03" : "S.04"; mod = 32 + (cyc % 5); flow = 36 + cyc * 0.45; ret = 31 + cyc * 0.25; }
    else if (!night && cyc < 20) { status = "S.07"; flow = 43; ret = 35; }
    else if (!night && cyc < 33) { status = "S.08"; flow = 41 - (cyc - 20) * 0.3; ret = 34; }
    if (m % 240 > 228 && m % 240 < 232) { status = "S.14"; mod = 70; }
    return { t, flow, ret, fsup: 30 + (cyc < 25 ? 1 : 0), fret: 27.5, set: night ? 30 : 42, mod, status, phase: status === "S.14" ? "hot_water" : "heating" };
  };
  const BURN = { "S.04": 1, "S.14": 1, "S.03": 0 };
  // As the server does: one point a minute, or one per `step` minutes with a burn anywhere in it showing.
  const pointsFor = (start, end, step) => {
    const out = [];
    for (let t = start + step * 60; t <= end + 1; t += step * 60) {
      if (step === 1) { out.push(at(t)); continue; }
      const group = Array.from({ length: step }, (_, k) => at(t - k * 60));
      const burn = group.find((p) => BURN[p.status]);
      const mean = (k) => Math.round(group.reduce((s, p) => s + p[k], 0) / step * 10) / 10;
      out.push({ ...(burn || group[0]), t, flow: mean("flow"), ret: mean("ret"), fsup: mean("fsup"), fret: mean("fret") });
    }
    return out;
  };
  const chart = pointsFor(now - 86400, now, 1);
  const data = {
    now: {
      status: { code: "S.04", label: "Heating: burner on", phase: "heating", explain: "Normal heating. The flame is on and hot water is going to the radiators and floor." },
      fault: null, flame: true, modulation: 38, flow: 41.2, return: 34.8, pressure: 1.6, pump: 100, pump_state: "on",
      flow_target: 42, anti_cycling_left: 0, starts_today: { heating: 11, hot_water: 17, unclassified: 2 }, stale: [],
    },
    control: { state: "controlled", enabled: true, restart: "resume", flow_mode: "auto", flow_manual: 40, heating_allowed: true, last_sent_at: now - 12,
               last_ok_at: now - 12, flow_sent: 42, space_heating_off: false, linked: ["room_thermostat", "underfloor_heating"] },
    requests: [
      { source: "room_thermostat.bathroom_floor", kind: "floor", label: "Bathroom floor", reason: "Room Thermostat · keep the floor warm", flow: null, expires_in: 480, winner: false },
      { source: "room_thermostat.bedroom", kind: "radiator", label: "Bedroom", reason: "Room Thermostat · radiators, 0.6 °C below target", flow: 42, expires_in: 420, winner: true },
    ],
    diagnostics: [
      { key: "flow_gap", severity: "warning", title: "Flow gap above 5 °C for 20 min", detail: "The boiler is delivering 5.4 °C less than asked. Normal in a cold-morning warm-up; becomes Critical if it lasts over 60 min." },
      { key: "hot_water_share", severity: "info", title: "Hot water burns are 61 % of starts today", detail: "17 of 28 starts were hot taps (S.14). They are not short cycling and are left out of the heating statistics." },
    ],
    house: { title: "Heating", pill: "Heating", detail: "Bathroom floor and Bedroom are asking for heat; 42 °C is sent." },
    ufh: { supply: 31.0, return: 28.4, heat_kw: null, pump: null, open: 3, loops: [1, 2, 3, 4, 5, 6].map((n) => ({ n, name: n === 1 ? "Bathroom" : `Loop ${n}`, state: [1, 5, 6].includes(n) ? "open" : "closed", rooms: n === 1 ? ["Bathroom"] : n === 2 ? ["Living room"] : [] })) },
    who: { flow: "40 °C", why: "Radiator rooms get the base flow, 40 °C (Settings → Adaptive flow).", summary: "2 asking, 2 rooms not · sending 40 °C",
      rows: [{ name: "Bedroom Thermostat", source: "radiators", temperature: 19.8, target: 19.5, action: "heating", note: "asks for 40 °C", highest: false },
             { name: "Office Thermostat", source: "radiators", temperature: 21.1, target: 21, action: "heating", note: "asks for 40 °C", highest: false },
             { name: "Living room", source: "floor + AC", temperature: 21.6, target: 21.5, action: "idle", note: null, highest: false, asking: false, state: "not_asking" },
             { name: "Toilet", source: "floor", temperature: 19.4, target: null, action: "off", note: null, highest: false, asking: false, state: "off" }] },
    rooms: [
      { name: "Bathroom floor", source: "floor", temperature: 23.4, target: 22, action: "idle" },
      { name: "Bedroom", source: "radiators", temperature: 19.9, target: 20.5, action: "heating" },
    ],
    chart,
    log: [
      { t: now - 3 * 3600, what: "Flow sent 40 → 42 °C", why: "Bedroom asked 42 °C; Bathroom floor wants heat. Highest wins", source: "Boiler" },
      { t: now - 5.5 * 3600, what: "Space heating off", why: "Nothing is asking for heat", source: "Boiler" },
    ],
  };
  const codes0 = { status: { "S.04": { label: "Heating: burner on", explain: "Normal heating." }, "S.08": { label: "Heating: anti-cycling pause", explain: "Waiting before the burner may relight." }, "S.00": { label: "No heat needed", explain: "Idle." }, "S.07": { label: "Heating: pump overrun", explain: "Pump runs on." }, "S.14": { label: "Hot water: burner on", explain: "A hot tap." }, "S.03": { label: "Heating: igniting", explain: "Spark." } }, fault: {}, diagnostic: {} };
  const settings = { flow_low: 30, flow_high: 55, flow_unlinked: 42, hot_water: 45, heating_allowed: true, space_off_when_idle: true, restart: "resume", flow_mode: "auto", flow_manual: 40,
    adaptive: { enabled: false, base: 40, step: 2, too_slow: 0.2, wait_min: 30, ceiling: 55, back_within: 0.3, weather_curve: false } };
  const iso = (dAgo) => { const d = new Date(Date.now() - dAgo * 86400000); return d.toISOString().slice(0, 10); };
  const history = {
    range: [iso(6), iso(0)], compare: "before_module", base_approximate: true, takeover_at: now - 10 * 86400,
    base_range: [iso(52), iso(11)], first_day: iso(52),
    kpis: { heating_starts_per_day: 11, median_heating_burn: 18.5, heating_duty: 0.15, median_pause: 52, hot_water_starts_per_day: 17, burner_pct_while_burning: 34, at_minimum_share: 0.78 },
    base_kpis: { heating_starts_per_day: 48, median_heating_burn: 3.4, heating_duty: 0.11, median_pause: 13, hot_water_starts_per_day: 19, burner_pct_while_burning: 41, at_minimum_share: 0.64 },
    starts_per_day: [6, 5, 4, 3, 2, 1, 0].map((a, i) => ({ date: iso(a), heating: [10, 12, 9, 11, 13, 10, 11][i], hot_water: [16, 18, 15, 17, 20, 19, 17][i], unclassified: [2, 1, 0, 3, 1, 2, 1][i], approximate: false, source: "module" })),
    burns: { under_5: 0.09, "5_15": 0.34, over_15: 0.57 }, base_burns: null,
    log: data.log, counters: { ignitions: 27190, fan_hours: 801, heating_hours: 668 }, heat_split: null,
  };
  const codes = { status: codes0.status, fault: { "F.22": { label: "Water pressure too low", explain: "Too little water in the system.", who: "you", action: "Top up to 1.0-1.4 bar." }, "F.28": { label: "Ignition failed", explain: "The burner did not light.", who: "you", action: "Check the gas tap." } },
    diagnostic: { "d.02": { label: "Max anti-cycling pause", explain: "Longest pause before the burner may relight." }, "d.01": { label: "Pump overrun after heating", explain: "Minutes." }, "d.71": { label: "Max heating flow", explain: "30-75 °C." }, "d.88": { label: "Hot water start flow", explain: "0 = 1.5 l/min." }, "d.14": { label: "Pump mode", explain: "0 = auto." }, "d.17": { label: "Control on flow or return", explain: "0 = flow." } } };
  // ebus_boiler/chart as the server answers it: days (local midnights) or a window in seconds, and
  // with `compare` the earlier window on the same buckets.
  const midnight = (iso) => new Date(iso + "T00:00").getTime() / 1000;
  const addD = (iso, n) => { const d = new Date(iso + "T12:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const chartAnswer = (msg) => {
    let start, end, cStart = null;
    if (typeof msg.start === "number") {
      start = msg.start; end = Math.min(msg.end, Date.now() / 1000);
      // custom: the same hours, whole days back, ending on the day picked.
      const back = msg.compare === "custom" ? Math.round((midnight(new Date((end - 1) * 1000).toISOString().slice(0, 10)) - midnight(msg.compare_end)) / 86400) * 86400 : null;
      const shift = { previous: end - start, day: 86400, week: 7 * 86400, custom: back }[msg.compare];
      if (shift) cStart = start - shift;
    } else {
      const [a, b] = [msg.start, msg.end].sort();
      start = midnight(a); end = Math.min(midnight(addD(b, 1)), Date.now() / 1000);
      const n = Math.round((midnight(b) - midnight(a)) / 86400) + 1;
      const kind = msg.compare === "default" ? "before_module" : msg.compare;
      const last = kind === "previous" ? addD(a, -1) : kind === "custom" ? msg.compare_end : kind === "before_module" ? history.base_range[1] : null;
      if (last) cStart = midnight(addD(last, -(n - 1)));
    }
    const minutes = (end - start) / 60, step = minutes / 1440 <= 2 ? 1 : minutes / 1440 <= 8 ? 5 : minutes / 1440 <= 31 ? 15 : 60;
    const res = { start, end, step, points: pointsFor(start, end, step), compare: null };
    if (cStart != null) res.compare = { kind: msg.compare, start: cStart, end: cStart + (end - start), step, points: pointsFor(cStart, cStart + (end - start), step) };
    return res;
  };
  const historyAnswer = (msg) => {
    const range = msg.start ? [msg.start, msg.end].sort() : history.range;
    const n = Math.round((midnight(range[1]) - midnight(range[0])) / 86400) + 1;
    const day = (date, k) => ({ date, heating: 8 + ((k * 7) % 6), hot_water: 15 + ((k * 5) % 6), unclassified: k % 3, approximate: false, source: "module" });
    const none = msg.compare === "none";
    const baseEnd = msg.compare === "previous" ? addD(range[0], -1) : msg.compare === "custom" ? msg.compare_end : history.base_range[1];
    return { ...history, range, compare: none ? "none" : msg.compare || "before_module",
      base_range: none ? null : history.base_range, base_kpis: none ? null : history.base_kpis,
      starts_per_day: Array.from({ length: n }, (_, k) => day(addD(range[0], k), k)).filter((d) => d.date <= iso(0)),
      base_starts_per_day: none ? null : Array.from({ length: n }, (_, k) => ({ ...day(addD(baseEnd, k - n + 1), k + 3), heating: 30 + (k % 4) * 6, approximate: true })) };
  };
  // Linked modules: window.PREVIEW_LINKS picks what the section shows — "all" (default), "none" (the
  // second module not linked), "missing" (the second not installed), "update" (the first too old), "newer" (the first linked, with what updating it adds).
  // Link and Unlink are recorded in window.PREVIEW_LINK_CALLS and change what the next load shows;
// window.PREVIEW_UNLINK_FAILS makes Unlink fail as when the other module refuses.
  const linksPreview = (self, version, others, linkTypes, unlinkType) => {
    const unlinked = new Set();
    const linked = new Set();
    const calls = (window.PREVIEW_LINK_CALLS = []);
    const out = {
      [`${self}/links`]: () => {
        const mode = window.PREVIEW_LINKS || "all";
        return { self, version, modules: others.map(([domain, ver, needs, facts], i) => {
          let state = mode === "none" && i === 1 ? "none" : mode === "missing" && i === 1 ? "missing" : mode === "update" && i === 0 ? "update" : "linked";
          if (unlinked.has(domain)) state = "none";
          if (linked.has(domain)) state = "linked";
          return { domain, state, version: state === "missing" ? null : state === "update" ? "0.1.9" : ver,
            needs: state === "update" ? "0.1.12" : null,
          newer: mode === "newer" && i === 0 ? { version: "9.9.0", what: "something new" } : null,
            facts: { ...facts, at: typeof facts.at === "number" ? Date.now() / 1000 - facts.at : null } };
        }) };
      },
      [unlinkType]: (msg) => {
      calls.push(["unlink", msg.domain]);
      if (window.PREVIEW_UNLINK_FAILS) throw { code: "refused", message: `${msg.domain} did not unlink: busy` };
      unlinked.add(msg.domain); linked.delete(msg.domain); return { unlinked: msg.domain }; },
    };
    for (const [type, domainOf] of linkTypes) {
      out[type] = (msg) => { const d = domainOf(msg); calls.push(["link", d]); linked.add(d); unlinked.delete(d); return { linked: d }; };
    }
    return out;
  };
  window.PREVIEW_ANSWERS = { "ebus_boiler/history": historyAnswer, "ebus_boiler/chart": chartAnswer,
    ...linksPreview("ebus_boiler", "0.1.22", [["room_thermostat", "0.24.4", "0.17.0", { at: 12, count: 3 }],
      ["underfloor_heating", "0.5.3", "0.1.0", { at: 20, flow: 42 }]], [["ebus_boiler/link", (m) => m.domain]], "ebus_boiler/unlink") };
  window.PREVIEW_HASS = {
    connection: { subscribeMessage: async (cb) => { window.__push = () => cb({ ...data, now: { ...data.now, flow: data.now.flow + Math.random() } }); setTimeout(() => cb(data), 0); return () => {}; } },
    config: { time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    callWS: async (msg) => {
      if (msg.type === "ebus_boiler/codes") return codes;
      if (msg.type === "ebus_boiler/settings/get") return settings;
      const a = window.PREVIEW_ANSWERS?.[msg.type];
      return typeof a === "function" ? a(msg) : a ?? {};
    },
  };
})();
