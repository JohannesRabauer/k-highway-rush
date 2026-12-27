/* ============================================================
   Highway Rush – Main Entry Point (UI wiring)
   ============================================================ */

(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const saved = Progress.data;

  // ---- State ----
  let car = Cars.defs.find(c => c.id === saved.car && Progress.isOwned(c)) || Cars.defs[0];
  let track = Tracks.defs.find(t => t.id === saved.track) || Tracks.defs[0];
  let shownCar = Cars.defs.indexOf(car);

  const VIEWS = { 'screen-start': 'start', 'screen-car-select': 'garage', 'screen-track-select': 'track', 'screen-gameover': 'over' };
  function open(screen) {
    if (VIEWS[screen]) Game.setView(VIEWS[screen]);
    UI.showScreen(screen);
  }

  // ---- Boot ----
  function boot() {
    Audio.setMuted(saved.muted);
    UI.renderSound();
    buildTrackGrid();
    buildCarDots();
    Game.init($('game-canvas'));
    Game.setTrack(track);
    Game.setCar(car);
    openStart();
  }

  // ---- Screen: Start ----
  function openStart() {
    $('start-high-score').textContent = Game.getHighScore().toLocaleString('de-DE');
    $('start-car').textContent = car.name;
    $('start-track').textContent = track.name;
    open('screen-start');
  }

  function openGarage() {
    if (Game.getState() !== 'idle') Game.stopGame();
    shownCar = Cars.defs.indexOf(car);
    open('screen-car-select');
    showCar();
  }

  function openTracks() {
    updateTrackSelection();
    open('screen-track-select');
  }

  const click = (id, fn) => $(id).addEventListener('click', () => {
    Audio.resume();
    fn();
  });

  click('btn-play', play);
  click('btn-garage', () => { Audio.sfxClick(); openGarage(); });
  click('btn-track', () => { Audio.sfxClick(); openTracks(); });

  // ---- Screen: Car Selection ----
  function showCar() {
    const def = Cars.defs[shownCar];
    Game.setCar(def);
    UI.renderCar(def);
    document.querySelectorAll('.car-dot').forEach((d, i) => {
      d.classList.toggle('active', i === shownCar);
      d.classList.toggle('locked', !Progress.isOwned(Cars.defs[i]));
    });
  }

  function buildCarDots() {
    Cars.defs.forEach(def => {
      const dot = document.createElement('i');
      dot.className = 'car-dot';
      dot.style.setProperty('--c', '#' + def.bodyColor.toString(16).padStart(6, '0'));
      $('car-dots').appendChild(dot);
    });
  }

  function browse(step) {
    shownCar = (shownCar + step + Cars.defs.length) % Cars.defs.length;
    Audio.sfxClick();
    showCar();
  }
  click('car-prev', () => browse(-1));
  click('car-next', () => browse(1));

  click('btn-select-car', () => {
    const def = Cars.defs[shownCar];
    if (!Progress.isOwned(def)) {
      if (!Progress.buy(def)) { Audio.sfxDenied(); return; }
      Audio.sfxBuy();
      car = def;
      saved.car = car.id;
      Progress.save();
      showCar();
      return;
    }
    Audio.sfxClick();
    car = def;
    saved.car = car.id;
    Progress.save();
    openStart();
  });

  click('btn-back-start', () => {
    Audio.sfxClick();
    Game.setCar(car); // only looked at another one
    openStart();
  });

  // ---- Screen: Track Selection ----
  function buildTrackGrid() {
    Tracks.defs.forEach(def => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'track-card';
      card.dataset.trackId = def.id;
      card.innerHTML = `${UI.trackArt(def.id)}<span class="track-name">${def.name}</span>`;
      card.addEventListener('click', () => {
        Audio.resume();
        Audio.sfxClick();
        track = def;
        saved.track = def.id;
        Progress.save();
        updateTrackSelection();
        Game.setTrack(def);
      });
      $('track-grid').appendChild(card);
    });
  }

  function updateTrackSelection() {
    $('track-desc').textContent = track.desc;
    document.querySelectorAll('.track-card').forEach(c => {
      const on = c.dataset.trackId === track.id;
      c.classList.toggle('selected', on);
      c.setAttribute('aria-pressed', on);
    });
  }

  click('btn-start-game', play);
  click('btn-back-car', () => { Audio.sfxClick(); openStart(); });

  // ---- Drive ----
  const touch = window.matchMedia('(pointer: coarse)').matches;
  let nitroHintShown = false;

  function play() {
    UI.resetHUD();
    open('screen-game');
    Game.startGame({
      onUpdate: d => {
        UI.updateHUD(d);
        if (d.ready && !nitroHintShown && saved.runs <= 3) {
          nitroHintShown = true;
          UI.hint(touch ? 'Nitro ist voll: Tippe auf den <b>Blitz</b>!' : 'Nitro ist voll: Drücke die <b>Leertaste</b>!');
        }
      },
      onPopup: UI.popup,
      onMission: UI.missionToast,
      onNewRecord: UI.recordToast,
      onCrash: () => { UI.resetHUD(); UI.popup('BUMMS!', '', 'crash'); },
      onGameOver,
    });
    if (saved.runs <= 2) UI.hint(touch ? '<b>Tippe</b> links oder rechts, um die Spur zu wechseln.' : 'Wechsle die Spur mit den Tasten <kbd>←</kbd> <kbd>→</kbd>');
  }
  function onGameOver(result) {
    Game.setView('over');
    UI.showGameOver(result);
  }

  function pause() {
    if (!Game.pauseGame()) return;
    UI.renderMissions();
    $('pause-overlay').classList.remove('hidden');
    $('btn-resume').focus({ preventScroll: true });
  }
  function resume() {
    if (Game.getState() !== 'paused') return;
    $('pause-overlay').classList.add('hidden');
    if (document.activeElement) document.activeElement.blur();
    Game.resumeGame();
  }

  $('btn-pause').addEventListener('click', pause);
  $('btn-resume').addEventListener('click', resume);
  click('btn-quit-pause', () => {
    $('pause-overlay').classList.add('hidden');
    Game.stopGame();
    openStart();
  });
  // Fires on touch-down, a "click" would come too late in traffic.
  $('btn-nitro').addEventListener('pointerdown', e => { e.preventDefault(); Game.useNitro(); });

  // ---- Game Over ----
  click('btn-retry', play);
  click('btn-go-garage', () => { Audio.sfxClick(); openGarage(); });
  click('btn-home', () => { Game.stopGame(); openStart(); });

  // ---- Sound ----
  function toggleSound() {
    saved.muted = !saved.muted;
    Progress.save();
    Audio.setMuted(saved.muted);
    UI.renderSound();
  }
  document.querySelectorAll('.btn-sound').forEach(b => b.addEventListener('click', toggleSound));

  // ---- Keyboard shortcuts ----
  document.addEventListener('keydown', e => {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === 'm') toggleSound();
    // Enter works without clicking anything first
    if (key === 'enter' && document.activeElement === document.body) {
      const main = document.querySelector('.screen.active:not(#screen-game) .btn-primary');
      if (main) { e.preventDefault(); main.click(); }
    }
    if (key === 'escape' || key === 'p') {
      if (Game.getState() === 'running') pause();
      else resume();
    }
    if ($('app').dataset.screen === 'screen-car-select') {
      if (key === 'arrowleft') browse(-1);
      if (key === 'arrowright') browse(1);
    }
  });

  // Nobody should crash because a message popped up.
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', pause);
  document.addEventListener('contextmenu', e => { if (e.target === $('game-canvas')) e.preventDefault(); });

  // ---- Boot ----
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
