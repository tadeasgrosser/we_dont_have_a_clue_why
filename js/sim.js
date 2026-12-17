'use strict';
/* ============================================================
   Night Shift Lighthouse — js/sim.js
   The simulation core: game state, autosave, the lamp, ships,
   the radio, trading, and the flow of nights. Rendering and
   UI live in render.js / ui.js.
   ============================================================ */

/* ------------------------------------------------------------
   Persistent state (S) and transient runtime state (RUN)
   ------------------------------------------------------------ */
let S = null;

const RUN = {
  clock: 0,          // real seconds since boot (drives visual motion)
  incoming: [],      // broadcasts on air tonight: { msg, revealed }
  readCd: 0,         // cooldowns, in real seconds
  trimCd: 0,
  answerPulse: 0,    // >0 while the lamp is flashing an answer
  answerDone: null,  // pending ship that was answered, for clue grant
  dawnShown: false,
  saveTimer: 0,
  uiTimer: 0,
  dirty: true,       // panel content needs re-render
};

function freshState() {
  return {
    ver: 1,
    night: 1,
    t: 0,                    // game-minutes since 22:00
    credits: 14,
    rep: 0,
    freq: 156.8,
    // Lamp
    fuel: 70,
    heat: 22,
    clarity: 100,
    stoked: 0,               // game-minutes of burner boost left
    mode: 'steady',          // steady | pulse | conserve
    beamSpeed: 3,
    // Inventory
    inv: { fuelCan: 2, ration: 2, brass: 1, battery: 2, chart: 0, salvage: 0 },
    wellFed: true,
    // World
    weather: 'Clear',
    ships: [],
    nextShipId: 1,
    spawnPlan: [],           // { t, fired, cfg }
    // Records
    logEntries: [],          // { night, time, name, type, bearing, signaled, correct }
    radioLog: [],            // { key, night, time, from, freq, text, clueId, decoded }
    clues: [],               // unlocked clue ids, in order
    actionsDone: [],
    hint: '',
    nightLogCount: 0,
    nightLogGood: 0,
    guidedCount: 0,
    darkPasses: 0,
    holdMiss: 0,
    holdResolved: false,
    traderHere: false,
    freePlay: false,
    epilogueSeen: false,
    doneEvents: [],          // "night:index" keys of fired scripted events
  };
}

/* ------------------------------------------------------------
   Save / load
   ------------------------------------------------------------ */
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* private mode: play on */ }
}

function loadGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.ver !== 1) return null;
    return s;
  } catch (e) { return null; }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
}

/* ------------------------------------------------------------
   Night scripts
   ------------------------------------------------------------ */
function scriptFor(n) {
  return NIGHTS[n - 1] || genericNight(n);
}

/* ------------------------------------------------------------
   Night lifecycle
   ------------------------------------------------------------ */
function startNight(n) {
  const wasScripted = S ? (n <= NIGHTS.length) : true;
  S.night = n;
  S.t = 0;
  S.ships = [];
  S.spawnPlan = [];
  S.stoked = 0;
  S.heat = 22;
  S.traderHere = false;
  S.nightLogCount = 0;
  S.nightLogGood = 0;
  S.guidedCount = 0;
  S.darkPasses = 0;
  S.holdMiss = 0;
  S.holdResolved = false;
  S.doneEvents = S.doneEvents.filter(k => !k.startsWith(n + ':'));
  RUN.incoming = [];
  RUN.dawnShown = false;
  RUN.answerPulse = 0;

  const sc = scriptFor(n);
  S.hint = sc.hint;

  // Weather timeline: start at the first entry, evolve through the night.
  S.weather = (sc.weather[0] || [0, 'Clear'])[1];
  S.weatherScript = sc.weather;

  // Random spawn plan, on top of the scripted ships. A well-fed
  // keeper spots a little more traffic.
  const count = 3 + Math.floor(n / 2) + (S.wellFed ? 1 : 0) + irand(0, 1);
  const times = [];
  for (let i = 0; i < count; i++) times.push(rand(60, 430));
  times.sort((a, b) => a - b);
  let last = -100;
  for (const t of times) {
    if (t - last < 40) continue;      // keep ships comfortably apart
    last = t;
    const cfg = randomShipConfig();
    if (n >= 3 && Math.random() < 0.22) cfg.veer = true;   // the outer shoal is hungry
    S.spawnPlan.push({ t, fired: false, cfg });
  }

  AudioSys.setWeather(S.weather);
  RUN.dirty = true;
  saveGame();
}

/* Build a randomized vessel. */
function randomShipConfig() {
  const roll = Math.random();
  const type = roll < 0.28 ? 'Fishing Skiff'
             : roll < 0.54 ? 'Trawler'
             : roll < 0.74 ? 'Coaster'
             : roll < 0.90 ? 'Cargo Freighter'
             : 'Pilot Boat';
  return {
    type, name: pick(SHIP_NAMES[type]),
    signaled: Math.random() < 0.45,
    dark: false, bearing: irand(30, 330),
    dir: Math.random() < 0.5 ? 1 : -1,
    unreadable: Math.random() < 0.25,
  };
}

/* Turn a config into a live ship object. */
function spawnShip(cfg) {
  const ship = {
    id: S.nextShipId++,
    type: cfg.type,
    name: cfg.name,
    signaled: !!cfg.signaled,
    dark: !!cfg.dark,
    bearing: cfg.bearing,
    dir: cfg.dir || 1,
    x: cfg.dir === -1 ? 1.08 : -0.08,
    clue: cfg.clue || null,
    buoy: !!cfg.buoy,
    unreadable: !!cfg.unreadable,
    needsAnswer: !!cfg.needsAnswer,
    veer: !!cfg.veer,
    charted: false,
    answered: false,
    nameRead: false,
    logged: false,
    gateDone: false,
    grounded: false,
    slow: false,
    wobble: rand(0, Math.PI * 2),
  };
  S.ships.push(ship);
  if (!ship.buoy) toast('A light on the horizon \u2014 ' + bearingText(ship.bearing) + '. Click it to inspect.', 'quiet');
  return ship;
}

function bearingText(b) { return Math.round(b) + '\u00b0'; }

/* ------------------------------------------------------------
   Dawn
   ------------------------------------------------------------ */
function endNight() {
  // The long watch (Night 6) resolves at 04:00-ish or at dawn.
  resolveHoldWindow(true);

  // Rations: a warm meal is worth a little.
  let dawnLines = [];
  if (S.inv.ration > 0) {
    S.inv.ration--;
    S.wellFed = true;
    S.credits += 1;
    dawnLines.push('A ration tin, heated on the lamp housing. You eat watching the sky pale (+1 cr).');
  } else {
    S.wellFed = false;
    dawnLines.push('No rations left. Tea again. The next watch may be a little quieter for it.');
  }

  // The tide brings things in.
  const washed = irand(0, 2) + (S.weather === 'Light Rain' ? 1 : 0);
  if (washed > 0) {
    S.inv.salvage += washed;
    dawnLines.push('The morning tide left ' + washed + ' piece' + (washed > 1 ? 's' : '') + ' of salvage on the shingle.');
  }

  if (S.darkPasses > 0) {
    S.rep = Math.max(0, S.rep - 1);
    dawnLines.push('Word drifts back that ships passed in darkness last night. Reputation slips a little.');
  }

  // Night 8+: the story is over; keep the summaries short.
  S.night += 1;
  if (S.night > NIGHTS.length) {
    S.freePlay = true;
  }
  saveGame();
  showDawnModal(dawnLines);
}

/* Night 6: track the steady-light window and resolve it. */
function resolveHoldWindow(force) {
  if (S.night !== 6 || S.holdResolved) return;
  if (!force && S.t < 362) return;
  S.holdResolved = true;
  const success = S.holdMiss < 30;
  if (success) {
    unlockClue('C10b');
    S.rep += 2;
    S.credits += 5;
    toast('The light held the channel all night. The rowboats found the island, and came back with six (+5 cr).');
  } else {
    toast('Your beam wandered in the small hours. The rowers used hand lanterns \u2014 and made it back anyway.');
  }
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   The lamp
   ------------------------------------------------------------ */
const BURN_RATE = { steady: 0.085, pulse: 0.16, conserve: 0.05 };

function burnMult() { return S.night === 6 ? 1.18 : 1; }

function lampBrightness() {
  if (S.fuel <= 0) return 0;
  let base;
  if (S.mode === 'conserve') base = 0.55;
  else if (S.mode === 'pulse') {
    const p = (Math.sin(RUN.clock * 2.4) + 1) / 2;
    base = p > 0.55 ? 1.5 : 0.45;
  } else base = 1.0;
  base *= 0.55 + 0.45 * (S.clarity / 100);
  base += (S.stoked > 0 ? 0.25 : 0);
  return clamp(base, 0, 1.6);
}

function stoke() {
  if (S.fuel <= 0) { toast('The fuel drum is dry \u2014 fit a spare fuel can first.'); AudioSys.chimeSoft(); return; }
  S.stoked = 25;                 // 25 game-minutes of a brighter, hungrier flame
  S.heat = clamp(S.heat + 8, 0, 100);
  AudioSys.click();
  RUN.dirty = true;
}

function refuel() {
  if (S.inv.fuelCan <= 0) { toast('No spare fuel cans. The trader carries them.'); AudioSys.chimeSoft(); return; }
  S.inv.fuelCan--;
  S.fuel = Math.min(100, S.fuel + 40);
  toast('The drum glugs full. +40 fuel.');
  AudioSys.chimeGood();
  RUN.dirty = true;
}

function trimLens() {
  if (RUN.trimCd > 0) return;
  RUN.trimCd = 4;
  S.clarity = Math.min(100, S.clarity + 12);
  AudioSys.click();
  RUN.dirty = true;
}

function polishReflector() {
  if (S.inv.brass <= 0) { toast('No brass parts left. The trader sometimes stocks them.'); AudioSys.chimeSoft(); return; }
  S.inv.brass--;
  S.clarity = Math.min(100, S.clarity + 25);
  toast('The reflector drinks the lamplight again. +25 lens.');
  AudioSys.chimeGood();
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   Radio
   ------------------------------------------------------------ */
function receiveMessage(msg) {
  const key = 'n' + S.night + ':' + msg.freq + ':' + Math.round(msg.t);
  const entry = { key, night: S.night, time: gameClock(), from: msg.from,
                  freq: msg.freq, text: msg.text, clueId: msg.clue || null, decoded: false };
  // Avoid duplicates if a saved night is resumed.
  if (!S.radioLog.some(r => r.key === key)) S.radioLog.push(entry);
  RUN.incoming.push({ msg: entry, revealed: 0 });
  AudioSys.chirp();
  toast('The radio crackles \u2014 a station on ' + msg.freq.toFixed(1) + '.');
  RUN.dirty = true;
}

function tunedMessage() {
  let best = null, bestD = 0.7;
  for (const inc of RUN.incoming) {
    const d = Math.abs(S.freq - inc.msg.freq);
    if (d < bestD) { bestD = d; best = inc; }
  }
  return best;
}

function logRadioMessage(key) {
  const inc = RUN.incoming.find(i => i.msg.key === key);
  if (!inc || inc.msg.decoded) return;
  const hasBattery = S.inv.battery > 0;
  if (hasBattery) {
    S.inv.battery--;
    inc.msg.decoded = true;
    S.credits += 1;
    toast('Clean copy, logged for the record (+1 cr).');
  } else {
    inc.msg.decoded = true;
    toast('Logged through the static \u2014 the words came hard without a fresh battery.');
  }
  if (inc.msg.clueId) unlockClue(inc.msg.clueId);
  AudioSys.chimeGood();
  RUN.dirty = true;
}

function unlockClue(id) {
  if (!CLUES[id] || S.clues.some(c => c.id === id)) return;
  S.clues.push({ id, night: S.night });
  toast('Added to the journal: \u201c' + CLUES[id].title + '\u201d');
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   Trading
   ------------------------------------------------------------ */
function buyGood(g) {
  const p = buyPrice(g);
  if (S.credits < p) { toast('Not enough credits for ' + GOODS[g].name + '.'); AudioSys.chimeSoft(); return; }
  S.credits -= p;
  S.inv[g] = (S.inv[g] || 0) + 1;
  AudioSys.click();
  RUN.dirty = true;
}

function sellGood(g) {
  if ((S.inv[g] || 0) <= 0) return;
  S.inv[g]--;
  S.credits += sellPrice(g);
  AudioSys.click();
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   Ships: inspection, reading names, logging
   ------------------------------------------------------------ */
function selectedShip() {
  return S.ships.find(s => s.id === RUN.selectedId && !s.logged) || null;
}

function findShipAt(px, py, scene) {
  let best = null, bestD = 44;
  for (const s of S.ships) {
    if (s.logged) continue;
    const p = shipScreenPos(s, scene);
    const d = Math.hypot(px - p.x, py - p.y);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

/* Chance the keeper can read a hull name by signal lamp. */
function nameReadChance() {
  const w = WEATHER_INFO[S.weather] || WEATHER_INFO.Clear;
  return lampBrightness() * 0.45 + (S.clarity / 100) * 0.35 - (1 - w.vis) * 0.9;
}

function readShipName(ship) {
  if (RUN.readCd > 0 || ship.nameRead) return;
  RUN.readCd = 3;
  if (ship.unreadable) {
    toast('No name to read. She keeps her plates dark.');
    AudioSys.chimeSoft();
    RUN.dirty = true;
    return;
  }
  if (nameReadChance() > 0.55) {
    ship.nameRead = true;
    toast('The name comes clear in the signal lamp: ' + ship.name + '.');
    AudioSys.chimeGood();
  } else {
    const why = S.fuel <= 0 ? 'The lamp is dark \u2014 no light to read by.'
              : S.clarity < 50 ? 'Too much soot on the lens to read by.'
              : S.weather === 'Fog' ? 'The fog swallows the signal light.'
              : 'Too far, and the beam too thin. Try again when she is nearer.';
    toast(why);
    AudioSys.chimeSoft();
  }
  RUN.dirty = true;
}

/* Record a logbook entry for a ship. Returns nothing; updates state. */
function logShip(ship, guessType, guessSignaled) {
  if (ship.logged) return;
  ship.logged = true;

  if (ship.buoy) {
    // The buoy is an observation, not a vessel: record it and bank the clue.
    S.logEntries.push({ night: S.night, time: gameClock(), name: ship.name,
                        type: 'Observation', bearing: bearingText(ship.bearing),
                        signaled: 'green, 3-and-3', correct: true });
    S.nightLogCount++;
    if (ship.clue) unlockClue(ship.clue);
    toast('Observation recorded. It stays with you.');
    AudioSys.chimeGood();
    RUN.selectedId = null;
    RUN.dirty = true;
    return;
  }

  const typeCorrect = guessType === ship.type;
  const nameCorrect = ship.nameRead;
  const signalCorrect = !!guessSignaled === ship.signaled;
  let score = 0;
  if (typeCorrect) score += 2;
  if (nameCorrect) score += 1;
  if (signalCorrect) score += 1;

  S.logEntries.push({ night: S.night, time: gameClock(),
                      name: ship.nameRead ? ship.name : '(unreadable)',
                      type: guessType || 'Uncertain', bearing: bearingText(ship.bearing),
                      signaled: guessSignaled ? 'yes' : 'no',
                      correct: typeCorrect && signalCorrect });
  S.nightLogCount++;
  if (typeCorrect) S.nightLogGood++;

  if (score > 0) {
    S.credits += score;
    if (typeCorrect) S.rep += 1;
    toast('Logged: ' + (ship.nameRead ? ship.name : 'an unnamed vessel') + ' (+' + score + ' cr)');
    AudioSys.chimeGood();
  } else {
    toast('Logged \u2014 though the record disagrees with the sea somewhere.');
    AudioSys.chimeSoft();
  }
  if (ship.clue) unlockClue(ship.clue);
  S.rep = clamp(S.rep, 0, 99);
  RUN.selectedId = null;
  RUN.dirty = true;
}

/* Mark the shoal for a veering ship (consumes a Chart Note). */
function markShoal() {
  const target = S.ships.find(s => s.veer && !s.charted && !s.logged && !s.gateDone);
  if (!target) { toast('No vessel is standing toward the shoal just now.'); return; }
  if (S.inv.chart <= 0) { toast('You have no chart notes to mark it with.'); AudioSys.chimeSoft(); return; }
  S.inv.chart--;
  target.charted = true;
  target.veer = false;
  S.credits += 3;
  toast('You mark the outer shoal on the chart and signal it across. She steadies her helm (+3 cr).');
  AudioSys.chimeGood();
  RUN.dirty = true;
}

/* Flash the lamp three times: the old signal. */
function answerSignal() {
  if (RUN.answerPulse > 0) return;
  RUN.answerPulse = 3;   // three pulses, drawn by render.js
  AudioSys.lampFlash();

  const boat = S.ships.find(s => s.needsAnswer && !s.answered && !s.logged);
  if (boat) {
    boat.answered = true;
    boat.slow = true;                       // she turns toward the island
    unlockClue(boat.clue);
    toast('Three flashes answer yours from the dark water, and the boat turns toward Merrow Island.');
  } else {
    toast('You flash three times. Somewhere far off, a light blinks back \u2014 three and three.');
  }
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   Scripted actions (journal buttons)
   ------------------------------------------------------------ */
function pendingActions() {
  const out = [];
  const sc = scriptFor(S.night);
  (sc.events || []).forEach((ev, i) => {
    if (ev.kind !== 'action') return;
    if (S.doneEvents.includes(S.night + ':' + i)) return;
    if (S.t >= ev.t) out.push({ idx: i, ev });
  });
  return out;
}

function runAction(idx) {
  const sc = scriptFor(S.night);
  const ev = (sc.events || [])[idx];
  if (!ev || ev.kind !== 'action') return;
  const key = S.night + ':' + idx;
  if (S.doneEvents.includes(key)) return;
  S.doneEvents.push(key);
  unlockClue(ev.clue);
  toast(ev.text);
  AudioSys.chimeGood();
  RUN.dirty = true;
}

/* ------------------------------------------------------------
   Main simulation tick (dt in real seconds)
   ------------------------------------------------------------ */
function update(dt) {
  RUN.clock += dt;
  if (RUN.readCd > 0) RUN.readCd = Math.max(0, RUN.readCd - dt);
  if (RUN.trimCd > 0) RUN.trimCd = Math.max(0, RUN.trimCd - dt);
  if (RUN.answerPulse > 0) RUN.answerPulse = Math.max(0, RUN.answerPulse - dt);

  const gmin = dt * TIME_SCALE;      // game-minutes elapsed
  S.t += gmin;

  /* --- weather timeline --- */
  const sc = scriptFor(S.night);
  let wx = S.weather;
  for (const [wt, name] of (S.weatherScript || [])) if (S.t >= wt) wx = name;
  if (wx !== S.weather) {
    S.weather = wx;
    AudioSys.setWeather(wx);
    toast('The weather turns: ' + wx + '.');
    RUN.dirty = true;
  }

  /* --- scripted events (radio, ships, trader, toasts, actions) --- */
  (sc.radio || []).forEach((m, i) => {
    const key = S.night + ':r' + i;
    if (S.t >= m.t && !S.doneEvents.includes(key)) {
      S.doneEvents.push(key);
      receiveMessage(m);
    }
  });
  (sc.ships || []).forEach((m, i) => {
    const key = S.night + ':s' + i;
    if (S.t >= m.t && !S.doneEvents.includes(key)) {
      S.doneEvents.push(key);
      spawnShip(m);
    }
  });
  (sc.events || []).forEach((ev, i) => {
    const key = S.night + ':' + i;
    if (ev.kind === 'action') return;                    // handled via journal button
    if (S.t >= ev.t && !S.doneEvents.includes(key)) {
      S.doneEvents.push(key);
      toast(ev.text, 'quiet');
    }
  });
  if (sc.trader != null && S.t >= sc.trader && !S.traderHere) {
    S.traderHere = true;
    toast('A masthead light in the cove \u2014 the coastal trader has tied up for the night.');
    AudioSys.chirp();
  }

  /* --- random spawn plan --- */
  for (const sp of S.spawnPlan) {
    if (!sp.fired && S.t >= sp.t) { sp.fired = true; spawnShip(sp.cfg); }
  }

  /* --- lamp dynamics --- */
  if (S.stoked > 0) S.stoked = Math.max(0, S.stoked - gmin);

  const bright = lampBrightness();
  if (S.fuel > 0) {
    let burn = BURN_RATE[S.mode] || BURN_RATE.steady;
    if (S.stoked > 0) burn += 0.15;
    S.fuel = Math.max(0, S.fuel - burn * burnMult() * gmin);
    if (S.fuel === 0) toast('The lamp gutters and goes dark. The sea keeps moving without it.');
  }

  const heatTarget = S.fuel > 0 ? 20 + bright * 58 : 12;
  S.heat += (heatTarget - S.heat) * Math.min(1, gmin * 0.05);
  if (S.heat > 82) {
    S.clarity = Math.max(0, S.clarity - 1.3 * gmin);
    if (!RUN.sootWarned) { RUN.sootWarned = true; toast('Soot is baking onto the lens. Trim it, or let the flame rest.'); }
  } else if (S.heat < 70) RUN.sootWarned = false;
  S.clarity = Math.max(0, S.clarity - 0.12 * gmin);     // gentle, constant wear

  /* --- ships --- */
  for (let i = S.ships.length - 1; i >= 0; i--) {
    const sh = S.ships[i];
    if (!sh.buoy) {
      const spd = (sh.slow ? 0.35 : 1) * (gmin / SHIP_CROSS_MIN);
      sh.x += sh.dir * spd;
      sh.wobble += dt * 2;
      // The "gate": mid-passage, when your beam matters most.
      if (!sh.gateDone && ((sh.dir > 0 && sh.x >= 0.52) || (sh.dir < 0 && sh.x <= 0.48))) {
        sh.gateDone = true;
        evaluateGate(sh);
      }
      if (sh.x > 1.15 || sh.x < -0.15) S.ships.splice(i, 1);
    }
  }

  /* --- radio streaming + static --- */
  const inc = tunedMessage();
  if (inc) inc.revealed = Math.min(inc.msg.text.length, inc.revealed + dt * 45);
  AudioSys.setStatic(inc ? 1 - Math.abs(S.freq - inc.msg.freq) / 0.7 : 0);

  /* --- the long watch window --- */
  if (S.night === 6 && !S.holdResolved && S.t >= 180 && S.t <= 360) {
    if (!(S.fuel > 0 && S.mode === 'steady')) S.holdMiss += gmin;
  }
  resolveHoldWindow(false);

  /* --- dawn --- */
  if (S.t >= NIGHT_LEN && !RUN.dawnShown) {
    RUN.dawnShown = true;
    endNight();
  }

  /* --- autosave --- */
  RUN.saveTimer += dt;
  if (RUN.saveTimer > 10) { RUN.saveTimer = 0; saveGame(); }
}

/* What happens when a ship crosses the middle of the bay. */
function evaluateGate(sh) {
  if (sh.veer && !sh.charted) {
    sh.grounded = true;
    S.rep = Math.max(0, S.rep - 1);
    toast('A hull scrapes the outer shoal. She limps off by degrees. You could have marked it on a chart.');
    AudioSys.chimeSoft();
    RUN.dirty = true;
    return;
  }
  if (sh.buoy) return;
  const w = WEATHER_INFO[S.weather] || WEATHER_INFO.Clear;
  const guided = lampBrightness() > 0.8 && S.clarity > 35 && w.vis > 0.6 ||
                 lampBrightness() > 1.2 && S.clarity > 35;
  if (guided) {
    S.guidedCount++;
    S.credits += 1;
    toast('Your beam holds steady \u2014 a ship clears the point safely (+1 cr).');
  } else if (S.fuel <= 0) {
    S.darkPasses++;
    toast('A ship passes in darkness. Your light is out, and someone notes it.');
  }
  RUN.dirty = true;
}

/* Clock string for the current game-minute. */
function gameClock() {
  const total = 22 * 60 + Math.floor(S.t);
  const h = Math.floor(total / 60) % 24;
  return pad2(h) + ':' + pad2(total % 60);
}
