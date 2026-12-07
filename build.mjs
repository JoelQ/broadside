import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { execSync } from 'child_process';
// `node build.mjs` makes the public game, dist/index.html. `node build.mjs --playtest` makes dist/playtest.html,
// the same game with the playtest tools (src/playtest.js); the public build leaves that code out entirely.
const playtest = process.argv.includes('--playtest');
// which code a build was made from, for the playtest recorder: the commit, + if there were changes on top, and when
const git = (c) => { try { return execSync(`git ${c}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const stamp = `${git('rev-parse --short HEAD') || 'unknown'}${git('status --porcelain -- src') ? '+' : ''} ${new Date().toISOString().slice(0, 16)}Z`;
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', write: false, target: 'es2020', legalComments: 'none', define: { __PLAYTEST__: String(playtest), __BUILD__: JSON.stringify(stamp) } });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
let html = readFileSync('src/index.template.html', 'utf8').replace('/*__BUNDLE__*/', () => js);
if (playtest) html = html.replace(/<title>([^<]*)<\/title>/, '<title>$1 (playtest)</title>');
const out = playtest ? 'dist/playtest.html' : 'dist/index.html';
mkdirSync('dist', { recursive: true });
writeFileSync(out, html);
console.log('built', out, (html.length / 1024).toFixed(0) + ' KB');
