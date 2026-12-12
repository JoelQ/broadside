import { HULLS, OFFICERS, GALLEY_KIT, HANDS } from './fleet.js';
import { KITS } from './data.js';
import { MISSIONS, ORDER, LEG_POOL } from './missions.js';
import { NAMES, SIDE_NAME } from './story.js';

// Playtest tools. Only in the playtest build (`npm run build:playtest` -> dist/playtest.html): the public
// build defines __PLAYTEST__ as false, so esbuild drops every call into this file and the file with them.
// Set up any campaign state (side, mission, leg, ships in harbour, officers, gold, shot) and go straight to
// port, the briefing, or the fight. In a fight the pause menu (P) can win, lose, take a prize, heal, or speed time.
let G, E, CAMP;
const OFF = ['pilot', 'carpenter', 'gunner', 'marines']; // in the order the campaign hands them out
const KIT = { ...KITS, galley: GALLEY_KIT };
const full = (hull) => Object.fromEntries(KIT[HULLS[hull].kit].items.map((it) => [it.id, 2]));
const cls = (h) => HULLS[h].cls;
const $ = (id) => document.getElementById(id);

// every leg you can jump to, for a side: [value, label]
function legChoices(side) {
  const out = [];
  ORDER.forEach((m, i) => {
    const M = MISSIONS[m];
    if (m === 'm2') for (const k of Object.keys(LEG_POOL)) out.push([`${m}:${k}`, `${i}. ${M.title} · ${LEG_POOL[k].title}`]);
    else {
      const legs = M.legs({ side: m === 'm0' ? null : side, rnd: Math.random });
      legs.forEach((l, j) => out.push([`${m}:${j}`, `${i}. ${M.title}${legs.length > 1 ? ` · ${j + 1} of ${legs.length}: ` : ' · '}${l.title}`]));
    }
  });
  return out;
}

const atFor = (stage) => { const m = ORDER[Math.min(stage, ORDER.length - 1)]; return m === 'm2' ? `m2:${Object.keys(LEG_POOL)[0]}` : `${m}:0`; };
// the form starts from the campaign in progress, if any, so you can add a ship without losing your place
function defaults() {
  const st = CAMP.st;
  if (st && G.mode === 'campaign') {
    const hulls = [...new Set(st.stable.map((s) => s.hull))], cur = CAMP.entry(G.ship || st.ship);
    return { side: st.side || 'venice', at: atFor(st.stage), hulls, sail: cur ? cur.hull : hulls[0], fit: false, officers: [...st.officers], gold: G.gold, stock: G.player ? { ...G.player.stock } : { ...st.stock } };
  }
  return { side: 'venice', at: 'm1:0', hulls: ['brig'], sail: 'brig', fit: false, officers: [], gold: 2000, stock: { chain: 8, grape: 8, fire: 5 } };
}
// the wind's strength for the fight, over whatever the leg sets (null: as the leg has it)
const WINDS = [[null, 'As the leg has it'], [0.5, 'Light airs (0.5)'], [1, 'Working breeze (1)'], [1.3, 'Fresh (1.3)'], [1.6, 'Hard blow (1.6)'], [2, 'Storm (2)']];
let form = null;

function render() {
  const f = form, legs = legChoices(f.side);
  if (!legs.some(([v]) => v === f.at)) f.at = legs[0][0];
  const stage = ORDER.indexOf(f.at.split(':')[0]);
  const hulls = Object.keys(HULLS).map((h) => `<label class="pt-chk"><input type="checkbox" data-pt="hull" value="${h}" ${f.hulls.includes(h) ? 'checked' : ''}> ${cls(h)}</label>`).join('');
  const sail = f.hulls.map((h) => `<option value="${h}" ${f.sail === h ? 'selected' : ''}>${cls(h)}</option>`).join('');
  const offs = OFF.map((o) => `<label class="pt-chk" title="${OFFICERS[o].does}"><input type="checkbox" data-pt="off" value="${o}" ${f.officers.includes(o) ? 'checked' : ''}> ${OFFICERS[o].name.replace(/^The /, '')}</label>`).join('');
  const num = (k, v) => `<input type="number" min="0" data-pt="${k}" value="${v}">`;
  E.showScreen(`<div class="story wide pt"><div class="eyebrow">Playtest</div><h2>Set the board</h2>
    <div class="pt-grid">
      <span>Side</span><div>${['venice', 'ottoman'].map((s) => `<label class="pt-chk"><input type="radio" name="ptside" data-pt="side" value="${s}" ${f.side === s ? 'checked' : ''}> ${SIDE_NAME[s]}</label>`).join('')}<small>The prologue is always sailed before you choose.</small></div>
      <span>Start at</span><div><select data-pt="at">${legs.map(([v, l]) => `<option value="${v}" ${v === f.at ? 'selected' : ''}>${l}</option>`).join('')}</select><small>${HANDS[Math.min(stage, HANDS.length - 1)]} hands at this stage. Jumping to a later fight of a cruise skips the earlier ones; in Independent command your pick comes first.</small></div>
      <span>In harbour</span><div>${hulls}</div>
      <span>Sail in</span><div><select data-pt="sail">${sail}</select> <label class="pt-chk"><input type="checkbox" data-pt="fit" ${f.fit ? 'checked' : ''}> every ship fully fitted</label></div>
      <span>Officers</span><div>${offs} <button class="btn sm" data-act="pt:offstage">As earned by then</button></div>
      <span>Gold</span><div>${num('gold', f.gold)}</div>
      <span>Wind</span><div><select data-pt="wind">${WINDS.map(([v, l]) => `<option value="${v}" ${v === (G.ptWind ?? null) ? 'selected' : ''}>${l}</option>`).join('')}</select><small>Stronger wind: more pressure on the rig at each sail setting, and harder gusts.</small></div>
      <span>Shot</span><div>chain ${num('chain', f.stock.chain)} grape ${num('grape', f.stock.grape)} heated ${num('fire', f.stock.fire)}</div>
    </div>
    <div class="rowc"><button class="btn big" data-act="pt:fight">Jump into the fight</button><button class="btn" data-act="pt:brief">To the briefing</button><button class="btn" data-act="pt:port">To port</button></div>
    <p class="note">Playtest progress saves apart from a real campaign. In a fight, pause (P) for win, lose, heal and time controls.</p>
    <div class="pt-grid"><span>Recording</span><div><button class="btn sm" data-act="pt:rec">${recOn() ? 'On: turn off' : 'Off: turn on'}</button><small>${recOn() ? 'Everything you do is logged against the clock on the REC chip at the top, and every campaign fight is recorded from the moment you engage.' : 'Nothing you play is recorded. Turn it on to log a session and record your campaign fights.'}</small></div>
      <span>Session</span><div>${sessionRow()}<small>The log of everything you do, with a marker (N) and a typed note for anything worth a second look. It stays in the browser until you start a new session.</small></div>
      <span>Key labels</span><div><button class="btn sm" data-act="pt:hints">Show them all again</button><small>The keys shown on the arcs, the sail and her marker go once you use each one. This brings them all back, as for a new player.</small></div>
      <span>Recorded fights</span><div>${recRows()}<small>The last few, newest first; the download holds them all. Copy one and hand it over: the balance tools can play it again exactly.</small></div></div>
    <div class="rowc" style="margin-top:0"><button class="btn sm" data-act="pt:close">Back</button></div></div>`, 'dim');
}

// read the form back whenever anything in it changes
function onChange(e) {
  const el = e.target, k = el.dataset && el.dataset.pt;
  if (!k || !form) return;
  if (k === 'side') form.side = el.value;
  else if (k === 'at') form.at = el.value;
  else if (k === 'sail') form.sail = el.value;
  else if (k === 'fit') form.fit = el.checked;
  else if (k === 'wind') G.ptWind = el.value === 'null' ? null : +el.value;
  else if (k === 'gold') form.gold = Math.max(0, +el.value || 0);
  else if (k === 'chain' || k === 'grape' || k === 'fire') form.stock[k] = Math.max(0, +el.value || 0);
  else if (k === 'hull') {
    form.hulls = el.checked ? [...new Set([...form.hulls, el.value])] : form.hulls.filter((h) => h !== el.value);
    if (!form.hulls.length) form.hulls = [el.value];
    if (!form.hulls.includes(form.sail)) form.sail = form.hulls.includes(el.value) ? el.value : form.hulls[0];
    if (el.checked) form.sail = el.value;
  } else if (k === 'off') form.officers = el.checked ? [...new Set([...form.officers, el.value])] : form.officers.filter((o) => o !== el.value);
  else return;
  if (k === 'side' || k === 'hull') render();
}

// build a campaign state from the form, and go
function start(to) {
  const f = form, [m, leg] = f.at.split(':'), stage = ORDER.indexOf(m), side = m === 'm0' ? null : f.side;
  const st = CAMP.fresh();
  st.side = side; st.stage = stage; st.gold = f.gold; st.officers = OFF.filter((o) => f.officers.includes(o)); st.stock = { ...f.stock };
  st.stable = f.hulls.map((hull, i) => ({ id: 's' + (i + 1), hull, name: (NAMES[side || 'venice'].lent[hull]) || (hull === 'brig' ? NAMES.home : cls(hull)), fit: {} }));
  st.nextId = st.stable.length + 1;
  st.ship = st.stable.find((s) => s.hull === f.sail).id;
  st.fit = f.fit ? Object.fromEntries(st.stable.map((s) => [s.id, full(s.hull)])) : {};
  CAMP.st = st; G.mode = 'campaign'; G.gold = st.gold; G.fit = st.fit; G.ship = st.ship; G.paused = false; G.stats.time = 0; G.ptSpeed = 1;
  form = null;
  CAMP.rebuild();
  G.player.stock = { ...st.stock };
  CAMP.man();
  if (to === 'port') return CAMP.port();
  E.enterHarbor(); E.snapCamera(); CAMP.save();
  if (to === 'brief') return CAMP.brief();
  CAMP.startMission();
  const run = CAMP.run;
  if (m === 'm2') { const pick = LEG_POOL[leg]; run.legs = [pick, ...run.legs.filter((l) => l !== pick)].slice(0, 3); run.i = 0; CAMP.startLeg(); }
  else if (+leg > 0) { run.i = +leg; CAMP.startLeg(); }
}

// ---------- the recorder: a session log, and every fight in it ----------
// Nothing is recorded until the player turns it on (playtest panel or pause menu; off by default, and the choice is
// kept). While it is on, a REC chip by the PLAYTEST badge shows the session's clock, and the session log takes down,
// against that clock: every screen and story line shown, every button pressed, every message, pauses, the state of
// the campaign as it moves, both sides' ships once a second of a fight, numbered markers (N, or the chip) and
// typed notes. Each fight is recorded too, from the moment you engage: the seed the rules run on, the state of every
// ship then, and then every frame's time step, your rudder, and every key you pressed (clicks on the HUD's buttons
// are recorded as their keys). tools/balance/replay-play.mjs plays a recording again with nothing drawn, exactly,
// so a fight a person played can be measured like the harness's own (fight story, dials, a different build).
// The session is kept in the browser (it survives a reload) until a new one is started; "Download session" saves
// it all as one file, which replay-play.mjs reads as it is. The clock on screen lines a video up with the log.
const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
const SKEY = 'broadside.session', WARN_AT = 3.5e6; // browsers keep about 5 million characters per site
let rec = null, windSet = null, S = null, dirty = false, savedAt = 0, savedLen = 0, warned = false;
let seen = { state: null, paused: false, screen: '', sec: -1, clock: '' };
const recOn = () => { try { return localStorage.getItem('broadside.record') === '1'; } catch { return false; } };
const now = () => (S ? Date.now() - S.t0 : 0);
const clock = (ms) => { const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, x = t % 60; return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
function ev(type, data) { if (!S || !recOn()) return; S.events.push(data === undefined ? [now(), type] : [now(), type, data]); dirty = true; }
// the session before this one stays in the browser as a backup, until the next new session
const PKEY = 'broadside.session.prev', STALE = 30 * 60 * 1000;
const lastAt = (x) => x.t0 + (x.events.length ? x.events[x.events.length - 1][0] : 0);
const stale = () => !S || Date.now() - lastAt(S) > STALE; // half an hour with nothing logged: a new sitting
function newSession() {
  if (S && S.events.length > 2) { save(true); try { localStorage.setItem(PKEY, localStorage.getItem(SKEY)); } catch { /* no room: the old one goes */ } }
  S = { v: 2, build: BUILD, started: new Date().toISOString(), t0: Date.now(), screen: [innerWidth, innerHeight], agent: navigator.userAgent,
    shipCols: ['who', 'x', 'z', 'heading', 'speed', 'hull', 'sails', 'crew', 'fire', 'sailLevel', 'ammo', 'out'], events: [], fights: [], markers: 0, notes: 0 };
  seen = { state: null, paused: false, screen: '', sec: -1, clock: '' }; warned = false;
  ev('session', { build: BUILD }); save(true);
}
function loadSession() { try { S = JSON.parse(localStorage.getItem(SKEY) || 'null'); } catch { S = null; } }
function save(force) {
  if (!S || (!force && (!dirty || Date.now() - savedAt < (inFight() ? 15000 : 5000)))) return; // a big log takes a few ms to keep: less often in a fight
  dirty = false; savedAt = Date.now();
  const txt = JSON.stringify(S); savedLen = txt.length;
  try { localStorage.setItem(SKEY, txt); } catch { savedLen = -txt.length; }
  if (!warned && (savedLen < 0 || savedLen > WARN_AT)) { warned = true; E.toast(savedLen < 0 ? 'The browser is out of room for the session log: download it now (playtest panel), then start a new one' : 'The session log is getting big: download it soon (playtest panel)', 'bad', 6000); }
}
function setRecOn(on) {
  if (!on && rec) recEnd('stopped'); // turning it off mid-fight keeps the fight so far, marked as stopped
  try { localStorage.setItem('broadside.record', on ? '1' : '0'); } catch { /* no storage: it stays off */ }
  if (on && stale()) newSession(); // a new sitting starts a new session, at 0:00:00
  else if (S) { S.events.push([now(), on ? 'recording on' : 'recording off']); save(true); }
}
const SKIP = new Set(['spec', 'model', 'group', 'figs', 'arcs', 'pip', 'target', 'bat', 'main', 'cal', 'sides', 'isPlayer', 'name']);
const flat = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v === null || ['number', 'boolean', 'string'].includes(typeof v) || (Array.isArray(v) && v.every((x) => typeof x === 'number'))));
function shipState(s) {
  const o = { id: s.id || null, cls: s.spec.cls, seedSign: s.spec.seedSign ?? null };
  for (const [k, v] of Object.entries(s)) {
    if (SKIP.has(k) || typeof v === 'function') continue;
    if (v === null || ['number', 'boolean', 'string'].includes(typeof v)) o[k] = v;
    else if (v && typeof v.x === 'number' && typeof v.z === 'number') o[k] = { x: v.x, y: v.y, z: v.z };
    else if (k === 'ai' || k === 'input' || k === 'reload' || k === 'reloadMax' || k === 'stock') o[k] = flat(v);
  }
  o.target = s.target ? G.ships.indexOf(s.target) : -1;
  return o;
}
const r2 = (x) => Math.round(x * 100) / 100;
const shipRow = (s) => [s.isPlayer ? 'you' : s.id || s.spec.cls, Math.round(s.pos.x), Math.round(s.pos.z), r2(s.heading), r2(s.speed), r2(s.hull / s.hullMax), r2(s.sails / s.sailsMax), Math.round(s.crew), r2(s.fire || 0), s.sailLevel ?? null, s.ammo || null, s.out || (s.struck ? 'struck' : s.sinking > 0 ? 'sinking' : null)];
// where the campaign stands, for the log
function where() {
  const st = CAMP.st, run = CAMP.run, leg = run && run.legs && run.legs[run.i];
  return { state: G.state, mode: G.mode, side: st ? st.side : null, stage: st ? st.stage : null, mission: run ? run.key : null, leg: leg ? leg.title : null, ship: G.ship || null, gold: G.gold ?? null };
}
function recStart() {
  rec = null;
  if (!recOn() || G.mode !== 'campaign' || !CAMP.run) return;
  if (!S) newSession();
  const st = CAMP.st, run = CAMP.run, legDef = run.legs[run.i], pool = Object.keys(LEG_POOL).find((k) => LEG_POOL[k] === legDef);
  const seed = (Math.random() * 2 ** 31) >>> 0;
  G.seedRng(seed); // from here on the rules' dice come from this seed (the waves' clock starts again too)
  const entry = CAMP.entry(G.ship);
  rec = {
    v: 1, build: BUILD, when: new Date().toISOString(), at: now(), seed, side: st.side, mission: run.key, leg: pool || run.i, title: legDef.title,
    hull: entry ? entry.hull : null, fit: (G.fit && G.fit[G.ship]) || {}, officers: [...st.officers], carry: JSON.parse(JSON.stringify(run.carry || {})),
    start: { ships: G.ships.map(shipState), wind: flat(E.world.wind), g: { battleT: G.battleT, boardCd: G.boardCd, aiGrapple: G.aiGrapple, volley: G.volley } },
    dt: [], turn: [], keys: [], checks: [], tampered: false,
  };
  ev('fight', { n: S.fights.length + 1, title: rec.title, hull: rec.hull, seed, ships: G.ships.map((s) => (s.isPlayer ? 'you' : s.id || s.spec.cls)) });
}
function recEnd(outcome) {
  if (!rec) return;
  const p = G.player;
  Object.assign(rec, { outcome, frames: rec.dt.length, t: Math.round(G.battleT), hullLeft: +(p.hull / p.hullMax).toFixed(3), crew: Math.round(p.crew) });
  if (S) { S.fights.push(rec); ev('fight end', { n: S.fights.length, title: rec.title, outcome, t: rec.t, hull: rec.hullLeft, crew: rec.crew, tampered: rec.tampered }); save(true); }
  rec = null;
}
const fights = () => (S ? S.fights : []);
function copyRecording(i) {
  const r = i === 'now' ? rec : fights()[+i];
  if (!r) return E.toast('No fight recorded yet', 'bad', 1500);
  navigator.clipboard.writeText(JSON.stringify(r)).then(() => E.toast(`Copied: ${r.title}, ${r.frames ?? r.dt.length} frames`, 'good', 2000), () => E.toast('The browser would not copy', 'bad', 2000));
}
function download(X = S) {
  if (!X) return E.toast('Nothing recorded yet', 'bad', 1500);
  if (X === S) save(true);
  const d = new Date(X.started), pad = (x) => String(x).padStart(2, '0');
  const name = `broadside-session-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const txt = JSON.stringify(X === S ? { ...S, savedAt: new Date().toISOString(), length: clock(now()), inProgress: rec || undefined } : X);
  if (DL) return DL.save({ filename: name, data: txt }).then(() => { ev('downloaded'); E.toast(`Saved ${name}`, 'good', 2500); }, () => E.toast('Not saved: try again, or use Copy session', 'bad', 3000)); // shown as a claude.ai artifact: the viewer saves it
  const blob = new Blob([txt], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  ev('downloaded'); E.toast(`Saved ${name}`, 'good', 2500);
}
// where downloads are refused (the page framed in another site's viewer), the whole session can go to the clipboard
function copySession() {
  if (!S) return E.toast('Nothing recorded yet', 'bad', 1500);
  save(true);
  const txt = JSON.stringify({ ...S, savedAt: new Date().toISOString(), length: clock(now()), inProgress: rec || undefined });
  navigator.clipboard.writeText(txt).then(() => { ev('copied'); E.toast(`Copied the session (${kb(txt.length)}): paste it into a file`, 'good', 3000); }, () => E.toast('The browser would not copy', 'bad', 2000));
}
let DL = null; // the artifact viewer's file saver, where the page is shown as a claude.ai artifact
const framed = (() => { try { return window.top !== window; } catch { return true; } })();
// a marker: a numbered flag on the log, flashed on screen so it shows in a video too
function marker() {
  if (!recOn() || !S) return;
  const n = ++S.markers, w = where();
  ev('marker', { n, ...w, battleT: inFight() ? Math.round(G.battleT * 10) / 10 : null });
  save(true);
  const m = $('ptMark'); m.textContent = `⚑ Marker ${n} · ${clock(now())}`; m.classList.remove('on'); void m.offsetWidth; m.classList.add('on');
  E.sfx && E.sfx.ui && E.sfx.ui();
}
// a note: typed into a box over whatever is on screen (a fight is paused first)
function openNote() {
  if (!recOn() || !S) return E.toast('Turn recording on first', 'bad', 1500);
  if (inFight() && !G.paused) E.act('resume'); // pauses
  const box = $('ptNote'); box.classList.add('on');
  box.querySelector('small').textContent = `${clock(now())} · ${where().leg || where().state}`;
  const ta = box.querySelector('textarea'); ta.value = ''; setTimeout(() => ta.focus(), 0);
}
function closeNote(keep) {
  const box = $('ptNote'), text = box.querySelector('textarea').value.trim();
  box.classList.remove('on');
  if (keep && text) {
    const p = G.player, n = ++S.notes;
    ev('note', { n, text, ...where(), battleT: inFight() ? Math.round(G.battleT * 10) / 10 : null, hull: inFight() && p ? r2(p.hull / p.hullMax) : null });
    save(true); E.toast(`Note ${n} saved`, 'good', 1500);
  }
}
const kb = (n) => (n < 0 ? 'more than the browser could keep' : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
function sessionRow() {
  if (!S) return '<small>No session yet: turning recording on starts one.</small>';
  return `<div>Session started ${new Date(S.started).toLocaleString()}, ${clock(now())} so far: ${S.fights.length} fights, ${S.markers} markers, ${S.notes} notes, ${S.events.length} log entries (${kb(savedLen)} in the browser)</div>
    <div class="rowc" style="justify-content:flex-start;margin-top:6px"><button class="btn sm" data-act="pt:download">Download session</button><button class="btn sm" data-act="pt:copysession">Copy session</button><button class="btn sm" data-act="pt:note">Write a note</button><button class="btn sm" data-act="pt:newsession">Start a new session</button>${prev() ? '<button class="btn sm" data-act="pt:downloadprev">Download the session before</button>' : ''}</div>
    ${framed && !DL ? '<small>This page is shown inside another page, which may block downloads and forget the log on a reload: use Copy session, or open the playtest file in its own browser tab.</small>' : ''}`;
}
const prev = () => { try { return JSON.parse(localStorage.getItem(PKEY) || 'null'); } catch { return null; } };
const recRows = () => fights().map((r, i) => [r, i]).reverse().slice(0, 8).map(([r, i]) => `<div>${i + 1}. ${r.title} · ${r.hull} · ${r.outcome} at ${r.t}s${r.tampered ? ' (playtest controls used)' : ''} <button class="btn sm" data-act="pt:copy:${i}">Copy</button></div>`).join('') || '<small>None yet.</small>';
// the session log's hooks in the view: what is shown, said and pressed
function screenShown(el) {
  if (!S || !recOn() || G.paused || el.classList.contains('hidden') || el.querySelector('.pt')) return;
  const text = (el.innerText || '').replace(/\s+\n/g, '\n').replace(/\n{2,}/g, '\n').trim().slice(0, 800);
  if (!text || text === seen.screen) return;
  seen.screen = text; ev('screen', text);
}
function logTick() {
  if (!S || !recOn()) return;
  if (G.state !== seen.state) { seen.state = G.state; seen.screen = ''; ev('state', where()); }
  if (!!G.paused !== seen.paused) { seen.paused = !!G.paused; ev(G.paused ? 'pause' : 'resume'); }
  if (inFight() && !G.paused && G.ships) {
    const sec = Math.floor(G.battleT);
    if (sec !== seen.sec) { seen.sec = sec; const w = E.world.wind; ev('ships', { bt: sec, wind: [r2(w.dir), r2(w.str ?? 1)], ships: G.ships.map(shipRow) }); }
  } else seen.sec = -1;
  const c = clock(now());
  if (c !== seen.clock) { seen.clock = c; $('ptRec').lastChild.textContent = `REC ${c}`; }
  save();
}

const inFight = () => G.state === 'battle' || G.state === 'boarding';
function heal() { const p = G.player; p.hull = p.hullMax; p.sails = p.sailsMax; p.crew = p.crewMax; p.fire = 0; p.stamina = 1; for (const k of ['chain', 'grape', 'fire']) p.stock[k] = Math.max(p.stock[k], 8); }
function resumeThen(fn) { G.paused = false; E.hideScreen(); fn(); }

export const PT = {
  install(g, e, camp) {
    G = g; E = e; CAMP = camp;
    G.ptSpeed = 1; G.ptGod = false;
    document.addEventListener('change', onChange);
    // typing a number into the form must not steer the ship or pause the game
    window.addEventListener('keydown', (ev) => {
      if (ev.target && /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName)) {
        if (ev.target.closest('#ptNote') && ev.key === 'Escape') closeNote(false);
        else if (ev.target.closest('#ptNote') && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) closeNote(true);
        return ev.stopImmediatePropagation();
      }
      // N drops a marker: it never reaches the game
      if (ev.key.toLowerCase() === 'n' && !ev.repeat && !ev.ctrlKey && !ev.metaKey && !ev.altKey && recOn()) { ev.stopImmediatePropagation(); ev.preventDefault(); marker(); }
    }, true);
    loadSession();
    try { if (window.claude && window.claude.use) window.claude.use('downloads').then((d) => { DL = d; }, () => {}); } catch { /* not in a viewer */ }
    if (recOn()) { if (stale()) newSession(); else ev('page loaded'); } // a reload carries on the same session, and its clock
    const st = document.createElement('style');
    st.textContent = `.pt-grid{display:grid;grid-template-columns:110px 1fr;gap:10px 14px;align-items:start;font-size:15px;margin:6px 0 14px}
      .pt-grid>span{color:var(--brass);padding-top:3px} .pt-grid small{display:block;opacity:.7;font-size:12.5px;margin-top:3px}
      .pt-chk{display:inline-block;margin:0 14px 4px 0;white-space:nowrap;cursor:pointer} .pt select,.pt input[type=number]{font:15px var(--body);background:rgba(9,18,30,.85);color:var(--cream);border:1px solid var(--line);border-radius:4px;padding:3px 6px}
      .pt input[type=number]{width:70px;margin-right:10px} .pt select{max-width:100%}
      #ptChips{position:fixed;left:12px;bottom:12px;z-index:50;display:flex;flex-direction:column;gap:5px;align-items:flex-start;pointer-events:none}
      #ptBadge,#ptRec{font:12px var(--body);letter-spacing:1px;padding:3px 8px;border-radius:4px;border:0;pointer-events:auto}
      #ptBadge{background:rgba(184,55,43,.85);color:#fff;cursor:pointer}
      #ptRec{display:none;align-items:center;gap:6px;background:rgba(9,18,30,.85);color:#fff;box-shadow:inset 0 0 0 1.5px #e24032;font-weight:bold;cursor:default}
      #ptRec.on{display:inline-flex} #ptRec b{font-variant-numeric:tabular-nums}
      .ptTool{display:none;font:12px var(--body);padding:3px 8px;border-radius:4px;border:0;background:rgba(9,18,30,.85);color:#fff;cursor:pointer;pointer-events:auto}
      .ptTool.on{display:inline-block} body:has(#screen:not(.hidden) .pt) .ptTool{display:none}
      #ptMark{position:fixed;left:50%;top:34%;transform:translateX(-50%);z-index:60;padding:8px 18px;border-radius:6px;background:rgba(184,55,43,.92);color:#fff;font:bold 20px var(--body);letter-spacing:1px;pointer-events:none;opacity:0}
      #ptMark.on{animation:ptmark 2.2s ease-out}
      @keyframes ptmark{0%,70%{opacity:1}100%{opacity:0}}
      #ptNote{position:fixed;inset:0;z-index:70;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
      #ptNote.on{display:flex} #ptNote>div{background:rgba(9,18,30,.96);border:1px solid var(--line);border-radius:8px;padding:14px;width:min(520px,92vw);color:var(--cream);font:15px var(--body)}
      #ptNote textarea{width:100%;height:120px;margin:8px 0;font:15px var(--body);background:rgba(0,0,0,.35);color:var(--cream);border:1px solid var(--line);border-radius:4px;padding:6px;box-sizing:border-box}
      #ptNote small{opacity:.7} #ptRec i{width:8px;height:8px;border-radius:50%;background:#e24032;animation:ptrec 1.2s ease-in-out infinite}
      @keyframes ptrec{50%{opacity:.25}}
      @media (max-width:700px){.pt-grid{grid-template-columns:1fr}}
      @media (max-height:520px),(max-width:700px){#ptChips{bottom:auto;top:100px;left:100px}} /* phones: clear of the rudder, under the chart */`;
    document.head.appendChild(st);
    // a badge in the corner so no one mistakes this build for the real one; in port it opens the panel
    const b = document.createElement('button');
    b.id = 'ptBadge'; b.dataset.act = 'pt:badge'; b.textContent = 'PLAYTEST'; b.title = 'Playtest panel (from the title, port or a story page; in a fight, pause with P)';
    // and beside it, a REC chip whenever the fight recorder is taking down your play
    const r = document.createElement('span');
    r.id = 'ptRec'; r.innerHTML = '<i></i><b>REC</b>'; r.title = 'Recording: the session clock. Download the session from the playtest panel';
    const box = document.createElement('div');
    const mk = document.createElement('button'), nt = document.createElement('button');
    mk.className = nt.className = 'ptTool'; mk.id = 'ptMk'; nt.id = 'ptNt';
    mk.dataset.act = 'pt:marker'; mk.textContent = '⚑ N'; mk.title = 'Drop a numbered marker on the log (key N)';
    nt.dataset.act = 'pt:note'; nt.textContent = '✎ Note'; nt.title = 'Type a note into the log (pauses a fight)';
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:5px'; row.append(r, mk, nt);
    box.id = 'ptChips'; box.append(b, row);
    const flash = document.createElement('div'); flash.id = 'ptMark';
    const note = document.createElement('div'); note.id = 'ptNote';
    note.innerHTML = '<div><b>Note</b> <small></small><textarea placeholder="What happened, what you expected, what you would change"></textarea><div class="rowc" style="justify-content:flex-end"><button class="btn sm" data-act="pt:notecancel">Cancel (Esc)</button><button class="btn sm" data-act="pt:notesave">Save (Ctrl+Enter)</button></div></div>';
    document.body.append(box, flash, note);
    // the log follows what the screen shows: every page and story line
    let pend = 0;
    new MutationObserver(() => { if (!pend) pend = setTimeout(() => { pend = 0; screenShown($('screen')); }, 250); }).observe($('screen'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    window.PT = PT;
  },
  titleButton: () => '<button class="btn" data-act="pt:open">Playtest</button>',
  pauseRow() {
    const sp = G.ptSpeed || 1;
    return `<div class="eyebrow" style="margin-top:14px">Playtest</div><div class="rowc" style="margin-top:4px;flex-wrap:wrap">
      <button class="btn sm" data-act="pt:win">Win this fight</button><button class="btn sm" data-act="pt:lose">Lose this fight</button>
      <button class="btn sm" data-act="pt:take" ${G.enemy && !G.enemy.out && !G.enemy.spec.fixed ? '' : 'disabled'}>Take ${G.enemy ? G.enemy.name : 'target'} as a prize</button>
      <button class="btn sm" data-act="pt:heal">Repair, man and re-arm</button><button class="btn sm" data-act="pt:god">Unsinkable: ${G.ptGod ? 'on' : 'off'}</button>
      <button class="btn sm" data-act="pt:speed">Time ×${sp} → ×${sp >= 8 ? 1 : sp * 2}</button><button class="btn sm" data-act="pt:open">Playtest panel</button><button class="btn sm" data-act="pt:rec">${recOn() ? 'Stop recording (keeps the log)' : 'Start recording'}</button>${recOn() ? '<button class="btn sm" data-act="pt:note">Write a note</button><button class="btn sm" data-act="pt:download">Download session</button>' : ''}<button class="btn sm" data-act="pt:copy:now" ${rec ? '' : 'disabled'}>Copy this fight so far</button></div>`;
  },
  // recorder hooks, called by the game: when a fight begins and ends, every frame's time step, every key
  battleStart: () => recStart(),
  current: () => rec, // the fight being recorded, if any (tests read it)
  battleEnd: (o) => recEnd(o),
  frame(dt) {
    dt = Math.round(dt * 10000) / 10000; // recorded steps are tenths of a millisecond, so a replay steps exactly the same
    if (rec && (G.state === 'battle' || G.state === 'boarding')) {
      const k = E.keys, turn = (k.a || k.arrowleft ? 1 : 0) - (k.d || k.arrowright ? 1 : 0), T = rec.turn, last = T[T.length - 1];
      rec.dt.push(Math.round(dt * 10000));
      if (last && last[0] === turn) last[1]++; else T.push([turn, 1]);
      if (rec.dt.length % 60 === 1) { const p = G.player; rec.checks.push([rec.dt.length - 1, Math.round(p.pos.x * 100), Math.round(p.pos.z * 100), Math.round(p.hull * 100)]); }
    }
    return dt;
  },
  saw(text) { if (!/^(Note \d+ saved|Saved broadside-session)/.test(text)) ev('msg', text); }, // every message shown (toasts, and lines said in a fight)
  acted(a) { if (!/^(camp:dlg:|pt:(marker|note|notesave|notecancel)$)/.test(a)) ev('act', a); }, // every button pressed
  input(k) { if (rec && !G.paused && (G.state === 'battle' || G.state === 'boarding')) rec.keys.push([rec.dt.length, k]); },
  // called every frame by the game loop
  tick() {
    if (G.ptWind != null && G.sc && G.sc !== windSet) { windSet = G.sc; E.world.setWind(undefined, G.ptWind, true); }
    const on = recOn();
    if (on !== seen.on) { seen.on = on; for (const id of ['ptRec', 'ptMk', 'ptNt']) $(id).classList.toggle('on', on); }
    logTick();
    if (G.ptGod && G.player && inFight()) { const p = G.player; p.hull = Math.max(p.hull, p.hullMax * 0.5); p.sails = Math.max(p.sails, p.sailsMax * 0.5); p.crew = Math.max(p.crew, p.crewMax * 0.5); p.sinking = 0; }
  },
  act(a) {
    if (a === 'open' || (a === 'badge' && (G.state === 'title' || G.state === 'port' || G.state === 'story'))) { G.paused = false; form = form || defaults(); return render(); }
    if (a === 'badge') return;
    if (a === 'close') { form = null; if (G.state === 'port') return E.hideScreen(); return E.showTitle(); }
    if (a === 'offstage') { form.officers = OFF.slice(0, Math.max(0, ORDER.indexOf(form.at.split(':')[0]))); return render(); }
    if (a === 'fight' || a === 'brief' || a === 'port') return start(a);
    if (a === 'speed') { G.ptSpeed = (G.ptSpeed || 1) >= 8 ? 1 : (G.ptSpeed || 1) * 2; return E.act('resume'); }
    if (a === 'god') { G.ptGod = !G.ptGod; if (rec) rec.tampered = true; return E.act('resume'); }
    if (a === 'heal') { if (rec) rec.tampered = true; return resumeThen(heal); }
    if (a === 'rec') {
      const on = !recOn(); setRecOn(on);
      if (form) return render(); // from the panel: show it again with the new setting
      E.toast(on ? (inFight() ? 'Recording: the log from now, the fight from the next one' : 'Recording') : 'Recording stopped: the log and this fight so far are kept. Download them from the playtest panel', on ? 'good' : 'bad', 2200);
      return E.act('resume');
    }
    if (a === 'hints') { G.view.forgetHints(); E.toast('Key labels back', 'good', 1600); return; }
    if (a.startsWith('copy:')) return copyRecording(a.slice(5));
    if (a === 'marker') return marker();
    if (a === 'note') return openNote();
    if (a === 'notesave' || a === 'notecancel') return closeNote(a === 'notesave');
    if (a === 'download') return download();
    if (a === 'copysession') return copySession();
    if (a === 'downloadprev') return download(prev());
    if (a === 'newsession') { newSession(); E.toast('New session: the clock starts at 0:00:00 (the last one is kept, to download from the panel)', 'good', 3500); return form ? render() : undefined; }
    if (!inFight()) return;
    if (rec) rec.tampered = true;
    if (a === 'win') resumeThen(() => { if (G.state === 'boarding') E.cutGrapples(); E.endBattle('won'); });
    else if (a === 'lose') resumeThen(() => { if (G.state === 'boarding') E.cutGrapples(); E.endBattle('failed'); });
    else if (a === 'take') resumeThen(() => { const t = G.enemy; if (G.state === 'boarding') E.cutGrapples(); if (t && !t.out) E.shipOut(t, 'captured'); });
  },
};
