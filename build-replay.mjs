#!/usr/bin/env node
// Turns a recording from record.mjs into a page that needs no server, in replay/.
//   node build-replay.mjs recordings/SLC-….jsonl [folder]
// If history.mjs has filled in the day before it, the count for the day starts from there.
// Tail numbers, small planes' call signs, and the feed's plane ids stay behind, since they lead to owners' names.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [file, out = path.join(HERE, 'replay')] = process.argv.slice(2);
if (!file) { console.error('Which recording? Try: node build-replay.mjs recordings/….jsonl'); process.exit(1); }
process.env.TZ = 'America/Denver';      // the day starts at midnight there
process.argv = [...process.argv.slice(0, 2), '--demo'];      // the demo's viewpoint, never your own
const { replay } = await import('./plane-window.mjs');
const read = f => fs.readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l));
const earlier = file.replace(/\.jsonl$/, '-before.jsonl'), rows = read(file), before = fs.existsSync(earlier) ? read(earlier) : [];
const { every, at: start } = rows[0];

const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;
const { frames: all, hills, page } = await replay([...before, ...rows], t => { clock = t; });
const frames = all.filter(f => f.now >= start);
Date.now = realNow;
if (!frames.length) { console.error('Nothing in that recording.'); process.exit(1); }

const ids = new Map();
const id = hex => ids.get(hex) ?? (ids.set(hex, 'p' + (ids.size + 1)), ids.get(hex));
const cities = r => r && { origin: { city: r.origin.city }, destination: { city: r.destination.city } };
const round = (n, d) => n == null ? n : Number(n.toFixed(d));
const plane = p => ({ hex: id(p.hex), name: p.name, type: p.type, kind: p.kind, light: p.light, phase: p.phase, at: p.at, around: p.around, etaMin: p.etaMin, overMin: p.overMin ?? undefined,
  route: cities(p.route) ?? undefined, agl: Math.round(p.agl), vr: p.vr, track: Math.round(p.track), off: round(p.off, 2), el: round(p.el, 2), miles: round(p.miles, 2), slant: round(p.slant, 2),
  length: p.length, across: round(p.across, 2), inWindow: p.inWindow, visible: p.visible, hill: p.hill, low: p.low, cloud: p.cloud, overhead: p.overhead });
const first = frames[0], last = frames.at(-1), zone = { timeZone: 'America/Denver' };
const time = t => new Date(t).toLocaleTimeString('en-US', { ...zone, hour: 'numeric', minute: '2-digit' });
const data = {
  length: last.now - first.now + every * 1000,
  every,
  hills,
  same: { settings: first.settings, airports: first.airports, version: 'replay', hasHills: !!hills, error: null },
  frames: frames.map(f => ({ now: f.now, updated: f.updated, night: f.night, tally: f.tally, weather: f.weather && { ceiling: f.weather.ceiling, lid: f.weather.lid }, planes: f.planes.map(plane),
    lastSeen: f.lastSeen && { ...f.lastSeen, route: cities(f.lastSeen.route) },
    flyover: f.flyover && { ...plane(f.flyover), at: f.flyover.at, over: f.flyover.over } })),
};

// Goes by the visitor's clock, so opening the page again finds the sky further along, as it would live.
const player = `// Plays a recording in place of the server. Made by build-replay.mjs.
const loaded=fetch('replay.json').then(r=>r.json());let was=0;
window.replay=async u=>{
 const d=await loaded;if(u==='/api/hills')return d.hills;
 document.documentElement.style.setProperty('--glide',d.every+'s');
 document.getElementById('fi').hidden=true;
 const at=Date.now()%d.length,t0=d.frames[0].now;let i=d.frames.findIndex(f=>f.now-t0>at);if(i<0)i=d.frames.length;i--;
 // Back at the start, or after a sleep, put the planes in place without gliding there.
 const jump=i<was||i>was+2;was=i;
 if(jump){document.body.classList.add('still');setTimeout(()=>document.body.classList.remove('still'),150)}
 const until=(i+1<d.frames.length?d.frames[i+1].now-t0:d.length)-at;
 return{...d.same,...d.frames[i],next:until+30}};
`;
// The page is laid out for a landscape screen, so it keeps that shape and is scaled to fit wherever it's shown.
const frame = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plane window, replaying a recording</title><style>
html,body{margin:0;height:100%;overflow:hidden;background:#dfe2e0}
iframe{position:absolute;left:50%;top:50%;width:1180px;height:820px;border:0;transform:translate(-50%,-50%) scale(var(--fit,1))}
</style></head><body><iframe title="Planes over Salt Lake City, replayed from a recording"></iframe>
<script>const fit=()=>document.body.style.setProperty('--fit',Math.min(innerWidth/1180,innerHeight/820));new ResizeObserver(fit).observe(document.documentElement);      // a frame can still be changing size as this loads
// The margins take the page's own color, which changes at night.
const f=document.querySelector('iframe'),match=()=>document.body.style.background=f.contentWindow.getComputedStyle(f.contentDocument.body).backgroundColor;
f.onload=()=>{new MutationObserver(match).observe(f.contentDocument.documentElement,{attributes:true,attributeFilter:['class']});match()};
f.src='page.html'</script></body></html>
`;
// Setup needs the server, so its link stays behind.
const still = page.replace(/<a [^>]*href="\/setup"[^>]*>[^<]*<\/a>/, '');
if (still === page || /(href|src|action)="\//.test(still)) { console.error('The page has changed: the setup link is missing, or something else in it needs the server.'); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), frame);
fs.writeFileSync(path.join(out, 'page.html'), still.replace('<script>', '<script src="replay.js"></script><script>'));
fs.writeFileSync(path.join(out, 'replay.js'), player);
fs.writeFileSync(path.join(out, 'replay.json'), JSON.stringify(data));
console.log(`${frames.length} frames, ${ids.size} planes, ${new Date(first.now).toLocaleDateString('en-US', { ...zone, month: 'long', day: 'numeric', year: 'numeric' })}, ${time(first.now)} to ${time(last.now)}\n${JSON.stringify(last.tally)}\n${out}`);
process.exit(0);
