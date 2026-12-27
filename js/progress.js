/* ============================================================
   Highway Rush – Saved Progress (coins, garage, missions, sound)
   The record keeps its old key "hrHighScore"; everything new lives in
   "hrProgress". Missing or broken values fall back to defaults.
   ============================================================ */

const Progress = (() => {

  const RECORD_KEY = 'hrHighScore';
  const KEY = 'hrProgress';
  const ACTIVE_MISSIONS = 3;

  // mode sum: counts over many runs. mode run: starts again with every run.
  // mode best: the best value reached counts.
  const km = n => `${n} km`;
  const MISSIONS = {
    coins: { mode: 'sum', goals: [30, 80, 150, 250], text: n => `Sammle ${n} Münzen` },
    near: { mode: 'sum', goals: [3, 8, 15, 25], text: n => `Weiche ${n}-mal ganz knapp aus` },
    distance: { mode: 'run', goals: [1, 2, 3, 4], text: n => `Fahre ${km(n)} ohne Crash` },
    nitro: { mode: 'sum', goals: [2, 5, 10, 20], text: n => `Zünde ${n}-mal das Nitro` },
    power: { mode: 'sum', goals: [2, 6, 12, 20], text: n => `Hol dir ${n} Extras` },
    nature: { mode: 'sum', goals: [1, 3, 5, 8], text: n => `Fahre ${km(n)} auf dem Land` },
    combo: { mode: 'best', goals: [2, 3, 4, 5], max: 9, text: n => `Schaffe eine ${n}er-Kombo` },
    speed: { mode: 'best', goals: [120, 150, 180, 210], max: 300, text: n => `Fahre ${n} km/h schnell` },
    night: { mode: 'sum', goals: [1, 3, 5, 8], text: n => `Fahre ${km(n)} bei Nacht` },
    city: { mode: 'sum', goals: [2, 4, 6, 9], text: n => `Fahre ${km(n)} in der Stadt` },
  };
  const ORDER = Object.keys(MISSIONS);

  let data = null;

  function readRaw(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function writeRaw(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* private mode: play without saving */ }
  }
  const count = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

  function goalOf(type, level) {
    const def = MISSIONS[type];
    const g = def.goals;
    const last = g.length - 1;
    const goal = level <= last ? g[level] : g[last] + (level - last) * (g[last] - g[last - 1]);
    return def.max ? Math.min(def.max, goal) : goal;
  }
  const rewardOf = level => Math.min(60, 20 + level * 10);

  function load() {
    let raw = null;
    try { raw = JSON.parse(readRaw(KEY)); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {};
    const levels = {};
    ORDER.forEach(t => { levels[t] = count(raw.levels && raw.levels[t]); });
    const seen = new Set();
    const missions = (Array.isArray(raw.missions) ? raw.missions : []).filter(m => {
      if (!m || !Object.prototype.hasOwnProperty.call(MISSIONS, m.type) || seen.has(m.type)) return false;
      seen.add(m.type);
      return true;
    }).slice(0, ACTIVE_MISSIONS).map(m => ({ type: m.type, value: Number.isFinite(m.value) && m.value > 0 ? m.value : 0 }));
    data = {
      coins: count(raw.coins),
      owned: Array.isArray(raw.owned) ? raw.owned.filter(id => typeof id === 'string') : [],
      car: typeof raw.car === 'string' ? raw.car : null,
      track: typeof raw.track === 'string' ? raw.track : null,
      muted: raw.muted === true,
      runs: count(raw.runs),
      levels, missions,
      next: count(raw.next) % ORDER.length,
    };
    refillMissions();
    return data;
  }

  function save() { writeRaw(KEY, JSON.stringify(data)); }

  function refillMissions() {
    while (data.missions.length < ACTIVE_MISSIONS) {
      const type = ORDER[data.next];
      data.next = (data.next + 1) % ORDER.length;
      if (!data.missions.some(m => m.type === type)) data.missions.push({ type, value: 0 });
    }
  }

  function getRecord() { return count(parseInt(readRaw(RECORD_KEY) || '0', 10)); }
  function setRecord(value) { writeRaw(RECORD_KEY, String(value)); }

  // ---------- Garage ----------
  const isOwned = car => !car.price || data.owned.includes(car.id);
  function buy(car) {
    if (isOwned(car) || data.coins < car.price) return false;
    data.coins -= car.price;
    data.owned.push(car.id);
    save();
    return true;
  }

  // ---------- Missions ----------
  function startRun() {
    data.runs++;
    data.missions.forEach(m => { if (MISSIONS[m.type].mode === 'run') m.value = 0; });
    save();
  }

  // Reports that something happened; returns the missions completed by it.
  function report(type, amount) {
    const done = [];
    data.missions.forEach((m, i) => {
      if (m.type !== type) return;
      m.value = MISSIONS[type].mode === 'best' ? Math.max(m.value, amount) : m.value + amount;
      const level = data.levels[type];
      const goal = goalOf(type, level);
      if (m.value < goal - 1e-9) return;
      const reward = rewardOf(level);
      data.coins += reward;
      data.levels[type] = level + 1;
      done.push({ index: i, text: MISSIONS[type].text(goal), reward });
    });
    if (done.length) {
      done.forEach(d => { data.missions[d.index] = null; });
      const keep = data.missions;
      data.missions = keep.filter(Boolean);
      refillMissions();
      save();
    }
    return done;
  }

  function missionList() {
    return data.missions.map(m => {
      const level = data.levels[m.type];
      const goal = goalOf(m.type, level);
      return { type: m.type, text: MISSIONS[m.type].text(goal), part: Math.min(1, m.value / goal), reward: rewardOf(level) };
    });
  }

  load();

  return {
    get data() { return data; },
    MISSIONS, load, save, getRecord, setRecord,
    isOwned, buy, startRun, report, missionList, goalOf,
  };
})();
