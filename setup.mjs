// The window's own page: where it is, which way it looks, and how wide the view is.
//
// The first time, a photo supplies the location. The phone reads the photo itself and the photo never leaves it.
// The direction comes from tapping something straight ahead on a street map, since a phone's own idea of it can be
// a quarter turn off. The page fetches the map around the house from the US Geological Survey.

// Finds the camera's location in a JPEG or HEIC. Runs in the browser, and in the tests.
export function readPhoto(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf);
  let t = -1;                                      // where the "Exif" block's own numbering starts
  for (let i = 0; i < u.length - 14 && t < 0; i++) {
    if (u[i] !== 69 || u[i + 1] !== 120 || u[i + 2] !== 105 || u[i + 3] !== 102 || u[i + 4] || u[i + 5]) continue;
    const a = u[i + 6], b = u[i + 7];
    if ((a === 77 && b === 77 && u[i + 9] === 42) || (a === 73 && b === 73 && u[i + 8] === 42)) t = i + 6;
  }
  if (t < 0) return {};
  const little = u[t] === 73, u16 = o => v.getUint16(t + o, little), u32 = o => v.getUint32(t + o, little);
  const list = o => { const m = {}; for (let i = 0, n = u16(o); i < n; i++) { const e = o + 2 + i * 12; m[u16(e)] = e + 8; } return m; };
  const ratio = (at, i = 0) => { const o = u32(at) + i * 8; return u32(o) / u32(o + 4); };
  const letter = at => at && String.fromCharCode(u[t + at]);
  const degrees = at => ratio(at) + ratio(at, 1) / 60 + ratio(at, 2) / 3600;
  const top = list(u32(4)), out = {};
  if (!top[0x8825]) return out;
  const gps = list(u32(top[0x8825]));
  if (gps[2] && gps[4]) {
    const lat = degrees(gps[2]) * (letter(gps[1]) === 'S' ? -1 : 1), lon = degrees(gps[4]) * (letter(gps[3]) === 'W' ? -1 : 1);
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon)) Object.assign(out, { lat, lon });
  }
  return out;
}

// The whole world as a square, 0 to 1 each way, as web map tiles are laid out. Angles on it are true compass directions.
export const toWorld = (lat, lon) => { const s = Math.sin(lat * Math.PI / 180); return { x: (lon + 180) / 360, y: .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }; };
export const toPlace = p => ({ lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * p.y))) * 180 / Math.PI, lon: p.x * 360 - 180 });
export const headingTo = (from, to) => (Math.atan2(to.x - from.x, from.y - to.y) * 180 / Math.PI + 360) % 360;

export const SETUP_PAGE = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Your window – Plane window</title><style>
:root{--paper:#dfe2e0;--ink:#151918;--mid:#434b48}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--paper);color:var(--ink);font:400 18px/1.4 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
main{max-width:680px;margin:0 auto;padding:24px 20px 40px}
h1{font-size:32px;line-height:1.1;margin:0 0 12px;font-weight:600;letter-spacing:-.02em;text-wrap:balance}
p{margin:0 0 14px}.small{font-size:15px;color:var(--mid)}ol{padding-left:1.3em;margin:0 0 18px}li{margin:0 0 8px}
.go{display:block;width:100%;min-height:52px;padding:13px 16px;font:inherit;font-weight:600;text-align:center;border:1.5px solid var(--ink);border-radius:4px;background:var(--ink);color:var(--paper);cursor:pointer}
.go.quiet{background:none;color:var(--ink);font-weight:500}.go:disabled{opacity:.5}
#file{position:absolute;opacity:0;width:1px;height:1px}#file:focus-visible+label,button:focus-visible,input:focus-visible,#map:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
#say{font-weight:600}
#map{position:relative;height:52vh;min-height:300px;overflow:hidden;background:#c9cec9;border:1.5px solid var(--ink);border-radius:4px;touch-action:none;cursor:crosshair;user-select:none;-webkit-user-select:none}
#ground img{position:absolute;max-width:none;pointer-events:none}
#over{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.zoom{position:absolute;right:10px;top:10px;display:grid;gap:8px}
.zoom button,.turn button{width:48px;height:48px;font:inherit;font-size:24px;line-height:1;color:inherit;background:var(--paper);border:1.5px solid var(--ink);border-radius:4px;cursor:pointer;touch-action:manipulation}
.turn{display:flex;gap:10px;align-items:center;margin:12px 0}.turn output{flex:1;text-align:center;font-weight:600}
.wide{display:flex;gap:12px;align-items:center;min-height:44px;margin-bottom:12px}.wide input{flex:1;accent-color:var(--ink)}
.back{display:block;text-align:center;padding:12px;color:inherit}
</style></head><body><main>
<section id="start" hidden><h1>Where is your window?</h1>
<ol><li>Stand at the window and take a photo with the Camera app.</li><li>Come back here and pick it.</li></ol>
<p>The photo says where it was taken. Any photo you took there will do.</p></section>
<p id="say" role="status" hidden></p>
<section id="check" hidden><h1>What do you see straight ahead?</h1>
<p>Look out the window, then tap that spot on the map: a street corner, a park, a neighbor's house. Farther away works better. If the house marker is in the wrong place, drag it.</p>
<div id="map" tabindex="0" role="slider" aria-label="Direction the window looks. Arrow keys turn it." aria-valuemin="0" aria-valuemax="359"><div id="ground"></div><svg id="over" aria-hidden="true"></svg></div>
<div id="aimed"><div class="turn"><button id="left" aria-label="Turn left one degree">&#8630;</button><output id="way"></output><button id="right" aria-label="Turn right one degree">&#8631;</button></div>
<label class="wide">How wide <input id="width" type="range" min="30" max="180" step="5" value="120"></label>
<p id="ports"></p></div>
<button class="go" id="save">Use this view</button>
<p class="small" id="replaces" hidden style="margin-top:8px">This replaces the window you have now.</p>
<a class="back" id="back" href="/" hidden>Back without saving</a></section>
<div id="photo" hidden style="margin-top:14px"><input id="file" type="file" accept="image/*"><label class="go" id="pick" for="file">Pick your photo</label>
<p class="small" style="margin-top:12px">In the photo picker, tap Options and check that Location is on. The photo stays on this phone.</p></div>
<p class="small" id="credit" hidden>Map: US Geological Survey. It's fetched for your neighborhood, so that service can tell roughly where you are.</p>
</main><script>
const readPhoto=${readPhoto},toWorld=${toWorld},toPlace=${toPlace},headingTo=${headingTo};
const $=i=>document.getElementById(i),R=Math.PI/180,map=$('map');
// house, center, and spot are points on the world square. spot is what was tapped; facing stays null until there's a direction.
let house=null,center=null,spot=null,facing=null,zoom=16.5,near=[],had=false;
const NAMES=['north','northeast','east','southeast','south','southwest','west','northwest'];
const say=t=>{$('say').textContent=t||'';$('say').hidden=!t};
const post=(u,b)=>fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
const size=()=>256*2**zoom;
const onScreen=p=>({x:(p.x-center.x)*size()+map.clientWidth/2,y:(p.y-center.y)*size()+map.clientHeight/2});
const onMap=q=>({x:(q.x-map.clientWidth/2)/size()+center.x,y:(q.y-map.clientHeight/2)/size()+center.y});
const tiles=new Map();
function lay(){
 // The survey's map stops at 16. Past that, the same pictures are enlarged.
 const z=Math.min(16,Math.round(zoom)),n=2**z,px=size()/n,a=onMap({x:0,y:0}),b=onMap({x:map.clientWidth,y:map.clientHeight}),want=new Set();
 for(let y=Math.floor(a.y*n);y<=b.y*n;y++)for(let x=Math.floor(a.x*n);x<=b.x*n;x++){
  const k=z+'/'+y+'/'+x;want.add(k);let i=tiles.get(k);
  if(!i){i=new Image();i.alt='';i.draggable=false;tiles.set(k,i);
   i.onload=()=>{i.ok=true;if($('say').dataset.map){delete $('say').dataset.map;say('')}};
   i.onerror=()=>{i.remove();setTimeout(()=>tiles.delete(k),5000);if(![...tiles.values()].some(t=>t.ok)){say('The street map didn\u2019t load. Check the internet connection, then move the map to try again.');$('say').dataset.map=1}};
   i.src='https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/'+k;$('ground').append(i)}
  const s=onScreen({x:x/n,y:y/n});i.style.cssText='left:'+s.x+'px;top:'+s.y+'px;width:'+(px+.5)+'px;height:'+(px+.5)+'px'}
 for(const [k,i] of tiles)if(!want.has(k)){i.onerror=null;i.remove();tiles.delete(k)}}
const away=(h,d,r)=>({x:h.x+r*Math.sin(d*R),y:h.y-r*Math.cos(d*R)});
// Where the round handle sits: on the tapped spot, or a little way out when there isn't one.
const handle=()=>facing==null?null:spot?onScreen(spot):away(onScreen(house),facing,Math.min(map.clientWidth,map.clientHeight)*.32);
function draw(){
 if(!house)return;lay();
 const w=map.clientWidth,h=map.clientHeight,at=onScreen(house),wide=+$('width').value,t=handle();let g='';
 if(t){const far=4*(w+h)+Math.hypot(at.x-w/2,at.y-h/2),fan=[-.5,-.25,0,.25,.5].map(k=>{const p=away(at,facing+k*wide,far);return p.x+' '+p.y});
  g='<path fill-rule="evenodd" fill="#101413" fill-opacity=".42" d="M'+-9*far+' '+-9*far+'H'+9*far+'V'+9*far+'H'+-9*far+'ZM'+at.x+' '+at.y+'L'+fan.join('L')+'Z"/>'
   +'<path d="M'+at.x+' '+at.y+'L'+t.x+' '+t.y+'" stroke="#151918" stroke-width="2.5" stroke-dasharray="7 5"/>'
   +'<circle cx="'+t.x+'" cy="'+t.y+'" r="11" fill="#fff" fill-opacity=".6" stroke="#151918" stroke-width="3"/><circle cx="'+t.x+'" cy="'+t.y+'" r="2.5"/>'}
 g+='<path transform="translate('+at.x+' '+at.y+')" d="M0 -17L17 -2H12V14H-12V-2H-17Z" fill="#151918" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke"/>';
 $('over').innerHTML=g;
 $('aimed').hidden=$('save').hidden=facing==null;
 if(facing==null){map.setAttribute('aria-valuenow',0);map.setAttribute('aria-valuetext','No direction yet');return}
 const f=Math.round(facing)%360,words='Looking '+NAMES[Math.round(f/45)%8]+', '+f+'\u00b0';$('way').textContent=words;map.setAttribute('aria-valuenow',f);map.setAttribute('aria-valuetext',words);
 const seen=near.filter(a=>a.served&&Math.abs((a.az-facing+540)%360-180)<=wide/2).map(a=>a.label);
 $('ports').textContent=!seen.length?'No airline airport this way.':(seen.length>1?seen.slice(0,-1).join(', ')+' and '+seen.at(-1)+' are':seen[0]+' is')+' this way.'}
const aim=q=>{const p=onMap(q),h=onScreen(house);if(Math.hypot(q.x-h.x,q.y-h.y)<20)return;spot=p;facing=headingTo(house,p);draw()};
const turn=d=>{spot=null;facing=(Math.round(facing??0)+d+360)%360;draw()};
const zoomBy=d=>{zoom=Math.min(18,Math.max(12,zoom+d));draw()};
$('left').onclick=()=>turn(-1);$('right').onclick=()=>turn(1);$('width').oninput=draw;addEventListener('resize',draw);
map.onkeydown=e=>{if(e.target!==map)return;const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];if(d){e.preventDefault();turn(d)}};
map.addEventListener('wheel',e=>{e.preventDefault();zoomBy(-Math.sign(e.deltaY)*Math.min(.25,Math.abs(e.deltaY)/200))},{passive:false});
// A tap picks the direction. A drag moves the house, the handle, or the map, whichever is under the finger. Two fingers zoom.
const down=new Map();let hold=null;
const point=e=>{const b=map.getBoundingClientRect();return{x:e.clientX-b.left-map.clientLeft,y:e.clientY-b.top-map.clientTop}};
const gap=()=>{const [a,b]=[...down.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
map.onpointerdown=e=>{if(e.target.closest('button')||e.button)return;const q=point(e);down.set(e.pointerId,q);map.setPointerCapture(e.pointerId);
 if(down.size>1){hold={what:'zoom',gap:gap()};return}
 const h=onScreen(house),t=handle(),far=p=>p?Math.hypot(p.x-q.x,p.y-q.y):1e9;
 hold={what:Math.min(far(h),far(t))>26?'map':far(t)<far(h)?'handle':'house',from:q,last:q,moved:false}};
map.onpointermove=e=>{if(!down.has(e.pointerId)||!hold)return;const q=point(e);down.set(e.pointerId,q);
 if(hold.what==='zoom'){if(down.size>1){const g=gap();zoomBy(Math.log2(g/hold.gap));hold.gap=g}return}
 if(!hold.moved&&Math.hypot(q.x-hold.from.x,q.y-hold.from.y)<8)return;hold.moved=true;
 const dx=(q.x-hold.last.x)/size(),dy=(q.y-hold.last.y)/size();hold.last=q;
 if(hold.what==='handle')return aim(q);
 if(hold.what==='map')center={x:center.x-dx,y:center.y-dy};
 else{house={x:house.x+dx,y:house.y+dy};if(spot)facing=headingTo(house,spot)}
 draw()};
map.onpointerup=e=>{if(!down.delete(e.pointerId))return;if(hold&&hold.what!=='zoom'&&!hold.moved&&hold.what!=='house')aim(point(e));if(!down.size)hold=null};
map.onpointercancel=e=>{down.delete(e.pointerId);if(!down.size)hold=null};
for(const [t,l,d] of [['+','Zoom in',.5],['\u2212','Zoom out',-.5]]){const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-label',l);b.onclick=()=>zoomBy(d);let z=map.querySelector('.zoom');if(!z){z=document.createElement('div');z.className='zoom';map.append(z)}z.append(b)}
function show(place,view){
 house=center=toWorld(place.lat,place.lon);spot=null;facing=view?view.facing:null;if(view)$('width').value=view.width;
 $('start').hidden=true;$('check').hidden=$('credit').hidden=$('photo').hidden=false;$('back').hidden=!had;
 $('pick').textContent=had?'Use a photo from a different place':'Pick a different photo';$('pick').classList.add('quiet');draw()}
$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let p={};try{p=readPhoto(await f.arrayBuffer())}catch{}
 if(p.lat==null)return say('This photo doesn\u2019t say where it was taken. Pick it again with Location on, under Options. If you took it from this page, take it with the Camera app instead.');
 let a;try{const r=await post('/api/around',p);if(!r.ok)throw 0;a=await r.json()}catch{return say('Lost the connection to Plane window. Check that it\u2019s running, then pick the photo again.')}
 if(!a.covered)return say('That photo was taken outside the US. Plane window only knows US airports.');
 near=a.near;say('');$('replaces').hidden=!had;show(p);scrollTo(0,0)};
$('save').onclick=async()=>{$('save').disabled=true;
 try{const r=await post('/api/setup',{...toPlace(house),facing,width:+$('width').value});if(r.status===403){say('This is the demo, so the house can\u2019t move.');scrollTo(0,0)}else if(!r.ok)throw 0;else location.href='/'}
 catch{say('Couldn\u2019t save it. Try again.');scrollTo(0,0)}$('save').disabled=false};
(async()=>{let w;try{const r=await fetch('/api/window');if(!r.ok)throw 0;w=await r.json()}catch{return say('Lost the connection to Plane window. Check that it\u2019s running, then reload this page.')}
 if(w.home){had=true;near=w.near;show(w.home,w)}else $('start').hidden=$('photo').hidden=false})();
</script></body></html>`;
