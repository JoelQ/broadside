import { shipSpec } from './fleet.js';
import { STORY } from './story.js';
import { PLACES, narrowsCastles, KOULES, MOLE_HEAD, MOUTH, BASIN } from './maps.js';
import { ribbon } from './shore.js';

// Every campaign mission, as data the engine can build. Most missions are one scene that changes as it
// goes (events on a clock, ships that wake, arrive or run); the pirate hunt and the finale are cruises of
// several fights with a pause between. A leg is one scene. `build(c)` returns a scenario:
//   env, wind { dir, str, steady }, islands [{ x, z, r }], seedIslands [seed, n], shoals [{ outline, depth, rough? }] (see makeShoal in coast.js),
//   current(x, z) -> [vx, vz], zones [{ name, x, z, r }], player { x, z, h, speed },
//   ships [{ id, spec, side, x, z, h, o }], objective, tip, check(S) -> 'won' | 'failed' | null, events [{ t, fn(S) }],
//   clock(S) -> { at, label, good? } | null: a deadline the player is racing (good: one they are holding out for),
//     or { frac, label } for a race that isn't on the clock (frac runs from 1 down to 0), shown as a countdown ("Dark in 0:42") until battle time `at`
// Headings: 0 is +z ("north"), PI/2 is +x ("east"). wind.dir is where the wind blows to.
// c: { side, foe, own, rnd, has(officer), carry } — side is 'venice' | 'ottoman' | null (prologue).
const PI = Math.PI;
const allOut = (S, ids) => ids.every((id) => S.by[id].out);
const pirate = (hull, name, grade, over) => shipSpec(hull, 'pirate', name, grade, over);

// ---------- 0. Home waters ----------
const home = {
  title: 'Home waters',
  build(c) {
    const w = c.rnd() * PI * 2;
    return {
      env: 'noon', wind: { dir: w, str: 1 }, seedIslands: [4242 + ((c.rnd() * 900) | 0), 4], coach: true,
      player: { x: 0, z: 0, h: w + PI / 2, speed: 7 },
      ships: [{ id: 'pirate', spec: pirate('sloop', 'Gorgona', 'poor', { captain: 'Despina', stock: { chain: 2, grape: 2, fire: 0 } }), side: 1, x: Math.sin(w + PI / 2 + 0.4) * 480, z: Math.cos(w + PI / 2 + 0.4) * 480, h: w - PI / 2 }],
      objective: 'Keep the pirate off the harbour: sink her, wreck her or take her',
      tip: 'She is quick but weak. Keep her in your arc and hammer her.',
      check: (S) => (S.by.pirate.out ? 'won' : null),
    };
  },
};

// ---------- 1. Powder for Candia ----------
// Venice: one run from the open sea into Candia harbour (see maps.js). A galliot keeps the picket; the patrol
// lies off the harbour, just out of reach of the Koules, and does not stir until it hears guns or sees you.
// East of the harbour, under the sea walls, banks run out from the shore with reefs among them that ground anything.
const theRun = {
  title: 'The run',
  build(c) {
    const near = (S, id, r) => Math.hypot(S.p.pos.x - S.by[id].pos.x, S.p.pos.z - S.by[id].pos.z) < r, patrol = [40, -200];
    return {
      env: 'golden', wind: { dir: PI / 2 - 0.5, str: 1 },
      ...PLACES.candia({ burning: false, shoals: [
        // the banks east of the harbour: one broad bank running out from under the eastern walls and curling west to the head of the mole
        { outline: [[132, 92], [150, 30], [200, -10], [255, -15], [300, 20], [350, 10], [392, -30], [400, -110], [392, -190], [375, -280], [400, -380], [450, -430], [520, -445], [600, -420],
          [655, -340], [680, -240], [720, -130], [725, -40], [700, 50], [640, 110], [560, 170], [500, 230], [420, 262], [340, 250], [290, 190], [240, 155], [180, 140]], depth: 2.8, rough: 14 },
        { outline: ribbon([[585, -215, 10], [610, -190, 16], [640, -172, 10]]), depth: 1.4 }, // reefs among them
        { outline: ribbon([[460, 0, 9], [480, 20, 15], [505, 32, 8]]), depth: 1.4 },
        { outline: ribbon([[312, -24, 8], [332, -8, 13], [350, 8, 7]]), depth: 1.4 },
        { outline: [[-540, -60], [-500, -170], [-420, -205], [-330, -170], [-305, -90], [-340, -10], [-430, 25], [-510, 0]], depth: 3.5, rough: 14 }, // a deeper bank to the west
      ] }),
      player: { x: 330, z: -860, h: -0.3, speed: 8 },
      zones: [{ name: 'harbour', x: 36, z: 150, r: 60 }], // the harbour mouth, between the Koules and the mole battery
      ships: [
        { id: 'picket', spec: shipSpec('galliot', c.foe, c.names.picket, 'line'), side: 1, x: 200, z: -420, h: PI },
        { id: 'heavy', spec: shipSpec('merchantman', c.foe, c.names.heavy, 'line', { ai: { reckless: 0.8, range: 130 } }), side: 1, x: -100, z: -240, h: PI / 2, o: { idle: true } },
        { id: 'brig', spec: shipSpec('brig', c.foe, c.names.brig, 'line', { ai: { reckless: 0.8, range: 90 } }), side: 1, x: 170, z: -170, h: -PI / 2, o: { idle: true } },
      ],
      objective: () => { const S = c.S; if (!S) return ''; return S.flag.alarm ? 'The patrol is under way. Reach the harbour, beat the patrol, or take one of them and sail in under her colours' : S.flag.seen ? 'The picket is rowing to warn the patrol: catch her, or be quick' : 'Bring the powder into Candia. The patrol off the harbour has not seen you yet'; },
      tip: 'The pale water is shoal: a ship that draws less than you floats over it, one that draws more sticks. Rocks in the water are reef, and nothing floats over those.',
      // the patrol gets under way at 200s whatever you do (see check); once the picket has seen you, the race is her row to the patrol
      clock: (S) => { if (S.flag.alarm) return null; const k = S.by.picket; if (!S.flag.seen || k.out) return { at: 200, label: 'Patrol stirs' }; return { frac: (Math.hypot(k.pos.x - patrol[0], k.pos.z - patrol[1]) - 110) / S.flag.seenD, label: 'Picket rowing for the patrol' }; },
      events: [
        { t: 5, fn: (S) => S.say('Manolis: “The galliot is their picket. If she sees us, she runs for the patrol.”', '') },
      ],
      check: (S) => {
        const k = S.by.picket;
        // the picket's whole job is to warn the patrol: once she sees you she rows for it
        if (!S.flag.seen && !k.out && (near(S, 'picket', 430) || k.hull < k.hullMax)) { S.flag.seen = true; S.flag.seenD = Math.max(1, Math.hypot(k.pos.x - patrol[0], k.pos.z - patrol[1]) - 110); k.ai.goTo = patrol; S.say('The picket has seen you, and she is rowing for the patrol'); }
        const warned = S.flag.seen && !k.out && Math.hypot(k.pos.x - patrol[0], k.pos.z - patrol[1]) < 110;
        if (warned) k.ai.goTo = null;
        if (!S.flag.alarm && (warned || near(S, 'heavy', 380) || near(S, 'brig', 380) || S.t > 200)) { S.flag.alarm = true; S.wake('heavy', warned ? 'The picket has reached the patrol: they are getting under way' : 'The patrol has seen you: they are getting under way'); S.wake('brig'); }
        return S.inZone('harbour') || allOut(S, ['heavy', 'brig']) || S.by.heavy.out === 'captured' || S.by.brig.out === 'captured' ? 'won' : null;
      },
    };
  },
};
// Ottomans: one approach. A guard ship outside the cove (see maps.js), the powder ship at anchor inside under her battery.
// At dark she weighs and runs for the open sea; if she gets clear, the powder reaches Candia.
const theCove = {
  title: 'The anchorage',
  build(c) {
    const exit = [840, -60];
    return {
      env: 'dusk', wind: { dir: 0.5, str: 0.8 }, ...PLACES.anchorage(),
      player: { x: -200, z: -620, h: 0.3, speed: 7 },
      ships: [
        { id: 'guard', spec: shipSpec('brig', c.foe, c.names.brig, 'line'), side: 1, x: -30, z: -60, h: PI, o: { idle: true } },
        { id: 'powder', spec: shipSpec('merchantman', c.foe, c.names.powder, 'poor', { magazine: 0.12, ai: { cuts: 0.4, plan: 'round' } }), side: 1, x: 25, z: 250, h: PI / 2, o: { crew: 0.6, anchored: true } },
        { id: 'battery', spec: shipSpec('battery', c.foe, 'The battery', 'line'), side: 1, x: -95, z: 205, h: 3.6 },
      ],
      focus: 'powder',
      objective: () => { const S = c.S; if (!S) return ''; return S.flag.dark ? 'She is under way for the open sea: stop her before she is clear' : 'Deal with the powder ship before dark: take her, burn her or sink her'; },
      tip: 'The red arc is the battery. It cannot bear east of the anchorage. Powder and fire do not mix.',
      clock: (S) => (S.flag.dark ? null : { at: 150, label: 'Dark' }),
      events: [
        { t: 5, fn: (S) => S.say('Manolis: “The battery is on the western point and looks south-west. It was built to stop ships coming the obvious way.”', '') },
        { t: 100, fn: (S) => S.say('The light is going. She will sail when it is gone.', '') },
        { t: 150, fn: (S) => { const w = S.by.powder; S.flag.dark = true; if (w.out || !w.anchored) return; w.weighT = 4; w.ai.goTo = exit; w.keepSail = true; S.addZone({ name: 'sea', x: exit[0], z: exit[1], r: 70, color: 0xff6a5a }); S.say('Dark: the powder ship is weighing anchor'); } },
      ],
      check: (S) => {
        const w = S.by.powder, g = S.by.guard;
        if (g.ai && g.ai.idle && (Math.hypot(S.p.pos.x - g.pos.x, S.p.pos.z - g.pos.z) < 300 || g.hull < g.hullMax)) S.wake('guard', 'The guard ship has seen you');
        if (!w.out && w.ai && w.ai.goTo && Math.hypot(w.pos.x - exit[0], w.pos.z - exit[1]) < 70) S.escape(w);
        return w.out === 'escaped' ? 'failed' : w.out ? 'won' : null;
      },
      failText: 'The powder ship is away into the dark',
    };
  },
};

// ---------- 2. Independent command: a pool of pirate fights ----------
const POOL = {
  // The brothers' galliots have taken a grain ship of yours in light airs. Polydeukes tows her for the pirates'
  // haven at the chart's edge, with a prize crew aboard; Kastor turns back to keep you off. If Polydeukes casts
  // off to fight, the prize crew make what sail they can. Stop the grain ship reaching the haven.
  tow: {
    title: 'The tow',
    build: (c) => {
      const haven = [770, 560], L = 50; // the towline
      return {
        env: 'noon', wind: { dir: 0.15, str: 0.45 }, seedIslands: [913, 3],
        player: { x: 40, z: -280, h: 0.5, speed: 4 },
        zones: [{ name: 'haven', x: haven[0], z: haven[1], r: 80, color: 0xff6a5a }],
        ships: [
          { id: 'b', spec: pirate('galliot', 'Polydeukes', 'poor'), side: 1, x: 140, z: 170, h: 1.25, o: { goTo: haven, speed: 3 } },
          { id: 'prize', spec: pirate('merchantman', c.names.grain || 'Santa Barbara', 'poor'), side: 1, x: 140 - Math.sin(1.25) * L, z: 170 - Math.cos(1.25) * L, h: 1.25, o: { crew: 0.18, sails: 0.5, speed: 3, sail: 0 } },
          { id: 'a', spec: pirate('galliot', 'Kastor', 'poor'), side: 1, x: 40, z: 130, h: PI + 0.3 },
        ],
        faces: ['kastor', 'polydeukes'],
        taunts: ['Kastor: “Keep rowing, brother. I will see to this one.”'],
        focus: 'prize',
        objective: () => { const S = c.S; if (!S) return ''; return S.flag.cast ? 'Polydeukes has cast off the tow, and the prize crew are making sail for the haven: stop the grain ship' : 'Polydeukes is towing your grain ship for the pirates’ haven: stop her getting there. Take her back, or finish the brothers'; },
        tip: 'In light airs a galliot rows rings round you, but a ship under tow goes at the pace of the boat towing her. Grape thins the men at the oars.',
        clock: (S) => { const z = S.by.prize; if (z.out) return null; return { frac: Math.min(1, (Math.hypot(z.pos.x - haven[0], z.pos.z - haven[1]) - 80) / 640), label: S.flag.cast ? 'Grain ship sailing for the haven' : 'Grain ship under tow' }; },
        events: [{ t: 6, fn: (S) => S.say('Manolis: “Polydeukes has her in tow. A galliot can row all day, but not with a grain ship on the end of a line.”', '') }],
        check: (S) => {
          const a = S.by.a, b = S.by.b, z = S.by.prize;
          if (z.out) return z.out === 'escaped' ? 'failed' : 'won';
          if (!S.flag.cast) {
            const near = Math.hypot(S.p.pos.x - z.pos.x, S.p.pos.z - z.pos.z) < 230 || Math.hypot(S.p.pos.x - b.pos.x, S.p.pos.z - b.pos.z) < 200;
            if (b.out || near || b.hull < b.hullMax * 0.85) {
              S.flag.cast = true; z.ai.goTo = haven; z.keepSail = true;
              if (!b.out) { b.ai.goTo = null; b.keepSail = false; S.say('Polydeukes casts off the tow and turns on you. The prize crew are making sail.', 'bad'); }
            } else { // under tow: the prize follows the line, and the galliot goes no faster than she can drag her
              b.speed = Math.min(b.speed, 2.6); b.sprint = false;
              const hx = Math.sin(b.heading), hz = Math.cos(b.heading), tx = b.pos.x - hx * L, tz = b.pos.z - hz * L;
              z.heading = Math.atan2(b.pos.x - z.pos.x, b.pos.z - z.pos.z); z.pos.x = tx; z.pos.z = tz; z.speed = 0; z.sailLevel = 0;
            }
          }
          if (Math.hypot(z.pos.x - haven[0], z.pos.z - haven[1]) < 80) { S.escape(z); return 'failed'; }
          if (a.out && b.out && !S.flag.struck) { S.flag.struck = true; S.take(z, `The brothers are beaten: the prize crew in the ${z.name} strike to you`); }
          return null;
        },
        failText: 'The grain ship is in under the pirates’ guns',
      };
    },
  },
  // Kara Osman and Lazaros have both come for a grain ship on a reef, and are fighting each other for her. Three
  // sides: each pirate fights whoever is nearest, and turns on whoever last hurt her (sc.grudge). Whoever wins goes
  // to the wreck, strips her and runs. Finish both.
  feud: {
    title: 'The feud',
    build: (c) => {
      const wreck = [10, 210], exit = [-880, 380];
      return {
        env: 'golden', wind: { dir: PI / 2 + 0.3, str: 1 }, seedIslands: [8086, 2], grudge: true,
        shoals: [{ outline: ribbon([[-20, 190, 14], [10, 210, 24], [40, 226, 12]]), depth: 1.4 }], // the reef she struck
        player: { x: 60, z: -430, h: -0.1, speed: 7 },
        zones: [{ name: 'wreck', x: wreck[0], z: wreck[1], r: 60 }],
        ships: [
          { id: 'w', spec: shipSpec('merchantman', c.own, c.names.grain || 'Santa Barbara', 'poor'), side: 0, x: wreck[0], z: wreck[1], h: 2.2, o: { hull: 0.35, crew: 0.1, anchored: true, noAI: true, wreck: true } },
          { id: 'k', spec: pirate('brig', 'Karabulut', 'line', { captain: 'Kara Osman' }), side: 1, x: -170, z: 250, h: 0.2 },
          { id: 'l', spec: pirate('merchantman', 'Chira', 'line', { captain: 'Lazaros' }), side: 2, x: 170, z: 170, h: PI + 0.3 },
        ],
        taunts: ['Kara Osman: “Stay out of this, or join him.”', 'Lazaros: “She is mine, Osman. Whoever that is, she is mine too.”'],
        faces: ['thorne'], // Lazaros sails on his own account, and is not on side 1
        objective: () => { const S = c.S; if (!S) return ''; return S.flag.strip ? `${S.flag.strip.name} is stripping the wreck: stop her before she has it all and runs` : 'Two pirates are fighting over a grain ship on the reef. Finish them both. Whoever wins will strip her and run'; },
        tip: 'Each of them fights whoever is nearest, and turns on whoever last hurt her. Let them wear each other down, but not for too long.',
        clock: (S) => (S.flag.strip && !S.flag.fled ? { at: S.flag.stripT, label: 'Wreck stripped' } : null),
        check: (S) => {
          const w = S.by.w, k = S.by.k, l = S.by.l;
          if (!w.out) { w.out = 'struck'; w.struck = true; w.aground = 1e9; }
          if (k.out === 'escaped' || l.out === 'escaped') return 'failed';
          const up = [k, l].filter((s) => !s.out);
          if (!up.length) return 'won';
          if (up.length === 1) {
            const s = up[0], dP = Math.hypot(S.p.pos.x - s.pos.x, S.p.pos.z - s.pos.z), atW = Math.hypot(s.pos.x - wreck[0], s.pos.z - wreck[1]) < 60;
            if (!S.flag.won1) { S.flag.won1 = true; S.say(`${s.name} has the better of it, and goes for the wreck`, 'bad'); }
            if (S.flag.fled) { /* running with the grain */ } else if (dP < 260 || s.hull < (S.flag.h ?? s.hull)) { s.ai.goTo = null; s.keepSail = false; S.flag.strip = null; } // you are on her: she fights
            else if (!S.flag.strip) { s.ai.goTo = wreck; s.keepSail = true; if (atW) { S.flag.strip = s; S.flag.stripT = S.t + 30; S.say(`${s.name} is alongside the wreck, swaying up the grain`, 'bad'); } }
            else if (atW) { s.speed = Math.min(s.speed, 0.5); s.sailLevel = 0; }
            S.flag.h = s.hull;
            if (S.flag.strip && !S.flag.fled && S.t >= S.flag.stripT) { S.flag.fled = true; S.say(`${s.name} has the grain, and is running for it`, 'bad'); }
            if (S.flag.fled) { s.ai.goTo = exit; s.keepSail = true; if (Math.hypot(s.pos.x - exit[0], s.pos.z - exit[1]) < 80 || dP > 800) { S.escape(s); return 'failed'; } }
          }
          return null;
        },
        failText: 'She is away with the grain',
      };
    },
  },
  // False colours turned round: you pass for a laden trader, and Murad comes to take you whole, with a galliot
  // running ahead of him. They will not fire on a prize they mean to keep. You are found out if you fire, if you
  // crowd on sail, or if either of them comes near enough to see what you are. The ship you sail is the disguise.
  bait: {
    title: 'The bait',
    build: (c) => {
      const look = (S) => ({ merchantman: 0, flagship: 0.25, brig: 0.45, galley: 0.9, galliot: 0.9 }[S.p.spec.hullId] ?? 0.7); // how little your ship looks like a trader
      return {
        env: 'golden', wind: { dir: PI / 2 + 0.2, str: 0.9 }, seedIslands: [8086, 3],
        player: { x: -140, z: -440, h: PI / 2, speed: 4 },
        ships: [
          { id: 'a', spec: pirate('flagship', 'Ejderha', 'poor', { captain: 'Murad' }), side: 1, x: -200, z: 260, h: PI, o: { crew: 0.55 } }, // half his people are away in prizes
          { id: 'g', spec: pirate('galliot', 'Yavru', 'poor'), side: 1, x: -380, z: 80, h: PI - 0.4 },
        ],
        taunts: ['Murad: “Heave to, friend. We only want the cargo.”'],
        focus: 'a',
        objective: () => { const S = c.S; if (!S) return ''; return S.flag.known ? 'They know you. Finish the Ejderha' : 'They take you for a laden trader, and are coming to take you whole. Choose your moment: finish the Ejderha'; },
        tip: 'Show no guns and no haste: a trader does not crowd on sail. Fire, or let them come close enough to see your decks, and the game is up. Your first broadside is free.',
        events: [{ t: 5, fn: (S) => { const susp = look(S); S.say(susp < 0.2 ? 'Manolis: “Gunports shut, and the guns run in. From out there we are a grain ship.”' : susp < 0.5 ? 'Manolis: “Gunports shut. She will pass for a trader at a distance, not close to.”' : 'Manolis: “No trader ever looked like this. They will know us long before they are alongside.”', ''); } }],
        check: (S) => {
          const a = S.by.a, g = S.by.g, p = S.p, susp = look(S);
          if (!S.flag.known) {
            const dA = Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z), dG = g.out ? 1e9 : Math.hypot(g.pos.x - p.pos.x, g.pos.z - p.pos.z);
            const why = S.fired ? 'You have shown your guns' : p.speed > 6.5 ? 'No laden trader makes that speed'
              : dG < 40 + 220 * susp ? 'The galliot has seen what you are' : dA < 25 + 150 * susp ? 'The Ejderha has seen what you are' : '';
            if (!why && dA < 34 && p.speed < 5) { S.flag.known = true; g.ai.goTo = null; g.keepSail = false; a.ai.goTo = null; a.keepSail = false; S.boardYou(a, true); return null; } // alongside, grapples over: she boards what she thinks is a trader
            if (why) {
              S.flag.known = true; S.say(`${why}: they know you`, 'bad');
              for (const s of [a, g]) if (!s.out) { s.ai.goTo = null; s.keepSail = false; }
            } else { // Murad comes to take you; his galliot runs ahead and lies off your quarter, watching
              a.ai.goTo = [p.pos.x, p.pos.z]; a.keepSail = true;
              if (!g.out) { const k = Math.min(1, 110 / (dG || 1)); g.ai.goTo = [p.pos.x + (g.pos.x - p.pos.x) * k, p.pos.z + (g.pos.z - p.pos.z) * k]; g.keepSail = true; if (dG < 130) { g.speed = Math.min(g.speed, Math.max(2, p.speed)); g.sprint = false; } }
            }
          }
          return a.out ? 'won' : null;
        },
      };
    },
  },
  // Kızıl Ayşe runs north up a lee shore for open water round the northern headland, and the wind is rising. She
  // draws little and cuts inside, over the bank off the headland; a deeper ship must go round the reef's end.
  // Full sail tears in a gale, and every broadside you turn to fire costs ground. If she rounds the head, she is gone.
  chase: {
    title: 'The chase',
    // Kızıl Ayşe is caught close in under a lee shore, and the wind is rising onto it. Her xebec points higher than
    // any square-rigger: she claws off to windward for the open sea, where nothing of yours can follow her. Catch her
    // before she is clear. To windward a broadside never bears without bearing away, and every one costs ground.
    build: (c) => {
      const out = [-430, 300];
      return {
        env: 'storm', wind: { dir: PI / 2, str: 1, steady: true }, ...PLACES.leeShore(),
        player: { x: 60, z: -330, h: 0.2, speed: 8 },
        zones: [{ name: 'open', x: out[0], z: out[1], r: 90, color: 0xff6a5a }],
        ships: [{ id: 'a', spec: pirate('xebec', 'Kasırga', 'line', { captain: 'Kızıl Ayşe' }), side: 1, x: 250, z: 60, h: -1.2, o: { goTo: out, speed: 6 } }],
        taunts: ['Kızıl Ayşe: “Let them follow us out. They will be on the rocks by dark.”'],
        objective: () => { const S = c.S; if (!S) return ''; return S.flag.fight ? 'She has turned to fight. Finish the Kasırga' : 'The Kasırga is clawing off the lee shore for the open sea: catch her before she is clear'; },
        tip: 'She points higher into the wind than a square rig can. A galley’s oars do not care where the wind is. The wind is rising onto the shore: full sail will tear before long.',
        clock: (S) => { const a = S.by.a; if (a.out) return null; return { frac: Math.min(1, (Math.hypot(a.pos.x - out[0], a.pos.z - out[1]) - 90) / 640), label: 'Kasırga clawing off to windward' }; },
        events: [
          { t: 5, fn: (S) => S.say(c.has('pilot') ? 'Pilot: “Glass is falling. It will blow harder before it blows less, and all of it onto that shore.”' : 'The glass is falling. It will blow harder, and all of it onto the shore.', '') },
          { t: 70, fn: (S) => S.wind(PI / 2, 1.35) },
          { t: 130, fn: (S) => { S.wind(PI / 2, 1.6); S.say('It is blowing a full gale now', ''); } },
        ],
        check: (S) => {
          const a = S.by.a, p = S.p;
          if (a.out) return a.out === 'escaped' ? 'failed' : 'won';
          const dP = Math.hypot(p.pos.x - a.pos.x, p.pos.z - a.pos.z);
          // close enough to grapple, she turns and fights: she has men enough to board most ships. Clear of you again, she claws on
          if (!S.flag.fight && (dP < 70 || a.hullR < 0.45)) { S.flag.fight = true; a.ai.goTo = null; a.keepSail = false; S.say('Kızıl Ayşe turns on you', 'bad'); }
          else if (S.flag.fight && dP > 220 && a.hullR >= 0.45) S.flag.fight = false;
          if (!S.flag.fight) { a.ai.goTo = out; a.keepSail = true; }
          if (Math.hypot(a.pos.x - out[0], a.pos.z - out[1]) < 90) { S.escape(a); return 'failed'; }
          return null;
        },
        failText: 'The Kasırga has clawed off into the open sea and is gone',
      };
    },
  },
  brothers: {
    title: 'The brothers',
    build: (c) => ({
      env: 'noon', wind: { dir: c.rnd() * 6, str: 0.5 }, seedIslands: [913, 3],
      player: { x: 0, z: -300, h: 0, speed: 5 },
      ships: [
        { id: 'a', spec: pirate('galliot', 'Kastor', 'poor'), side: 1, x: -160, z: 260, h: PI },
        { id: 'b', spec: pirate('galliot', 'Polydeukes', 'poor'), side: 1, x: 170, z: 300, h: PI },
      ],
      faces: ['kastor', 'polydeukes'], // the twins' galliots carry no captain's name
      objective: 'Two galliots hunting as a pair in light airs: finish both',
      tip: 'In light airs they are quicker than you. Grape thins the men at their oars.',
      check: (S) => (allOut(S, ['a', 'b']) ? 'won' : null),
    }),
  },
  leeShore: {
    title: 'A lee shore',
    build: (c) => ({
      env: 'storm', wind: { dir: PI / 2, str: 1.6, steady: true }, ...PLACES.leeShore(),
      player: { x: -60, z: -300, h: 0, speed: 8 },
      ships: [{ id: 'a', spec: pirate('brig', 'Karabulut', 'line', { captain: 'Kara Osman', ai: { plan: 'chain', reckless: 0.5 } }), side: 1, x: -260, z: 250, h: PI }],
      objective: 'A gale, and rocks under your lee: finish the Karabulut without going ashore',
      tip: 'A gale spoils everyone’s gunnery and tears full sail. Shorten sail, and keep off the shore to the east.',
      check: (S) => (S.by.a.out ? 'won' : null),
    }),
  },
  coveRaid: {
    title: 'The careenage',
    build: (c) => ({
      env: 'golden', wind: { dir: 0.5, str: 0.9 }, ...PLACES.careenage(),
      player: { x: 150, z: -470, h: -0.2, speed: 7 },
      ships: [
        { id: 'a', spec: pirate('xebec', 'Kasırga', 'line', { captain: 'Kızıl Ayşe', ai: { cuts: 0.6 } }), side: 1, x: 25, z: 250, h: PI / 2, o: { crew: 0.6, anchored: true } },
        { id: 'b', spec: pirate('sloop', 'Kounoupi', 'poor'), side: 1, x: -60, z: 30, h: PI },
      ],
      focus: 'a',
      objective: () => (c.S && c.S.flag.weighed ? 'The Kasırga is under way: finish her' : 'The Kasırga lies at anchor with half her crew ashore: finish her before she can get under way'),
      tip: 'At anchor she can only haul herself round slowly. Her lookout sloop will try to keep you busy.',
      clock: (S) => (S.flag.weighed || S.by.a.out ? null : { at: 120, label: 'Under way' }),
      events: [{ t: 120, fn: (S) => { const a = S.by.a; S.flag.weighed = true; if (a.out || !a.anchored) return; a.weighT = 3; S.say('The Kasırga is weighing anchor'); } }],
      check: (S) => (S.by.a.out ? 'won' : null),
    }),
  },
  landing: {
    title: 'The landing',
    build: (c) => ({
      env: 'dusk', wind: { dir: -0.6, str: 1 }, ...PLACES.landing(),
      player: { x: -120, z: -480, h: 0.2, speed: 7 },
      ships: [{ id: 'a', spec: pirate('merchantman', 'Chira', 'line', { captain: 'Lazaros', ai: { cuts: 0.75 } }), side: 1, x: 10, z: 175, h: PI / 2, o: { crew: 0.45, anchored: true } }],
      objective: () => (c.S && c.S.flag.back ? 'Her boats are back aboard: finish the Chira' : 'Lazaros’s men are ashore in the village: strike before the boats come back'),
      tip: 'She is at anchor with fewer than half her men aboard. That will not last.',
      clock: (S) => (S.flag.back || S.by.a.out ? null : { at: 110, label: 'Boats back' }),
      events: [{ t: 110, fn: (S) => { const a = S.by.a; if (a.out) return; S.flag.back = true; a.crew = Math.max(a.crew, a.crewMax * 0.9); if (a.anchored) a.weighT = 3; S.say('Her boats are back: she is manned again, and weighing'); } }],
      check: (S) => (S.by.a.out ? 'won' : null),
    }),
  },
  islets: {
    title: 'Among the islets',
    build: (c) => ({
      env: 'overcast', wind: { dir: c.rnd() * 6, str: 1 }, seedIslands: [5150, 9],
      shoals: [ // banks trailing off the islets
        { outline: ribbon([[-215, 150, 40], [-150, 200, 62], [-90, 250, 38]]), depth: 2.6 },
        { outline: ribbon([[110, 300, 45], [185, 325, 70], [255, 370, 40]]), depth: 2.6 },
        { outline: ribbon([[-40, 500, 35], [20, 480, 55], [80, 470, 35]]), depth: 2.6 },
        { outline: ribbon([[-300, 360, 35], [-260, 420, 55], [-240, 490, 30]]), depth: 2.6 },
      ],
      player: { x: 0, z: -350, h: 0, speed: 7 },
      ships: [{ id: 'a', spec: pirate('sloop', 'Mikri Gorgona', 'line', { captain: 'Despina’s daughter', ai: { range: 130 } }), side: 1, x: 40, z: 330, h: PI }],
      objective: 'A sloop that knows every rock here: run her down among the islets',
      tip: 'She floats over the shoals; a deeper ship does not. Chain shot will slow her.',
      check: (S) => (S.by.a.out ? 'won' : null),
    }),
  },
  falseColours: {
    title: 'False colours',
    build: (c) => ({
      env: 'golden', wind: { dir: PI / 2, str: 1 }, seedIslands: [8086, 3],
      player: { x: 0, z: -420, h: 0, speed: 6 },
      ships: [{ id: 'a', spec: pirate('flagship', 'Ejderha', 'line', { captain: 'Murad' }), side: 1, x: -40, z: 220, h: PI / 2, o: { crew: 0.6, hold: true, sail: 1 } }],
      objective: () => (c.S && c.S.by.a.ai.hold ? 'She takes you for a friend. Choose your moment: she will know you when you fire or come within a ship’s length' : 'Finish the Ejderha'),
      tip: 'Under a borrowed flag you may come as close as you dare. Your first broadside is free; make it a rake.',
      check: (S) => (S.by.a.out ? 'won' : null),
    }),
  },
};
// the fights the cruise draws from. The others stay in POOL for the playtest menu, to compare against, until they are cut.
const CRUISE = ['tow', 'feud', 'chase', 'bait', 'islets'];
const independent = {
  title: 'Independent command',
  legs(c) {
    const keys = [...CRUISE], pick = [];
    while (pick.length < 3) { const k = keys.splice((c.rnd() * keys.length) | 0, 1)[0]; pick.push(POOL[k]); }
    return pick;
  },
};

// ---------- 3. The calm ----------
// One scene. A dead calm with galleys coming out; at about two minutes the wind fills in from the north-east
// and brings a sailing ship with it. A sailing ship holds on until it can move; a galley tries to finish first.
const galleysDone = (S) => allOut(S, ['g1', 'g2']);
const calm = {
  title: 'Dead calm',
  build(c) {
    const W = 1.2 + PI, up = [Math.sin(1.2) * 560, Math.cos(1.2) * 560], clear = [Math.sin(1.2 - 1.1) * 680, Math.cos(1.2 - 1.1) * 680];
    return {
      env: 'golden', wind: { dir: W, str: 0.05, steady: true }, seedIslands: [1654, 2],
      player: { x: 0, z: 0, h: 0, speed: 0 },
      ships: [
        { id: 'g1', spec: shipSpec('galley', c.foe, c.names.galley1, 'line'), side: 1, x: -260, z: 430, h: PI - 0.5 },
        { id: 'g2', spec: shipSpec('galliot', c.foe, c.names.galley2, 'poor'), side: 1, x: 280, z: 400, h: PI + 0.5 },
      ],
      objective: () => { const S = c.S; if (!S) return ''; return S.flag.breeze ? (galleysDone(S) ? 'The galleys are done with. Finish the tall ship, or slip away upwind to the north' : 'The breeze has brought one of their sailing ships. Deal with the galleys; then finish her or slip away upwind') : galleysDone(S) ? 'The galleys are beaten, but the calm holds. Wait for the wind, and whatever it brings' : S.t > 95 ? 'Wind is coming from the north-east. Hold on' : 'No wind, and two galleys coming out under oars: live through the calm until the wind comes'; },
      tip: 'Without wind a sailing ship barely steers. G drops anchor: she holds still, her guns steady, and a spring on the cable lets A and D haul her broadside round.',
      clock: (S) => (S.flag.breeze ? null : { at: 130, label: 'Breeze', good: true }),
      events: [
        { t: 14, fn: (S) => { const l = STORY.rivals[c.side]; if (l) S.say(l, ''); } }, // the rival from Powder for Candia
        { t: 6, fn: (S) => { if (!S.p.spec.oars) S.say('Manolis: “No steerage way. Anchor, and we can still swing her on the spring.”', ''); } },
        { t: 95, fn: (S) => S.say('Manolis: “Wind on the water to the north-east. A little longer.”') },
        { t: 110, fn: (S) => S.wind(W, 0.5) },
        { t: 130, fn: (S) => { S.wind(W, 1); S.flag.breeze = true; S.say('The breeze is here. Manolis points north-east: a tall ship, coming down with the wind behind her. “They sent a friend.”'); S.add({ id: 'sail', spec: shipSpec('merchantman', c.foe, c.names.heavy, 'poor'), side: 1, x: up[0], z: up[1], h: Math.atan2(-up[0], -up[1]), o: { speed: 8 } }); } },
      ],
      check: (S) => {
        if (!S.flag.breeze) return null;
        if (galleysDone(S) && !S.flag.clear) { S.flag.clear = true; S.addZone({ name: 'clear', x: clear[0], z: clear[1], r: 90 }); }
        // once a sailing ship can move again the big galley wants no part of her, and a beaten galley has no reason to stay
        for (const id of ['g1', 'g2']) { const g = S.by[id], d = Math.hypot(g.pos.x - S.p.pos.x, g.pos.z - S.p.pos.z) || 1; if (!g.out && ((id === 'g1' && !S.p.spec.oars) || g.hullR < 0.6 || g.crewR < 0.55)) S.flee(g, [g.pos.x + ((g.pos.x - S.p.pos.x) / d) * 900, g.pos.z + ((g.pos.z - S.p.pos.z) / d) * 900]); }
        return allOut(S, ['g1', 'g2', 'sail']) || (S.flag.clear && S.inZone('clear')) ? 'won' : null;
      },
    };
  },
};

// ---------- 4. The straits ----------
// The Dardanelles (see maps.js): a winding channel with the Narrows above the middle, a castle on each
// shore there, and a bend round Nara point above them. The current sets south, out to sea, strongest in
// mid-channel and through the Narrows; inshore there is slack water, a back-eddy and shoals. The wind
// blows down the channel too.
const castle = (c, id, at, h) => ({ id, spec: shipSpec('castle', c.foe, c.names[id === 'west' ? 'castleW' : 'castleE'], 'poor', { bow: { n: 3 } }), side: 1, x: at[0], z: at[1], h });
// Venice: one scene. Up the strait through the Narrows, destroy the flagship fitting out in the bay above
// them, and get out again on the current.
const upStrait = {
  title: 'Up the strait',
  build(c) {
    const berth = [-292, 214];
    return {
      env: 'golden', ...PLACES.strait({ castleShips: true, fittingOut: berth }),
      player: { x: 0, z: -800, h: 0.3, speed: 6 },
      ships: [
        castle(c, 'west', narrowsCastles.west, PI / 2),
        castle(c, 'east', narrowsCastles.east, -PI / 2),
        { id: 'flag', spec: shipSpec('flagship', c.foe, c.names.flag, 'poor', { guns: 6, magazine: 0.06, ai: { cuts: 0.3 } }), side: 1, x: berth[0], z: berth[1], h: -1.1, o: { crew: 0.35, sails: 0.3, hull: 0.75, anchored: true } },
        { id: 'guard', spec: shipSpec('sloop', c.foe, c.names.picket, 'poor'), side: 1, x: -150, z: 250, h: PI, o: { idle: true } },
      ],
      focus: 'flag',
      objective: () => { const S = c.S; if (!S) return ''; return S.by.flag.out ? 'She is finished. Now get out: ride the current south, back through the Narrows' : 'Go up through the Narrows against the current, and destroy or take the flagship fitting out in the bay above them'; },
      tip: 'The castles cross their fire in mid-channel, where the current is strongest. Close under either shore their guns cannot bear, and an eddy sets north among the shoals.',
      check: (S) => {
        const f = S.by.flag, g = S.by.guard;
        if (!S.flag.above && S.p.pos.z > 40) { S.flag.above = true; S.say('Barbaro, at the glass: “There, in the bay under the point. Yards down on deck, lighters alongside. And one guard ship.” Whatever is done to her, the way home is the way you came.', ''); }
        if (g.ai && g.ai.idle && (S.p.pos.z > 90 || g.hull < g.hullMax)) S.wake('guard', 'The guard ship is coming down on you');
        if (f.out === 'captured') return 'won';
        if (f.out && !S.flag.exit) { S.flag.exit = true; S.addZone({ name: 'out', x: 0, z: -800, r: 120 }); S.say('Now get out: ride the current south'); }
        return f.out && S.inZone('out') ? 'won' : null;
      },
    };
  },
};
// Ottomans: one scene. Down the strait on the current, past the watch galley and under your own castles,
// to break the blockade lying across the mouth, out of the castles' reach.
const downStrait = {
  title: 'Down the strait',
  build(c) {
    return {
      env: 'golden', ...PLACES.strait(),
      player: { x: 0, z: 800, h: PI, speed: 8 },
      ships: [
        { id: 'picket', spec: shipSpec('galley', c.foe, c.names.galley1, 'line'), side: 1, x: 150, z: 430, h: -0.4 },
        { id: 'heavy', spec: shipSpec('merchantman', c.foe, c.names.heavy, 'line', { ai: { cuts: 0.5 } }), side: 1, x: -105, z: -600, h: PI / 2, o: { anchored: true } },
        { id: 'brig', spec: shipSpec('brig', c.foe, c.names.brig, 'crack', { ai: { cuts: 0.5 } }), side: 1, x: 105, z: -592, h: -PI / 2, o: { anchored: true } },
      ],
      focus: 'heavy',
      objective: 'Break the blockade at the mouth: take, sink or burn one of the two anchored ships, or make her cut her cable',
      tip: 'Coming down is fast and hard to undo; the eddies inshore are the only way back up. The blockade cannot dodge. Neither can you, once the current has you.',
      check: (S) => {
        if (!S.flag.seen && S.p.pos.z < -330) { S.flag.seen = true; S.say('İbrahim Reis: “They cannot run. Remember that neither can we.”', ''); }
        return S.by.heavy.out || S.by.brig.out || S.flag.cut ? 'won' : null;
      },
    };
  },
};

// ---------- 5. Candia ----------
// The harbour of Candia (see maps.js): the city behind its sea walls, the harbour closed by two moles, the
// Koules at the end of the western one and a battery on the head of the eastern. Each leg uses the same place.
const koules = (c, own, o) => ({ id: 'koules', spec: shipSpec('koules', own ? c.own : c.foe, c.names.koules, 'line'), side: own ? 0 : 1, x: KOULES[0], z: KOULES[1], h: PI, o });
const assaultMouth = {
  title: 'The mole',
  build(c) {
    return {
      env: 'dusk', wind: { dir: 0.4, str: 1 }, ...PLACES.candia({ koules: true, battery: true }),
      player: { x: -60, z: -560, h: 0.1, speed: 7 },
      ships: [
        koules(c, false),
        { id: 'battery', spec: shipSpec('battery', c.foe, 'The mole battery', 'line', { crew: 75 }), side: 1, x: MOLE_HEAD[0], z: MOLE_HEAD[1], h: PI + 0.3 },
        { id: 'guard', spec: shipSpec('galliot', c.foe, c.names.picket, 'line'), side: 1, x: 60, z: 10, h: PI },
      ],
      focus: 'battery',
      objective: 'Open the harbour mouth: silence the battery on the eastern mole or fire its magazine, by any means',
      tip: 'The sea fortress covers the open water south of the mouth. The mole battery looks across the mouth: it cannot bear along the outside of its own mole, to the east.',
      check: (S) => (S.by.battery.out ? 'won' : null),
    };
  },
};
// Both fleets are inside the harbour, fighting among the moorings. Theirs came in through the mouth.
const melee = {
  title: 'The harbour',
  build(c) {
    const attacker = c.side !== 'venice', deep = [[-190, 380], [20, 400], [220, 375]], mouth = [[-170, 220], [40, 200], [225, 215]];
    const f = ['brig', 'xebec', 'merchantman'].map((h, i) => [h, ...(attacker ? mouth : deep)[i]]), e = ['brig', 'galley', 'merchantman'].map((h, i) => [h, ...(attacker ? deep : mouth)[i]]);
    const fh = attacker ? 0 : PI, eh = attacker ? PI : 0;
    return {
      env: 'dusk', wind: { dir: PI / 2 + 0.2, str: 1 }, ...PLACES.candia(),
      player: attacker ? { x: MOUTH[0], z: 40, h: 0, speed: 6 } : { x: 60, z: 420, h: PI + 0.3, speed: 5 },
      ships: [
        ...f.map(([h, x, z], i) => ({ id: 'f' + i, spec: shipSpec(h, c.own, c.names.friends[i], 'poor'), side: 0, x, z, h: fh })),
        ...e.map(([h, x, z], i) => ({ id: 'e' + i, spec: shipSpec(h, c.foe, c.names.foes[i], 'line'), side: 1, x, z, h: eh })),
      ],
      objective: () => { const S = c.S; if (!S) return ''; const n = ['e0', 'e1', 'e2'].filter((id) => !S.by[id].out).length, m = ['f0', 'f1', 'f2'].filter((id) => !S.by[id].out).length; return `Both fleets are paired off inside the harbour. Choose where to weigh in — theirs still fighting: ${n} · ours: ${m}`; },
      tip: 'T picks your target. A ship already fighting one of ours has her attention elsewhere. The moles stop shot as well as ships.',
      check: (S) => (allOut(S, ['e0', 'e1', 'e2']) ? 'won' : null),
    };
  },
};
const flagDuel = (attacker) => ({
  title: 'The flagship',
  build(c) {
    return {
      env: 'storm', wind: { dir: PI / 2, str: 1 }, ...PLACES.candia({ koules: true, shoals: [ // banks either side of the approach
        { outline: [[-370, 40], [-350, -40], [-290, -62], [-235, -30], [-230, 40], [-280, 80]], depth: 3.5, rough: 12 },
        { outline: [[250, -50], [300, -100], [380, -80], [410, -10], [370, 50], [290, 45]], depth: 3.5, rough: 12 },
      ] }),
      player: { x: -40, z: -440, h: 0, speed: 6 },
      ships: [
        { id: 'flag', spec: shipSpec('flagship', c.foe, c.names.flag, 'line'), side: 1, x: 60, z: -20, h: PI, o: { crew: 0.7, hull: 0.65 } },
        koules(c, !attacker, attacker ? { crew: 0.6, guns: 0.5 } : { crew: 0.4 }), // half its guns dismounted in the fight for the harbour (story.js)
      ],
      objective: attacker ? 'Their flagship stands between you and the harbour mouth. Finish her, and mind the sea fortress' : 'Their commander is coming in for the harbour mouth. Finish his flagship under what is left of the sea fortress’s guns',
      tip: attacker ? 'The sea fortress’s arc is drawn on the water. Fight her outside it if you can.' : 'The sea fortress still has a few guns. Draw him under them.',
      check: (S) => (S.by.flag.out ? 'won' : null),
    };
  },
});
// Venice: the fireships come in on the wind for the harbour mouth. Get out through it and stop them.
const sortie = {
  title: 'The sortie',
  build(c) {
    const mole = [MOUTH[0], MOUTH[1] - 30];
    const fs = [[-200, -720], [0, -800], [210, -700]];
    return {
      env: 'dusk', wind: { dir: 1.2, str: 1, steady: true }, ...PLACES.candia(),
      player: { x: BASIN[0] + 10, z: BASIN[1] - 60, h: PI, speed: 7 },
      zones: [{ name: 'mole', x: mole[0], z: mole[1], r: 55, color: 0xff6a5a }],
      ships: [
        ...fs.map(([x, z], i) => ({ id: 'fs' + i, spec: shipSpec('sloop', c.foe, 'Fireship', 'poor', { guns: 0, bow: { n: 1, cal: 0, arc: 0.2 }, magazine: 0.3, fuse: 2, speed: 7, stock: {} }), side: 1, x, z, h: 0, o: { crew: 0.3, goTo: mole, sail: 3 } })),
        { id: 'escort', spec: shipSpec('galliot', c.foe, c.names.galley1, 'line'), side: 1, x: 60, z: -520, h: 0 },
      ],
      focus: 'fs1',
      objective: () => { const S = c.S; if (!S) return ''; return `Fireships are coming in on the wind for the harbour mouth. Get out and stop at least two of the three — stopped: ${S.flag.stopped || 0} · got through: ${S.flag.through || 0}`; },
      tip: 'They are packed with powder: fire is quickest. Do not be alongside when one goes up.',
      check: (S) => {
        let stopped = 0, through = 0;
        for (let i = 0; i < 3; i++) {
          const f = S.by['fs' + i];
          if (!f.out && Math.hypot(f.pos.x - mole[0], f.pos.z - mole[1]) < 55) { S.blow(f); f.reached = true; }
          if (f.reached) through++; else if (f.out) stopped++;
        }
        S.flag.stopped = stopped; S.flag.through = through;
        return through >= 2 ? 'failed' : stopped >= 2 ? 'won' : null;
      },
      failText: 'The harbour mouth is burning',
    };
  },
};

export const MISSIONS = {
  m0: { title: 'Home waters', pay: 150, legs: () => [home] },
  m1: { title: 'Powder for Candia', pay: 350, legs: (c) => (c.side === 'venice' ? [theRun] : [theCove]) },
  m2: { title: 'Independent command', pay: 450, legs: (c) => independent.legs(c) },
  m3: { title: 'The calm', pay: 500, legs: () => [calm] },
  m4: { title: 'The straits', pay: 600, legs: (c) => (c.side === 'venice' ? [upStrait] : [downStrait]) },
  m5: { title: 'Candia', pay: 0, legs: (c) => (c.side === 'venice' ? [sortie, melee, flagDuel(false)] : [assaultMouth, melee, flagDuel(true)]) },
};
export const ORDER = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'];
export const LEG_POOL = POOL;
