'use strict';
/* ============================================================
   Night Shift Lighthouse — js/data.js
   (tiny helpers first, since later files rely on them)
   ============================================================ */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp  = (a, b, t) => a + (b - a) * t;
const rand  = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const pick  = (arr) => arr[Math.floor(Math.random() * arr.length)];
const pad2  = (n) => String(n).padStart(2, '0');
const $id   = (id) => document.getElementById(id);

/* ============================================================
   Static data
   Static game data: constants, economy, ship pools, the clue
   journal, and the scripted seven-night mystery arc.
   ============================================================ */

const SAVE_KEY   = 'night-shift-lighthouse-v1';
const NIGHT_LEN  = 480;                 // game minutes per night (22:00 -> 06:00)
const TIME_SCALE = NIGHT_LEN / 150;     // game-minutes per real second (~2.5 min per night)
const SHIP_CROSS_MIN = 45;              // game-minutes for a ship to cross the horizon

const WEATHER_LIST = ['Clear', 'Mist', 'Light Rain', 'Fog'];

// Visual / gameplay profile of each weather state.
const WEATHER_INFO = {
  'Clear':      { fog: 0.05, rain: 0.0, vis: 1.00 },
  'Mist':       { fog: 0.30, rain: 0.0, vis: 0.85 },
  'Light Rain': { fog: 0.20, rain: 1.0, vis: 0.72 },
  'Fog':        { fog: 0.80, rain: 0.0, vis: 0.52 },
};

const SHIP_TYPES = ['Fishing Skiff', 'Trawler', 'Coaster', 'Cargo Freighter', 'Pilot Boat'];

const SHIP_NAMES = {
  'Fishing Skiff':   ['Petal', 'Kittiwake', 'Olive May', 'Sprat'],
  'Trawler':         ['Northern Pearl', 'Salt Rose', 'Herring Boy', 'Marlin'],
  'Coaster':         ['Corvid', 'Dunlin', 'Loch Ash', 'Gray Harrier'],
  'Cargo Freighter': ['Aldan Star', 'Iron Meredith', 'Vesper Dawn'],
  'Pilot Boat':      ['Gannet', 'Swiftsure', 'Leading Wind'],
};

// Trade goods. "base" is the fair-weather, first-night buy price.
const GOODS = {
  fuelCan: { name: 'Spare Fuel Can', base: 8, desc: '+40 lamp fuel' },
  ration:  { name: 'Ration Tin',     base: 4, desc: 'A warm meal before dawn' },
  brass:   { name: 'Brass Part',     base: 6, desc: 'Polishes the reflector (+25 lens)' },
  battery: { name: 'Radio Battery',  base: 7, desc: 'Decodes one transmission clearly' },
  chart:   { name: 'Chart Note',     base: 9, desc: 'Marks the shoal for one ship' },
  salvage: { name: 'Salvage',        base: 5, desc: 'Washed-up bric-a-brac' },
};

// Prices drift with the night count and sour gently in bad weather.
function tradeMultiplier() {
  const w = S.weather === 'Fog' ? 0.30 : (S.weather === 'Light Rain' ? 0.12 : 0);
  return 1 + (S.night - 1) * 0.04 + w;
}
function buyPrice(g)  { return Math.max(3, Math.round(GOODS[g].base * tradeMultiplier())); }
function sellPrice(g) { return Math.max(2, Math.round(GOODS[g].base * 0.55)); }

// Radio frequencies for the dial (VHF-ish coastal band).
const FREQ_MIN = 150, FREQ_MAX = 162;
const FREQ_PRESETS = [
  { label: 'Ch 16 · Calling', freq: 156.8 },
  { label: 'Old channel',     freq: 158.7 },
  { label: 'Weather',         freq: 161.0 },
];

/* ------------------------------------------------------------
   The mystery journal. Clues are unlocked in script order.
   ------------------------------------------------------------ */
const CLUES = {
  C1:   { title: 'A garbled fragment',
          body: '\u201c\u2026three flashes\u2026 green\u2026 that is not on any chart I hold\u2026\u201d The station fades before it can say more.' },
  C2:   { title: 'The Erasmus is overdue',
          body: 'Coast Guard notice: MV Erasmus, research vessel, five aboard, overdue since Tuesday. Last reported near Gull Reach.' },
  C3:   { title: 'A trawler running dark',
          body: 'A trawler passed with no lights and no name. Fishermen don\u2019t run dark in their own waters \u2014 unless they don\u2019t want to be counted.' },
  C4:   { title: 'Merrow\u2019s Buoy burns green',
          body: 'Three green flashes, a pause, then three more \u2014 from Merrow\u2019s Buoy, where no light is charted at all.' },
  C5:   { title: 'Numbers on a dead channel',
          body: 'A flat voice read numbers on an unused channel: \u201c4-4-1\u2026 2-9\u2026 row on the ebb.\u201d Then only static.' },
  C6:   { title: 'Ruth Calloway\u2019s unfinished log',
          body: 'In the cabinet: the old keeper\u2019s log, kept alone through forty winters. Her last entry stops mid-sentence \u2014 \u201cthe buoy burns green when the supply boat is due\u2014\u201d' },
  C7:   { title: 'The old recording',
          body: 'An old recording on the dead channel: \u201cIf the light reads three-and-three, row for the island, whatever else you hear.\u201d' },
  C8:   { title: 'Someone answered',
          body: 'The open boat answered your three flashes and turned toward Merrow Island. Whoever is out there is alive, and knows the old signal.' },
  C9:   { title: 'The Erasmus is beached',
          body: 'A weak voice on Channel 16: \u201c\u2026Erasmus\u2026 beached on the island\u2026 fresh water gone\u2026 six of us\u2026\u201d The Erasmus carried five.' },
  C10:  { title: 'The long watch',
          body: 'Coast Guard: a search party rows from Gull Reach at 01:00. They ask for a steady light on the Merrow channel until 04:00.' },
  C10b: { title: 'Steady light held',
          body: 'The beam held the channel all night. The rowboats found the island in the dark, and came back with six.' },
  C11:  { title: 'Safe aboard',
          body: 'The bosun of the Erasmus, by radio: \u201cSix of us, tired but whole. We steered by your light every hour. The green flashes were Ruth\u2019s supply signal \u2014 she never left a boat unlit.\u201d' },
  C12:  { title: 'Three and three, forever',
          body: 'The Coast Guard closes the file. Merrow\u2019s Buoy will carry Ruth\u2019s pattern from now on \u2014 three and three, for anyone far from home.' },
};

/* ------------------------------------------------------------
   Night scripts. Times are game-minutes after 22:00.
   radio : { t, freq, from, text, clue? }
   ships : { t, type, name, signaled?, dark?, bearing, clue?, buoy?, needsAnswer?, unreadable? }
   trader: game-minute the coastal trader ties up in the cove
   events: { t, kind: 'toast' | 'action', ... }
   ------------------------------------------------------------ */
const NIGHTS = [
  { // ---------------------------------------------------- Night 1
    title: 'First Watch',
    hint: 'Feed the lamp, keep the beam turning, and log what passes.',
    weather: [[0, 'Clear'], [260, 'Mist']],
    trader: null,
    radio: [
      { t: 35, freq: 161.0, from: 'Coastal Weather',
        text: 'Shipping outlook: fair skies, turning to mist after midnight. Winds light, south-westerly. A quiet night, keepers. Steam safe.' },
      { t: 220, freq: 156.8, from: 'Unknown station',
        text: '\u2026three flashes\u2026 green\u2026 that is not on any chart I hold\u2026 say again\u2026 three and\u2026',
        clue: 'C1' },
    ],
    ships: [
      { t: 100, type: 'Fishing Skiff', name: 'Petal', signaled: true, bearing: 214 },
    ],
    events: [
      { t: 15, kind: 'toast', text: 'Night settles over the point. The lamp is lit and the brass is warm.' },
    ],
  },
  { // ---------------------------------------------------- Night 2
    title: 'The Overdue',
    hint: 'A trader is expected in the cove. Listen to Channel 16 at the top of the watch.',
    weather: [[0, 'Clear'], [150, 'Mist']],
    trader: 40,
    radio: [
      { t: 25, freq: 156.8, from: 'Coast Guard',
        text: 'Attention all vessels: MV Erasmus, research vessel, five aboard, overdue since Tuesday. Last reported near Gull Reach. Report any sighting.',
        clue: 'C2' },
      { t: 260, freq: 161.0, from: 'Coastal Weather',
        text: 'Outlook: mist thickening toward dawn, patches of fog offshore. Visibility poor past the point.' },
    ],
    ships: [
      { t: 200, type: 'Trawler', name: '(running dark)', signaled: false, dark: true,
        bearing: 305, unreadable: true, clue: 'C3' },
    ],
    events: [],
  },
  { // ---------------------------------------------------- Night 3
    title: 'Merrow Light',
    hint: 'In fog, a pulse of light carries farther than a sweep. Watch the water for anything uncharted.',
    weather: [[0, 'Fog']],
    trader: 60,
    radio: [
      { t: 240, freq: 158.7, from: 'Dead channel',
        text: '\u2026 4-4-1 \u2026 2-9 \u2026 row on the ebb \u2026 4-4-1 \u2026 2-9 \u2026',
        clue: 'C5' },
    ],
    ships: [
      { t: 120, type: 'Buoy', name: 'Merrow\u2019s Buoy', bearing: 250, buoy: true, clue: 'C4' },
    ],
    events: [
      { t: 10, kind: 'toast', text: 'Fog walks in from the sea on soft feet. The fog-pulse mode was built for nights like this.' },
    ],
  },
  { // ---------------------------------------------------- Night 4
    title: 'The Old Keeper\u2019s Log',
    hint: 'The lamp room holds forty winters of somebody else\u2019s watch. There is time to look, tonight.',
    weather: [[0, 'Light Rain']],
    trader: 30,
    radio: [
      { t: 200, freq: 158.7, from: 'Old recording',
        text: '\u201c\u2026if the light reads three-and-three, row for the island, whatever else you hear\u2026\u201d A woman\u2019s voice, thin through the static.',
        clue: 'C7' },
    ],
    ships: [],
    events: [
      { t: 60, kind: 'action', id: 'cabinet', label: 'Search the lamp-room cabinet', clue: 'C6',
        text: 'You climb the lamp-room stair. In the old cabinet, under a coil of wick, lies a leather logbook \u2014 Ruth Calloway\u2019s, unfinished.' },
    ],
  },
  { // ---------------------------------------------------- Night 5
    title: 'Three and Three',
    hint: 'If a light asks in threes, answer in threes. The Answer button flashes the lamp.',
    weather: [[0, 'Mist'], [120, 'Fog']],
    trader: null,
    radio: [
      { t: 280, freq: 156.8, from: 'Weak station',
        text: '\u201c\u2026Erasmus\u2026 beached on the island\u2026 fresh water gone\u2026 six of us\u2026\u201d The signal gutters and dies.',
        clue: 'C9' },
    ],
    ships: [
      { t: 150, type: 'Fishing Skiff', name: 'Tern', signaled: true, bearing: 118,
        needsAnswer: true, clue: 'C8' },
    ],
    events: [],
  },
  { // ---------------------------------------------------- Night 6
    title: 'The Long Watch',
    hint: 'Hold a steady light on the Merrow channel, 01:00 to 04:00. Keep the fuel up.',
    weather: [[0, 'Light Rain']],
    trader: null,
    radio: [
      { t: 20, freq: 156.8, from: 'Coast Guard',
        text: 'All keepers: search party rows from Gull Reach at 01:00. Hold a steady light on the Merrow channel until 04:00. God speed to all hands.',
        clue: 'C10' },
    ],
    ships: [
      { t: 380, type: 'Pilot Boat', name: 'Gull Reach Rescue', signaled: true, bearing: 75 },
    ],
    events: [
      { t: 170, kind: 'toast', text: 'Far out, oar-locks creak. The window begins \u2014 hold a steady light on the channel.' },
    ],
  },
  { // ---------------------------------------------------- Night 7
    title: 'The Green Flash',
    hint: 'The sea lies calm. One more watch before the file closes.',
    weather: [[0, 'Clear']],
    trader: 100,
    radio: [
      { t: 40, freq: 156.8, from: 'MV Erasmus \u2014 bosun',
        text: 'Safe aboard the rescue boat. Six of us, tired but whole. Tell the keeper: we saw your light every hour and steered by it. The green flashes were Ruth\u2019s supply signal. She never left a boat unlit.',
        clue: 'C11' },
      { t: 300, freq: 156.8, from: 'Coast Guard',
        text: 'Coast Guard closes the file on the Erasmus. Merrow\u2019s Buoy will carry the old pattern from now on. Three and three, for anyone far from home.',
        clue: 'C12' },
    ],
    ships: [
      { t: 200, type: 'Coaster', name: 'Corvid', signaled: true, bearing: 160 },
    ],
    events: [
      { t: 15, kind: 'toast', text: 'The sea lies calm as poured glass. The brass gleams, and the night is almost kind.' },
    ],
  },
];

// Flavor for the endless free watch after the story closes.
const FLAVOR_WEATHER = [
  'Outlook: fair, with a long swell from the west. A good night to keep a clean lens.',
  'Outlook: mist offshore, clearing by the ebb. Nothing on the chart but the chart.',
  'Outlook: light rain after two. The lamp drinks a little faster in the wet. Keep her fed.',
  'Outlook: fog banks drifting down from the north. Pulse her slow and steady, keeper.',
];
const FLAVOR_NIGHT = [
  'The kettle sings. Somewhere out there, a light blinks three and three.',
  'A moth circles the lantern room, then decides against it.',
  'You find one of Ruth\u2019s old wick-trimmers in the drawer. It still cuts clean.',
  'The tide turns with a long sigh against the rocks below.',
  'Merrow\u2019s Buoy blinks faithfully far out, three and three, all night long.',
];

/* Free-play night template, used after the seven scripted nights. */
function genericNight(n) {
  const radio = [{ t: irand(30, 320), freq: 161.0, from: 'Coastal Weather', text: pick(FLAVOR_WEATHER) }];
  if (Math.random() < 0.5) {
    radio.push({ t: irand(60, 380), freq: pick([156.8, 158.7]), from: 'Passing boat',
      text: pick(['Lighthouse, this is the Petal \u2014 light looked grand tonight, as always. Good watch.',
                  'Any station \u2014 is the old channel still watched? \u2026No reply. Static, then the sea.',
                  'Keeper, the buoy\u2019s pattern is a comfort in this fog. Keep her turning.']) });
  }
  return {
    title: 'Free Watch ' + (n - 7),
    hint: 'The light is yours now. Keep it burning, and see who passes.',
    weather: [[0, pick(WEATHER_LIST)]],
    trader: Math.random() < 0.4 ? irand(40, 140) : null,
    radio: radio,
    ships: [],
    events: [{ t: 20, kind: 'toast', text: pick(FLAVOR_NIGHT) }],
  };
}
