# Night Shift Lighthouse

A slow-paced, atmospheric browser management game. You are the night-shift
keeper of an isolated coastal lighthouse: keep the lamp fed and turning,
log the ships that pass, barter with the occasional trader, and piece
together a quiet coastal mystery over seven nights — told through a
crackling desk radio.

## How to run

No build step, no dependencies. Open `index.html` in any modern desktop
browser (double-clicking the file works), or serve the folder statically:

```bash
npx serve .        # or: python3 -m http.server
```

## How to play

- Each night runs 22:00 to 06:00 in roughly two and a half real minutes.
- **Lamp (1):** stoke the burner (`Space`), fit spare fuel cans, trim the
  lens (`T`), polish the reflector with brass parts, and choose a sweep
  mode — steady, fog pulse, or conserve — plus the sweep speed.
- **Ships (2):** click a light on the water to inspect a vessel. Choose
  its type, decide whether it was signalling, and try reading its name
  with the signal lamp (needs a bright, clean beam and decent weather).
  Accurate entries earn credits and reputation.
- **Trade (3):** the coastal trader ties up in the cove some nights.
  Barter credits and salvage for fuel, rations, brass, radio batteries,
  and chart notes. Prices drift with the weather.
- **Radio (4):** transmissions announce themselves with a crackle. Tune
  the dial to stream them; log the important ones to the journal (a
  battery gives clean copy).
- **Journal (5):** clues, night hints, and the occasional searchable
  drawer. Seven nights hold a complete story; after that, the watch
  continues in free play.
- Progress auto-saves to `localStorage`. "New shift" resets everything.

## Structure

```
index.html      markup shell
style.css       cozy-noir coastal styling
js/data.js      helpers + static data: nights, ships, clues, goods
js/audio.js     synthesized Web Audio ambience and effects
js/sim.js       game state, simulation, economy, save/load
js/render.js    canvas scene: sky, sea, beam, fog, rain, ships
js/ui.js        HUD, panels, toasts, modals, input, main loop
```
