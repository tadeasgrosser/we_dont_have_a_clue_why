'use strict';
/* ============================================================
   Night Shift Lighthouse — js/ui.js
   HUD, tabbed panels, toasts, modals, keyboard shortcuts, and
   the main loop that ties simulation and rendering together.
   ============================================================ */

/* ------------------------------------------------------------
   Toasts
   ------------------------------------------------------------ */
function toast(text, kind) {
  const box = $id('toasts');
  const el = document.createElement('div');
  el.className = 'toast' + (kind === 'quiet' ? ' quiet' : '');
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 4) box.removeChild(box.firstChild);
  setTimeout(() => el.classList.add('fade'), 4200);
  setTimeout(() => el.remove(), 5200);
}

/* ------------------------------------------------------------
   Tabs
   ------------------------------------------------------------ */
let activeTab = 'lamp';

function setTab(name) {
  activeTab = name;
  document.querySelectorAll('#tabs button').forEach(b =>
    b.classList.toggle('active', b.dataset.tab === name));
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   HUD (cheap enough to refresh every frame)
   ------------------------------------------------------------ */
function updateHUD() {
  if (!S) return;
  $id('hudNight').textContent = 'Night ' + S.night + ' \u00b7 ' + scriptFor(S.night).title;
  $id('hudClock').textContent = gameClock();
  $id('hudWeather').textContent = S.weather;
  $id('hudCredits').textContent = S.credits + ' cr';
  $id('hudRep').textContent = 'repute ' + S.rep;

  $id('barFuel').style.width = S.fuel + '%';
  $id('valFuel').textContent = Math.round(S.fuel);
  $id('barHeat').style.width = S.heat + '%';
  $id('valHeat').textContent = Math.round(S.heat);
  $id('barLens').style.width = S.clarity + '%';
  $id('valLens').textContent = Math.round(S.clarity);
  $id('barHeat').style.background = S.heat > 82 ? 'linear-gradient(90deg,#5a1c1c,#d96a5a)'
                                  : 'linear-gradient(90deg,#5a3a1c,#e08b4a)';

  // Badges.
  const hasTrade = S.traderHere;
  $id('badgeTrade').classList.toggle('hidden', !hasTrade);
  const hasRadio = RUN.incoming.some(i => i.msg.clueId && !i.msg.decoded);
  $id('badgeRadio').classList.toggle('hidden', !hasRadio);
  const hasShip = S.ships.some(s => !s.logged && !s.buoy);
  $id('badgeLog').classList.toggle('hidden', !hasShip);

  // The answer button appears whenever a signalling vessel is out there.
  const canAnswer = S.ships.some(s => s.signaled && !s.logged && !s.buoy);
  $id('btnAnswer').classList.toggle('hidden', !canAnswer);
}

/* ------------------------------------------------------------
   Panel renderers
   ------------------------------------------------------------ */
function gaugeRow(label, val, max, color) {
  const pct = clamp((val / max) * 100, 0, 100);
  return '<div class="gauge-row"><label>' + label + '</label>' +
         '<div class="track"><i style="width:' + pct + '%;background:' + color + '"></i></div>' +
         '<span class="tiny" style="width:34px;text-align:right;color:var(--muted)">' + Math.round(val) + '</span></div>';
}

function renderLamp() {
  const beam = lampBrightness();
  const modeBtn = (m, label) =>
    '<button data-act="mode:' + m + '" class="' + (S.mode === m ? 'on' : '') + '">' + label + '</button>';
  return '<div class="grid3">' +
    '<div class="darkcard">' +
      '<h3 class="amber" style="font-family:Georgia,serif;font-weight:500;margin-bottom:6px">The Lamp</h3>' +
      gaugeRow('Fuel', S.fuel, 100, 'linear-gradient(90deg,#8a5a1c,#f0b350)') +
      gaugeRow('Heat', S.heat, 100, 'linear-gradient(90deg,#5a3a1c,#e08b4a)') +
      gaugeRow('Lens', S.clarity, 100, 'linear-gradient(90deg,#2a4a5e,#9fd4e8)') +
      gaugeRow('Beam', beam, 1.6, 'linear-gradient(90deg,#4a3a10,#ffd98a)') +
      '<p class="tiny notice" style="margin-top:8px">' +
        (S.fuel <= 0 ? 'The lamp is dark. Fit a spare fuel can.'
         : S.heat > 82 ? 'Running hot \u2014 soot is fouling the lens.'
         : beam > 1.0 ? 'Burning bright and steady.' : 'Burning low and quiet.') +
      '</p>' +
    '</div>' +
    '<div class="darkcard">' +
      '<h3 class="amber" style="font-family:Georgia,serif;font-weight:500;margin-bottom:6px">Tending</h3>' +
      '<div style="display:flex;flex-direction:column;gap:7px">' +
        '<button data-act="stoke">Stoke the burner <kbd>Space</kbd></button>' +
        '<button data-act="refuel">Fit spare fuel can \u00d7' + S.inv.fuelCan + '</button>' +
        '<button data-act="trim">Trim the lens <kbd>T</kbd></button>' +
        '<button data-act="polish">Polish reflector (brass \u00d7' + S.inv.brass + ')</button>' +
      '</div>' +
      '<div class="modes">' + modeBtn('steady', 'Steady sweep') + modeBtn('pulse', 'Fog pulse') +
        modeBtn('conserve', 'Conserve') + '</div>' +
      '<div class="sliderrow"><label class="tiny">Sweep</label>' +
        '<input type="range" id="speedDial" min="1" max="5" step="1" value="' + S.beamSpeed + '">' +
        '<span class="tiny">' + S.beamSpeed + '</span></div>' +
    '</div>' +
    '<div class="darkcard">' +
      '<h3 class="amber" style="font-family:Georgia,serif;font-weight:500;margin-bottom:6px">Tonight</h3>' +
      '<p class="tiny" style="margin-bottom:6px"><span class="amber">' + scriptFor(S.night).title + '</span></p>' +
      '<p class="tiny notice">' + S.hint + '</p>' +
      (S.traderHere ? '<p class="tiny" style="margin-top:8px"><span class="amber">A trader lies in the cove</span> \u2014 see the Trade tab.</p>' : '') +
      '<p class="tiny" style="margin-top:8px;color:var(--muted)">Inventory: ' +
        S.inv.fuelCan + ' fuel \u00b7 ' + S.inv.ration + ' rations \u00b7 ' + S.inv.brass + ' brass \u00b7 ' +
        S.inv.battery + ' batteries \u00b7 ' + S.inv.chart + ' charts \u00b7 ' + S.inv.salvage + ' salvage</p>' +
    '</div>' +
  '</div>';
}

function renderLogbook() {
  const ship = selectedShip();
  let inspect;
  const veer = S.ships.some(s => s.veer && !s.charted && !s.logged && !s.gateDone);

  if (ship) {
    const nameHtml = ship.buoy
      ? '<b>' + ship.name + '</b> <span class="parch-muted">(uncharted)</span>'
      : (ship.nameRead ? '<b>' + ship.name + '</b>'
         : (ship.unreadable ? '<span class="parch-muted">no name visible \u2014 plates dark</span>'
            : '<span class="parch-muted">name unreadable</span>'));
    const typeOptions = ship.buoy ? '' :
      '<select id="selType"><option value="">\u2014 vessel type \u2014</option>' +
      SHIP_TYPES.map(t => '<option value="' + t + '">' + t + '</option>').join('') + '</select>';
    inspect =
      '<div class="card" style="margin-bottom:10px">' +
        '<h3>' + (ship.buoy ? 'Observation' : 'Vessel alongside the beam') + '</h3>' +
        '<p class="tiny" style="margin-bottom:6px">Bearing ' + bearingText(ship.bearing) +
          ' \u00b7 lights: ' + (ship.dark ? 'none \u2014 she is running dark'
            : 'masthead + sidelights' + (ship.signaled ? ', <b>signalling in threes</b>' : '')) + '</p>' +
        '<p class="tiny" style="margin-bottom:8px">Name: ' + nameHtml + '</p>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
          typeOptions +
          (ship.buoy ? '' :
            '<label class="tiny"><input type="checkbox" id="chkSignal"> signalling</label>' +
            '<button data-act="readname" ' + (ship.nameRead || ship.unreadable ? 'disabled' : '') + '>Read name</button>') +
          '<button data-act="logship" class="primary">' + (ship.buoy ? 'Record observation' : 'Log entry') + '</button>' +
        '</div>' +
      '</div>';
  } else {
    inspect = '<p class="tiny notice" style="margin-bottom:10px">No vessel under inspection. Watch the horizon and click a light to inspect it.</p>';
  }

  const veerBtn = veer
    ? '<button data-act="markshoal" style="margin-bottom:10px">Mark the outer shoal (chart \u00d7' + S.inv.chart + ')</button>'
    : '';

  const tonight = S.logEntries.filter(e => e.night === S.night).slice(-9).reverse();
  const rows = tonight.map(e =>
    '<tr><td>' + e.time + '</td><td>' + e.name + '</td><td>' + e.type + '</td><td>' +
    e.bearing + '</td><td>' + e.signaled + '</td><td>' + (e.correct ? '\u2713' : '\u2013') + '</td></tr>').join('');

  return inspect + veerBtn +
    '<div class="card"><h3>Ship Logbook \u2014 Night ' + S.night + '</h3>' +
    (tonight.length
      ? '<table><tr><th>Time</th><th>Name</th><th>Type</th><th>Bearing</th><th>Signal</th><th>Acc.</th></tr>' + rows + '</table>'
      : '<p class="parch-muted tiny">Nothing logged yet tonight. Accurate entries earn credits and reputation.</p>') +
    '</div>';
}

function renderTrade() {
  if (!S.traderHere) {
    return '<div class="card"><h3>Trade</h3><p class="parch-muted tiny">The cove is empty. The coastal trader ties up some nights \u2014 watch for a masthead light below the point.</p></div>';
  }
  const flavor = [
    '\u201cFuel\u2019s dear in fog, keeper. Rations are honest any night.\u201d',
    '\u201cBatteries dry out at sea. You\u2019ll want spares for that radio of yours.\u201d',
    '\u201cYou keep Ruth\u2019s light now, do you? She traded here, forty winters back.\u201d',
    '\u201cChart notes, keeper? The outer shoal moved again this spring.\u201d',
  ][(S.night - 1) % 4];

  const rows = Object.keys(GOODS).map(g => {
    const own = S.inv[g] || 0;
    return '<tr><td>' + GOODS[g].name + '<div class="parch-muted tiny">' + GOODS[g].desc + '</div></td>' +
      '<td>' + buyPrice(g) + ' cr</td><td>\u00d7' + own + '</td>' +
      '<td><button data-act="buy:' + g + '" ' + (S.credits < buyPrice(g) ? 'disabled' : '') + '>Buy</button> ' +
      '<button data-act="sell:' + g + '" ' + (own <= 0 ? 'disabled' : '') + '>Sell ' + sellPrice(g) + '</button></td></tr>';
  }).join('');

  return '<div class="card">' +
    '<h3>Coastal Trader \u2014 moored in the cove</h3>' +
    '<p class="parch-muted tiny" style="margin-bottom:8px">' + flavor + ' <i>Prices drift with the weather and the night. You have ' + S.credits + ' cr.</i></p>' +
    '<table><tr><th>Goods</th><th>Price</th><th>Hold</th><th></th></tr>' + rows + '</table>' +
    '</div>';
}

function renderRadio() {
  const inc = tunedMessage();
  let readout;
  if (inc) {
    const shown = inc.msg.text.slice(0, Math.floor(inc.revealed));
    const garbled = !inc.msg.decoded && S.inv.battery <= 0;
    readout = (garbled ? scramble(shown) : shown) + (inc.revealed < inc.msg.text.length ? '\u258a' : '');
  } else {
    readout = '\u00b7 \u00b7 \u00b7  static, and the long hiss of the sea  \u00b7 \u00b7 \u00b7';
  }

  const presets = FREQ_PRESETS.map(p =>
    '<button data-act="tune:' + p.freq + '">' + p.label + ' (' + p.freq.toFixed(1) + ')</button>').join(' ');

  const incoming = RUN.incoming.slice().reverse().map(i => {
    const m = i.msg;
    const done = m.decoded ? '<span class="parch-muted">logged</span>'
      : (m.clueId ? '<button data-act="logradio:' + m.key + '">Log to journal' +
                   (S.inv.battery > 0 ? ' (battery)' : '') + '</button>'
                  : '<span class="parch-muted">bulletin</span>');
    return '<div class="clue"><span class="tag">' + m.time + ' \u00b7 ' + m.freq.toFixed(1) + '</span>' +
           '<b>' + m.from + '</b><div class="tiny parch-muted" style="margin-top:3px">' +
           (m.text.length > 110 ? m.text.slice(0, 110) + '\u2026' : m.text) + '</div>' +
           '<div style="margin-top:4px">' + done + '</div></div>';
  }).join('');

  return '<div class="grid2">' +
    '<div class="darkcard">' +
      '<h3 class="amber" style="font-family:Georgia,serif;font-weight:500;margin-bottom:6px">Radio Receiver</h3>' +
      '<div class="sliderrow"><label class="tiny">MHz</label>' +
        '<input type="range" id="freqDial" min="' + FREQ_MIN + '" max="' + FREQ_MAX + '" step="0.1" value="' + S.freq.toFixed(1) + '">' +
        '<span class="tiny" style="width:44px;text-align:right">' + S.freq.toFixed(1) + '</span></div>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">' + presets + '</div>' +
      '<div id="radioReadout">' + readout + '</div>' +
      '<p class="tiny notice" style="margin-top:6px">New stations announce themselves with a crackle \u2014 then tune to them before the traffic passes.</p>' +
    '</div>' +
    '<div class="card" style="max-height:190px;overflow:auto">' +
      '<h3>Traffic tonight</h3>' +
      (incoming || '<p class="parch-muted tiny">Only the weather and the waves, so far.</p>') +
    '</div>' +
  '</div>';
}

/* Without a battery, roughly a third of the words come through as noise.
   Deterministic per word position, so the text does not flicker on refresh. */
function scramble(text) {
  return text.split(' ').map((w, i) =>
    (w.length > 2 && i % 3 === 1) ? '\u2593\u2593\u2593' : w).join(' ');
}

function renderJournal() {
  const actions = pendingActions().map(a =>
    '<button data-act="journalaction:' + a.idx + '" style="margin-bottom:8px;display:block">' +
    a.ev.label + '</button>').join('');

  const clues = S.clues.map(c => {
    const cl = CLUES[c.id];
    return '<div class="clue"><span class="tag">Night ' + c.night + '</span><b>' + cl.title + '</b>' +
           '<div class="tiny" style="margin-top:3px">' + cl.body + '</div></div>';
  }).join('');

  return '<div class="card" style="max-height:100%;overflow:auto">' +
    '<h3>Case Notes \u2014 ' + scriptFor(S.night).title + '</h3>' +
    '<p class="parch-muted tiny" style="margin-bottom:8px">' + S.hint + '</p>' +
    (actions ? '<div style="margin-bottom:10px">' + actions + '</div>' : '') +
    (clues || '<p class="parch-muted tiny">No notes yet. Listen to the radio, log what passes, and watch the water.</p>') +
    '</div>';
}

/* Re-render the active panel; skip while the user is mid-interaction. */
function renderPanel(force) {
  if (!force && document.activeElement && $id('panelBody').contains(document.activeElement) &&
      /^(INPUT|SELECT)$/.test(document.activeElement.tagName)) return;
  const body = $id('panelBody');
  const html = activeTab === 'lamp' ? renderLamp()
             : activeTab === 'logbook' ? renderLogbook()
             : activeTab === 'trade' ? renderTrade()
             : activeTab === 'radio' ? renderRadio()
             : renderJournal();
  body.innerHTML = html;
  RUN.dirty = false;
}

/* ------------------------------------------------------------
   Modal layer
   ------------------------------------------------------------ */
function showModal(html) {
  $id('modalBox').innerHTML = html;
  $id('modalLayer').classList.remove('hidden');
  RUN.modalOpen = true;
}
function hideModal() {
  $id('modalLayer').classList.add('hidden');
  RUN.modalOpen = false;
  RUN.dirty = true;
}

function showIntro(hasSave) {
  showModal(
    '<div class="titleblock"><h1>Night Shift Lighthouse</h1>' +
    '<p class="subtitle">a slow watch on a cold coast</p></div>' +
    '<p>You are the night keeper at a lighthouse on the last houses\u2019 edge of the map. Keep the lamp fed and turning. Log what passes. Trade with who ties up. Listen to the radio, and mind what it almost says.</p>' +
    '<p class="dim tiny" style="margin-top:10px"><kbd>Space</kbd> stoke &middot; <kbd>T</kbd> trim lens &middot; <kbd>1\u20135</kbd> panels &middot; <kbd>M</kbd> mute &middot; click a light on the water to inspect it</p>' +
    '<div class="row">' +
    '<button class="primary" id="mNew">Begin Night 1</button>' +
    (hasSave ? '<button id="mContinue">Continue last watch</button>' : '') +
    '</div>');
  $id('mNew').onclick = () => { newGame(); };
  if (hasSave) $id('mContinue').onclick = () => { resumeGame(); };
}

function showDawnModal(dawnLines) {
  const isEpilogue = S.night > NIGHTS.length && !S.epilogueSeen;
  let stats =
    '<table>' +
    '<tr><td>Ships guided safely past the point</td><td>' + S.guidedCount + '</td></tr>' +
    '<tr><td>Logbook entries (accurate)</td><td>' + S.nightLogCount + ' (' + S.nightLogGood + ')</td></tr>' +
    '<tr><td>Credits on hand</td><td>' + S.credits + '</td></tr>' +
    '<tr><td>Reputation among boats</td><td>' + S.rep + '</td></tr>' +
    '</table>';
  const lines = dawnLines.map(l => '<p class="dim">' + l + '</p>').join('');

  if (isEpilogue) {
    S.epilogueSeen = true;
    saveGame();
    showModal(
      '<div class="titleblock"><h1>The Green Flash</h1>' +
      '<p class="subtitle">the file is closed, the light stays on</p></div>' +
      lines + stats +
      '<p>The Erasmus crew is home. The Coast Guard\u2019s report runs eleven pages and never once mentions the lighthouse, which is how lighthouses prefer it. Merrow\u2019s Buoy burns Ruth\u2019s pattern now \u2014 three and three \u2014 for anyone far from home.</p>' +
      '<p>And you? The oil is stacked, the lens is clean, and the tide is turning. There will be boats tomorrow, and weather, and the long dark to watch over. The light is yours.</p>' +
      '<div class="row"><button class="primary" id="mNext">Keep the light</button>' +
      '<button id="mReset">Start a new shift</button></div>');
  } else {
    showModal(
      '<h2>Dawn \u2014 end of Night ' + (S.night - 1) + '</h2>' +
      lines + stats +
      '<div class="row"><button class="primary" id="mNext">Begin Night ' + S.night + '</button></div>');
  }
  $id('mNext').onclick = () => { hideModal(); startNight(S.night); renderPanel(true); };
  const rs = $id('mReset');
  if (rs) rs.onclick = () => { hideModal(); newGame(); };
}

function showResetConfirm() {
  showModal(
    '<h2>New shift?</h2>' +
    '<p class="dim">This wipes the logbook, the journal, and every night you have kept. The sea will not remember either.</p>' +
    '<div class="row"><button id="mYes" class="primary">Yes, start over from Night 1</button>' +
    '<button id="mNo">Keep watching</button></div>');
  $id('mYes').onclick = () => { hideModal(); newGame(); };
  $id('mNo').onclick = () => { hideModal(); };
}

/* ------------------------------------------------------------
   Game start / resume / reset
   ------------------------------------------------------------ */
function newGame() {
  clearSave();
  S = freshState();
  startNight(1);
  hideModal();
  renderPanel(true);
}

function resumeGame() {
  const saved = loadGame();
  if (!saved) { newGame(); return; }
  S = saved;
  // Rebuild transient radio state for the current night.
  RUN.incoming = S.radioLog.filter(r => r.night === S.night)
                           .map(r => ({ msg: r, revealed: r.text.length }));
  RUN.dawnShown = false;
  hideModal();
  renderPanel(true);
}

/* ------------------------------------------------------------
   Panel action dispatch (event delegation)
   ------------------------------------------------------------ */
function handlePanelClick(el) {
  const act = el.dataset.act;
  if (!act) return;
  const [verb, arg] = act.split(':');
  switch (verb) {
    case 'mode':     S.mode = arg; AudioSys.click(); break;
    case 'stoke':    stoke(); break;
    case 'refuel':   refuel(); break;
    case 'trim':     trimLens(); break;
    case 'polish':   polishReflector(); break;
    case 'readname': { const sh = selectedShip(); if (sh) readShipName(sh); break; }
    case 'logship': {
      const sh = selectedShip();
      if (!sh) break;
      const sel = $id('selType');
      const chk = $id('chkSignal');
      logShip(sh, sel ? sel.value : '', chk ? chk.checked : false);
      break;
    }
    case 'markshoal':  markShoal(); break;
    case 'buy':        buyGood(arg); break;
    case 'sell':       sellGood(arg); break;
    case 'tune':       S.freq = parseFloat(arg); AudioSys.click(); break;
    case 'logradio':   logRadioMessage(arg); break;
    case 'journalaction': runAction(parseInt(arg, 10)); break;
    default: return;
  }
  el.blur();               // so Space keeps stoking instead of re-clicking
  renderPanel(true);
}

/* ------------------------------------------------------------
   Input wiring & boot
   ------------------------------------------------------------ */
function wireInput() {
  // Tabs.
  document.querySelectorAll('#tabs button').forEach(b =>
    b.addEventListener('click', () => setTab(b.dataset.tab)));

  // Panel clicks + change events (sliders).
  $id('panelBody').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]');
    if (btn) handlePanelClick(btn);
  });
  $id('panelBody').addEventListener('input', e => {
    if (e.target.id === 'speedDial') { S.beamSpeed = parseInt(e.target.value, 10); }
    if (e.target.id === 'freqDial')  { S.freq = parseFloat(e.target.value); }
  });
  $id('panelBody').addEventListener('change', e => {
    if (e.target.id === 'speedDial' || e.target.id === 'freqDial') renderPanel(true);
  });

  // Click a light on the water to inspect it.
  canvas.addEventListener('click', e => {
    if (RUN.modalOpen || !S) return;
    const rect = canvas.getBoundingClientRect();
    const ship = findShipAt(e.clientX - rect.left, e.clientY - rect.top, SCENE);
    if (ship) {
      RUN.selectedId = ship.id;
      setTab('logbook');
      AudioSys.click();
    }
  });

  // HUD buttons.
  $id('btnAnswer').addEventListener('click', e => { e.target.blur(); answerSignal(); });
  $id('btnMute').addEventListener('click', e => { e.target.blur(); toggleMute(); });
  $id('btnReset').addEventListener('click', showResetConfirm);

  // Keyboard shortcuts.
  window.addEventListener('keydown', e => {
    if (RUN.modalOpen) {
      if (e.key === 'Escape' && $id('mNo')) hideModal();
      return;
    }
    if (e.code === 'Space') { e.preventDefault(); stoke(); }
    else if (e.key === 't' || e.key === 'T') trimLens();
    else if (e.key === 'm' || e.key === 'M') toggleMute();
    else if (e.key >= '1' && e.key <= '5') {
      setTab(['lamp', 'logbook', 'trade', 'radio', 'journal'][parseInt(e.key, 10) - 1]);
    }
  });

  // Browsers require a user gesture before audio may start.
  window.addEventListener('pointerdown', () => { AudioSys.unlock(); AudioSys.resume(); }, { once: false });
}

function toggleMute() {
  AudioSys.unlock();
  AudioSys.setMaster(AudioSys.isMuted());
  $id('btnMute').textContent = 'Sound: ' + (AudioSys.isMuted() ? 'off' : 'on');
}

/* ------------------------------------------------------------
   Main loop
   ------------------------------------------------------------ */
let lastFrame = null;

function loop(ts) {
  requestAnimationFrame(loop);
  if (lastFrame === null) lastFrame = ts;
  const dt = Math.min(0.05, (ts - lastFrame) / 1000);
  lastFrame = ts;
  if (!S) return;

  if (!RUN.modalOpen) update(dt);

  updateHUD();
  render();

  RUN.uiTimer += dt;
  if (RUN.dirty || RUN.uiTimer > 0.4) {
    RUN.uiTimer = 0;
    renderPanel(false);
  }
}

function boot() {
  resizeScene();
  window.addEventListener('resize', resizeScene);
  wireInput();

  const saved = loadGame();
  RUN.modalOpen = true;
  showIntro(!!saved);
  // The scene needs a live state to draw before the player chooses.
  S = saved || freshState();
  if (!saved) startNight(1);

  requestAnimationFrame(loop);
}

boot();
