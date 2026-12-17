'use strict';
/* ============================================================
   Night Shift Lighthouse — js/audio.js
   A tiny synthesized sound engine: filtered-noise ambience
   (surf, wind, rain, radio static) plus small UI blips.
   Nothing is loaded from disk; everything is generated with
   the Web Audio API and only unlocked after a user gesture.
   ============================================================ */

const AudioSys = (() => {

  let ctx = null;        // AudioContext, created on first unlock()
  let master = null;     // master gain (mute control)
  let ready = false;
  let muted = false;

  // Ambient bed gains, adjusted live by the simulation.
  const beds = { surf: null, wind: null, rain: null, static: null };

  /* ---- helpers ------------------------------------------------ */

  // Two seconds of white noise, looped for every ambience bed.
  function noiseBuffer(c) {
    const len = c.sampleRate * 2;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Build one ambience bed: noise -> filter -> gain (+ optional LFO).
  function makeBed(filterType, freq, q, gain, lfo) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = filterType;
    filt.frequency.value = freq;
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filt).connect(g).connect(master);
    if (lfo) {
      const osc = ctx.createOscillator();
      osc.frequency.value = lfo.rate;
      const lg = ctx.createGain();
      lg.gain.value = lfo.amount;
      osc.connect(lg).connect(g.gain);
      osc.start();
    }
    src.start();
    return g;
  }

  /* ---- public-ish internals ----------------------------------- */

  function unlock() {
    if (ready) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return; }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);

    // Surf: slow swells of low-passed noise.
    beds.surf = makeBed('lowpass', 420, 0.4, 0.05, { rate: 0.07, amount: 0.035 });
    // Wind: meandering band-passed whistle.
    beds.wind = makeBed('bandpass', 320, 0.6, 0.028, { rate: 0.045, amount: 90 });
    // Rain bed and radio static start silent; the sim sets their level.
    beds.rain   = makeBed('highpass', 2600, 0.5, 0.0);
    beds.static = makeBed('bandpass', 1400, 1.2, 0.0);

    ready = true;
  }

  function resume() { if (ready && ctx.state === 'suspended') ctx.resume(); }

  function setMaster(on) {
    muted = !on;
    if (master) master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.05);
  }

  function isMuted() { return muted; }
  function isReady() { return ready; }

  // Weather-driven ambience levels.
  function setWeather(weather) {
    if (!ready) return;
    const rain = weather === 'Light Rain' ? 0.05 : 0;
    const wind = weather === 'Fog' ? 0.015 : (weather === 'Clear' ? 0.03 : 0.022);
    beds.rain.gain.setTargetAtTime(rain, ctx.currentTime, 1.5);
    beds.wind.gain.setTargetAtTime(wind, ctx.currentTime, 2.0);
  }

  // Radio static level 0..1 while tuned near a broadcast.
  function setStatic(level) {
    if (!ready) return;
    beds.static.gain.setTargetAtTime(0.06 * clamp(level, 0, 1), ctx.currentTime, 0.3);
  }

  /* ---- one-shot effects ---------------------------------------- */

  function blip(freq, dur, type, vol, slideTo) {
    if (!ready) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.08, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Warm mechanical click for buttons.
  function click() { blip(1900, 0.05, 'triangle', 0.045, 900); }

  // Two-note chime: a satisfying ledger entry.
  function chimeGood() { blip(660, 0.22, 'sine', 0.06); setTimeout(() => blip(880, 0.3, 'sine', 0.05), 110); }

  // Low soft tone: something went amiss.
  function chimeSoft() { blip(320, 0.35, 'sine', 0.05, 240); }

  // Radio burst: a crackle of noise plus a chirp, for a new transmission.
  function chirp() {
    if (!ready) return;
    blip(1200, 0.18, 'sawtooth', 0.02, 500);
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass'; filt.frequency.value = 1600; filt.Q.value = 1.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    src.connect(filt).connect(g).connect(master);
    src.start(t); src.stop(t + 0.55);
  }

  // The lamp being answered: three soft brass pings.
  function lampFlash() { blip(520, 0.4, 'sine', 0.05, 440); }

  return { unlock, resume, setMaster, isMuted, isReady, setWeather, setStatic,
           click, chimeGood, chimeSoft, chirp, lampFlash };
})();
