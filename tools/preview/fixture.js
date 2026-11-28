// A stand-in Home Assistant for the preview: the websocket answers the page
// would get from a heating evening like the canvas mock. Only as true as the
// last person to update it.
(() => {
  const now = Date.now() / 1000;
  const chart = [];
  for (let m = 24 * 60; m >= 0; m--) {
    const t = now - m * 60;
    const cyc = m % 75;
    let status = "S.00", mod = 0, flow = 34 - (cyc - 30) * 0.05, ret = 30;
    if (cyc < 18) { status = cyc < 1 ? "S.03" : "S.04"; mod = 32 + (cyc % 5); flow = 36 + cyc * 0.45; ret = 31 + cyc * 0.25; }
    else if (cyc < 20) { status = "S.07"; flow = 43; ret = 35; }
    else if (cyc < 33) { status = "S.08"; flow = 41 - (cyc - 20) * 0.3; ret = 34; }
    if (m % 240 > 228 && m % 240 < 232) { status = "S.14"; mod = 70; }
    chart.push({ t, flow, ret, fsup: 30 + (cyc < 25 ? 1 : 0), fret: 27.5, set: 42, mod, status, phase: status === "S.14" ? "hot_water" : "heating" });
  }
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
    log: data.log, counters: { ignitions: 27190, fan_hours: 801, heating_hours: 668 }, day_chart: chart, heat_split: null,
  };
  const codes = { status: codes0.status, fault: { "F.22": { label: "Water pressure too low", explain: "Too little water in the system.", who: "you", action: "Top up to 1.0-1.4 bar." }, "F.28": { label: "Ignition failed", explain: "The burner did not light.", who: "you", action: "Check the gas tap." } },
    diagnostic: { "d.02": { label: "Max anti-cycling pause", explain: "Longest pause before the burner may relight." }, "d.01": { label: "Pump overrun after heating", explain: "Minutes." }, "d.71": { label: "Max heating flow", explain: "30-75 °C." }, "d.88": { label: "Hot water start flow", explain: "0 = 1.5 l/min." }, "d.14": { label: "Pump mode", explain: "0 = auto." }, "d.17": { label: "Control on flow or return", explain: "0 = flow." } } };
  // The History chart: seven days at one point every 5 minutes, ending now.
  const week = [];
  for (let k = 7 * 288; k >= 1; k--) {
    const t = now - (k - 1) * 300, cyc = Math.floor(k * 5) % 75, night = new Date(t * 1000).getHours() < 6;
    const burning = !night && cyc < 18, hw = k % 48 === 3;
    week.push({ t, flow: burning ? 40 + (cyc % 9) : 33, ret: burning ? 34 + (cyc % 5) : 30, set: night ? 30 : 40,
      mod: hw ? 70 : burning ? 33 : 0, status: hw ? "S.14" : burning ? "S.04" : night ? "S.00" : "S.08", phase: null });
  }
  window.PREVIEW_ANSWERS = { "ebus_boiler/history": history, "ebus_boiler/chart": { start: now - 7 * 86400, end: now, step: 5, points: week } };
  window.PREVIEW_HASS = {
    connection: { subscribeMessage: async (cb) => { window.__push = () => cb({ ...data, now: { ...data.now, flow: data.now.flow + Math.random() } }); setTimeout(() => cb(data), 0); return () => {}; } },
    callWS: async (msg) => (msg.type === "ebus_boiler/codes" ? codes : msg.type === "ebus_boiler/settings/get" ? settings : window.PREVIEW_ANSWERS?.[msg.type] ?? {}),
  };
})();
