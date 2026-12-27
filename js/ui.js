/* ============================================================
   Highway Rush – UI Controller
   ============================================================ */

const UI = (() => {

  const $ = id => document.getElementById(id);
  const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const number = n => Math.floor(n).toLocaleString('de-DE');

  // Writes to the page only when a value really changed (called every frame).
  const shown = new Map();
  function setText(id, value) {
    if (shown.get(id) === value) return;
    shown.set(id, value);
    $(id).textContent = value;
  }
  function setVar(el, name, value) {
    const v = value.toFixed(2), key = el.id + name;
    if (shown.get(key) === v) return;
    shown.set(key, v);
    el.style.setProperty(name, v);
  }

  // ---- Screen Management ----
  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    $('app').dataset.screen = id;
    $('topbar').hidden = id === 'screen-game';
    refreshWallet();
    if (id === 'screen-game') { if (document.activeElement) document.activeElement.blur(); return; }
    renderMissions();
    const main = $(id).querySelector('.btn-primary');
    if (main) main.focus({ preventScroll: true });
  }

  function refreshWallet() { $('wallet').textContent = number(Progress.data.coins); }

  function renderSound() {
    const muted = Progress.data.muted;
    document.querySelectorAll('.btn-sound').forEach(b => {
      b.innerHTML = icon(muted ? 'mute' : 'sound');
      b.setAttribute('aria-label', muted ? 'Ton einschalten' : 'Ton ausschalten');
    });
  }

  // ---- Missions ----
  function renderMissions() {
    const html = Progress.missionList().map(m => `
      <div class="mission">
        <span class="m-text">${m.text}</span>
        <span class="m-reward">${icon('coin')}${m.reward}</span>
        <span class="m-bar"><i style="width:${Math.round(m.part * 100)}%"></i></span>
      </div>`).join('');
    document.querySelectorAll('[data-missions]').forEach(el => { el.innerHTML = '<h3>Aufgaben</h3>' + html; });
  }

  // ---- Toast: one after another ----
  const toasts = [];
  let toastBusy = false;
  function toast(html) {
    toasts.push(html);
    if (!toastBusy) nextToast();
  }
  function nextToast() {
    const el = $('toast');
    const html = toasts.shift();
    toastBusy = !!html;
    if (!html) return;
    el.innerHTML = html;
    el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 2100);
    setTimeout(nextToast, 2450);
  }
  const missionToast = m => toast(`${icon('flag')}<span><b>Aufgabe geschafft!</b>${m.text}</span><span class="m-reward">${icon('coin')}+${m.reward}</span>`);
  const recordToast = () => toast(`${icon('cup')}<span><b>Neuer Rekord!</b>Weiter so!</span>`);

  // ---- HUD ----
  function updateHUD(d) {
    setText('score-value', number(d.score));
    setText('record-value', number(d.record));
    setText('speed-value', d.speed);
    setText('coin-value', d.coins);
    const nitro = $('btn-nitro');
    setVar(nitro, '--fill', d.nitro);
    nitro.classList.toggle('ready', d.ready);
    nitro.classList.toggle('boosting', d.boosting);
    $('speed-vignette').classList.toggle('on', d.boosting);
    if (d.boosting) $('hint').classList.remove('show');
    ['shield', 'magnet', 'slow'].forEach(p => {
      const el = $('pw-' + p);
      el.classList.toggle('on', d[p] > 0);
      setVar(el, '--fill', d[p]);
    });
    const combo = $('combo');
    combo.classList.toggle('on', d.combo > 1);
    if (d.combo > 1) { setText('combo-value', `Kombo x${d.combo}`); setVar(combo, '--fill', d.comboPart); }
  }

  let popupTimer = 0;
  function popup(title, text, kind) {
    const el = $('popup');
    el.children[0].textContent = title;
    el.children[1].textContent = text;
    el.className = '';
    void el.offsetWidth; // restart the animation
    el.className = 'show ' + kind;
    clearTimeout(popupTimer);
    popupTimer = setTimeout(() => { el.className = ''; }, 1100);
  }

  function hint(html, ms = 4200) {
    const el = $('hint');
    el.innerHTML = html;
    el.classList.add('show');
    clearTimeout(hint.timer);
    hint.timer = setTimeout(() => el.classList.remove('show'), ms);
  }

  function resetHUD() {
    $('popup').className = '';
    $('hint').classList.remove('show');
    $('speed-vignette').classList.remove('on');
    $('combo').classList.remove('on');
  }

  // ---- Game over ----
  function showGameOver(r) {
    $('final-score').textContent = number(r.score);
    $('final-km').textContent = (r.distance / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    $('final-coins').textContent = r.coins;
    $('final-near').textContent = r.near;
    const row = $('record-row');
    row.classList.toggle('visible', r.isNewRecord);
    row.querySelector('#record-text').innerHTML = r.isNewRecord ? '<b>NEUER REKORD!</b>' : `Rekord: <b>${number(r.highScore)}</b>`;
    resetHUD();
    showScreen('screen-gameover');
  }

  // ---- Garage ----
  function renderCar(def) {
    const owned = Progress.isOwned(def);
    $('car-name').textContent = def.name;
    $('car-desc').textContent = def.desc;
    const s = def.stats;
    const bars = [
      ['Tempo', (s.speed - 0.88) / 0.27], ['Lenkung', (s.steer - 9.5) / 9.5], ['Nitro', (s.nitro - 1.6) / 3.4],
    ];
    $('car-stats').innerHTML = bars.map(([name, v]) =>
      `<span>${name}</span><span class="stat-bar">${[0, 1, 2, 3, 4].map(i => `<i class="${v * 5 > i + 0.2 ? 'on' : ''}"></i>`).join('')}</span>`).join('');
    const btn = $('btn-select-car');
    const missing = def.price - Progress.data.coins;
    btn.classList.toggle('locked', !owned && missing > 0);
    btn.innerHTML = owned ? 'NEHMEN' : missing > 0
      ? `${icon('lock')}<span>Noch ${missing} Münzen</span>`
      : `<span>KAUFEN</span>${icon('coin')}<span>${def.price}</span>`;
    refreshWallet();
  }

  // Little pictures of the three tracks
  const TRACK_ART = {
    city: '<rect width="120" height="80" fill="#8fcaf0"/><circle cx="96" cy="16" r="8" fill="#fff6c8"/><path d="M4 56V26h16v30zM24 56V14h15v42zM82 56V20h14v36zM99 56V32h17v24z" fill="#5b8fb8"/><path d="M8 31h3v4H8zm6 0h3v4h-3zM28 20h3v4h-3zm6 0h3v4h-3zM28 30h3v4h-3zm6 0h3v4h-3zM86 26h3v4h-3zm5 0h3v4h-3zM86 36h3v4h-3zM104 38h3v4h-3zm6 0h3v4h-3z" fill="#e8f6ff"/><path d="M0 56h120v24H0z" fill="#cfcac0"/><path d="M54 48h12l34 32H20z" fill="#4a4e57"/>',
    nature: '<rect width="120" height="80" fill="#a9dcf0"/><path d="M0 50 22 30l20 18 24-26 26 24 14-10 14 12v32H0z" fill="#7fb7a0"/><path d="M0 48h120v32H0z" fill="#7fae3c"/><path d="M0 58h34l-12 22H0z" fill="#f0cf2f"/><path d="M96 20h2v32h-2z" fill="#fff"/><path d="m97 20-2-15h3zM97 20l14 6-1 2zM97 20 84 28l-1-2z" fill="#fff"/><path d="M54 48h12l34 32H20z" fill="#565656"/><path d="M12 32h3v18h-3z" fill="#6b4a2f"/><circle cx="13.500" cy="32" r="9" fill="#3f8a45"/>',
    night: '<rect width="120" height="80" fill="#1b1a3f"/><circle cx="92" cy="15" r="7" fill="#f2f0dc"/><path d="M20 10h1.500v1.500H20zM48 7h1.500v1.500H48zM66 16h1.500v1.500H66zM110 30h1.500v1.500H110zM36 18h1.500v1.500H36z" fill="#fff"/><path d="M2 56V24h16v32zM22 56V32h15v24zM84 56V26h13v30zM101 56V36h17v20z" fill="#2c2560"/><path d="M18 24h1.500v32H18zM100 36h1.500v20H100z" fill="#ff3b8d"/><path d="M37 32h1.500v24H37zM83 26h1.500v30H83z" fill="#35eaff"/><path d="M6 30h3v4H6zm6 8h3v4h-3zM26 38h3v4h-3zM88 32h3v4h-3zM106 42h3v4h-3z" fill="#ffcf70"/><path d="M0 56h120v24H0z" fill="#20213a"/><path d="M54 48h12l34 32H20z" fill="#3a3c4d"/>',
  };
  const ROAD_LINE = '<path d="M59.500 50h1l.4 5h-1.800zM58.800 59h2.400l.6 7h-3.600zM57.800 71h4.400l.7 9h-5.800z" fill="#fff"/>';
  const trackArt = id => `<svg viewBox="0 0 120 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${TRACK_ART[id]}${ROAD_LINE}</svg>`;

  return {
    showScreen, refreshWallet, renderSound, renderMissions, missionToast, recordToast,
    updateHUD, resetHUD, popup, hint, showGameOver, renderCar, trackArt, icon,
  };
})();
