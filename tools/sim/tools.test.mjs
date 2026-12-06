// The tools check themselves: a fight tool that quietly sets up the wrong fight gives numbers that look fine and
// mean nothing. Each test here pins down one thing a tool promises (see tools/balance/README.md), so that a change
// to the harness or the rules that breaks the promise fails here, not in a conclusion drawn from it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './headless.mjs';

const { G, H } = await load();
const foe = () => G.ships.find((s) => s.id === 'pirate');
// closest the two ships came, from a leg's per-second trace
const closest = (trace) => Math.min(...trace.map((l) => l.match(/me (-?\d+),(-?\d+).*pirate:(-?\d+),(-?\d+)/)).filter(Boolean).map((m) => Math.hypot(m[1] - m[3], m[2] - m[4])));

test('a duel starts both ships fully manned', () => {
  for (const [a, b] of [['xebec', 'galley'], ['sloop', 'flagship'], ['brig', 'brig']]) {
    H.duel({ a, b, seed: 3, maxT: 0.1, route: [{ kill: 'all', move: 'duel', ammo: 'round' }] });
    assert.equal(G.player.crew, G.player.crewMax, `${a}'s crew against ${b}`);
    assert.equal(foe().crew, foe().crewMax, `${b}'s crew against ${a}`);
  }
});

test('a duel gives her the hull asked for', () => {
  H.duel({ a: 'sloop', b: 'galley', seed: 3, maxT: 0.1, route: [{ kill: 'all', move: 'duel', ammo: 'round' }] });
  assert.equal(G.player.spec.cls.toLowerCase(), 'sloop');
  assert.equal(foe().spec.cls.toLowerCase(), 'galley');
});

test('the hug captain gets inside grape range', () => {
  for (const a of ['brig', 'sloop', 'xebec']) {
    const r = H.duel({ a, b: 'brig', seed: 3, maxT: 240, trace: 1, route: [{ kill: 'all', move: 'hug', ammo: 'grape' }] });
    assert.ok(closest(r.trace) < G.player.range('grape'), `${a} came no nearer than ${Math.round(closest(r.trace))} yds, grape reaches ${G.player.range('grape')}`);
  }
});

test('a duel plays the same on the same seed', () => {
  const cfg = { a: 'sloop', b: 'brig', seed: 11, maxT: 90, route: [{ kill: 'all', move: 'duel', ammo: 'round' }] };
  assert.deepEqual(H.duel(cfg), H.duel(cfg));
});
