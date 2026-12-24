// The setup page: pick a photo of the view, check the wedge against the ground, save.
//
// The phone reads the photo itself and the photo never leaves it. The page sends this server a location
// and a direction, and fetches the aerial pictures around the house from the US Geological Survey.

// Finds the camera's location and direction in a JPEG or HEIC. Runs in the browser, and in the tests.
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
  if (gps[17] && Number.isFinite(ratio(gps[17]))) Object.assign(out, { facing: ratio(gps[17]) % 360, magnetic: letter(gps[16]) === 'M' });
  return out;
}

export const SETUP_PAGE = String.raw`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Set up Plane window</title><style>
:root{--paper:#dfe2e0;--ink:#151918;--mid:#434b48}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--paper);color:var(--ink);font:400 18px/1.4 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif}
main{max-width:560px;margin:0 auto;padding:24px 20px 40px}
h1{font-size:32px;line-height:1.1;margin:0 0 12px;font-weight:600;letter-spacing:-.02em;text-wrap:balance}
p{margin:0 0 14px}.small{font-size:15px;color:var(--mid)}ol{padding-left:1.3em;margin:0 0 18px}li{margin:0 0 8px}
.go{display:block;width:100%;min-height:52px;padding:13px 16px;font:inherit;font-weight:600;text-align:center;border:1.5px solid var(--ink);border-radius:4px;background:var(--ink);color:var(--paper);cursor:pointer}
.go.quiet{background:none;color:var(--ink);font-weight:500}.go:disabled{opacity:.5}
#file{position:absolute;opacity:0;width:1px;height:1px}#file:focus-visible+label,button:focus-visible,input:focus-visible,#map:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
#say{font-weight:600}
#shot{display:block;width:100%;height:26vh;min-height:150px;object-fit:cover;border-bottom:3px solid var(--ink)}
#map{position:relative;height:300px;overflow:hidden;background:#9aa39f;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
#ground{position:absolute;left:50%;top:80%;width:0;height:0}#ground img{position:absolute;width:257px;height:257px;max-width:none;pointer-events:none}
#shade{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.turn{display:flex;gap:10px;align-items:center;margin:12px 0}.turn button{flex:none;width:52px;min-height:48px;font:inherit;font-size:24px;line-height:1;color:inherit;background:none;border:1.5px solid var(--ink);border-radius:4px;cursor:pointer}
.turn output{flex:1;text-align:center;font-weight:600}
.wide{display:flex;gap:12px;align-items:center;min-height:44px;margin-bottom:12px}.wide input{flex:1;accent-color:var(--ink)}
.go+.go{margin-top:10px}
</style></head><body><main>
<section id="start"><h1>Show it your view</h1>
<ol><li>Stand at the window and point your phone at the middle of the view.</li><li>Take a photo with the Camera app.</li><li>Come back here and pick it.</li></ol>
</section>
<p id="say" role="status" hidden></p>
<section id="check" hidden><h1>Is this your view?</h1>
<p>The clear part of the map should cover what you see in the photo. If it doesn't, drag the map to turn it.</p>
<img id="shot" alt="Your photo of the view">
<div id="map" tabindex="0" role="slider" aria-label="Direction the window looks" aria-valuemin="0" aria-valuemax="359"><div id="ground"></div><svg id="shade" aria-hidden="true"></svg></div>
<div class="turn"><button id="left" aria-label="Turn left">&#8630;</button><output id="way"></output><button id="right" aria-label="Turn right">&#8631;</button></div>
<label class="wide">How wide <input id="width" type="range" min="30" max="180" step="5" value="120"></label>
<p id="ports"></p>
<button class="go" id="save">Use this view</button>
<p class="small" id="replaces" hidden style="margin-top:8px">This replaces the window you have now.</p></section>
<div style="margin-top:14px"><input id="file" type="file" accept="image/*"><label class="go" id="pick" for="file">Pick your photo</label></div>
<p class="small" style="margin-top:12px">In the photo picker, tap Options and check that Location is on. The photo stays on this phone.</p>
<p class="small" id="credit" hidden>Aerial pictures: US Geological Survey. They're fetched for your neighborhood, so that service can tell roughly where you are.</p>
</main><script>
const readPhoto=${readPhoto};
const $=i=>document.getElementById(i),R=Math.PI/180,Z=16,SCALE=1.5;let place=null,facing=0,near=[];
const NAMES=['north','northeast','east','southeast','south','southwest','west','northwest'];
const say=t=>{$('say').textContent=t||'';$('say').hidden=!t};
const post=(u,b)=>fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
function lay(){
 // Pictures of the ground, with the house at the middle.
 const n=256*2**Z,s=Math.sin(place.lat*R),x=(place.lon+180)/360*n,y=(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n,m=$('map');
 const reach=Math.hypot(m.clientWidth/2,m.clientHeight*.8)/SCALE,g=$('ground');g.textContent='';
 for(let ty=Math.floor((y-reach)/256);ty<=(y+reach)/256;ty++)for(let tx=Math.floor((x-reach)/256);tx<=(x+reach)/256;tx++){
  const i=new Image();i.alt='';i.onerror=()=>i.remove();i.style.left=tx*256-x+'px';i.style.top=ty*256-y+'px';
  i.src='https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/'+Z+'/'+ty+'/'+tx;g.append(i)}}
function draw(){
 const m=$('map'),w=m.clientWidth,h=m.clientHeight,cx=w/2,cy=h*.8,half=$('width').value/2*R,far=w+h,f=(Math.round(facing)%360+360)%360;
 // The way you look is up, as on the finished page.
 $('ground').style.transform='scale('+SCALE+') rotate('+-facing+'deg)';
 const l=[cx-far*Math.sin(half),cy-far*Math.cos(half)],r=[cx+far*Math.sin(half),l[1]];
 $('shade').innerHTML='<path fill-rule="evenodd" fill="#101413" fill-opacity=".62" d="M'+-far+' '+-far+'H'+2*far+'V'+2*far+'H'+-far+'ZM'+cx+' '+cy+'L'+l+'L'+l[0]+' '+-far+'L'+r[0]+' '+-far+'L'+r+'Z"/><circle cx="'+cx+'" cy="'+cy+'" r="6" fill="#fff" stroke="#151918" stroke-width="2"/>';
 const words='Looking '+NAMES[Math.round(f/45)%8]+', '+f+'\u00b0';$('way').textContent=words;m.setAttribute('aria-valuenow',f);m.setAttribute('aria-valuetext',words);
 const seen=near.filter(a=>a.served&&Math.abs((a.az-facing+540)%360-180)<=$('width').value/2).map(a=>a.label);
 $('ports').textContent=!seen.length?'No airline airport this way.':(seen.length>1?seen.slice(0,-1).join(', ')+' and '+seen.at(-1)+' are':seen[0]+' is')+' this way.'}
const turn=d=>{facing=(facing+d+360)%360;draw()};
$('left').onclick=()=>turn(-5);$('right').onclick=()=>turn(5);$('width').oninput=draw;addEventListener('resize',()=>{if(place){lay();draw()}});
$('map').onkeydown=e=>{const d={ArrowLeft:-5,ArrowDown:-5,ArrowRight:5,ArrowUp:5}[e.key];if(d){e.preventDefault();turn(d)}};
// Dragging turns the ground around the house.
let held=null;const angle=e=>{const b=$('map').getBoundingClientRect();return Math.atan2(e.clientY-b.top-b.height*.8,e.clientX-b.left-b.width/2)/R};
$('map').onpointerdown=e=>{held=angle(e);e.currentTarget.setPointerCapture(e.pointerId)};
$('map').onpointermove=e=>{if(held==null)return;const a=angle(e);turn(-((a-held+540)%360-180));held=a};
$('map').onpointerup=$('map').onpointercancel=()=>{held=null};
$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let p={};try{p=readPhoto(await f.arrayBuffer())}catch{}
 if(p.lat==null)return say('This photo doesn\u2019t say where it was taken. Pick it again with Location on, under Options. If you took it from this page, take it with the Camera app instead.');
 let a;try{const r=await post('/api/around',{lat:p.lat,lon:p.lon});if(!r.ok)throw 0;a=await r.json()}catch{return say('Lost the connection to Plane window. Check that it\u2019s running, then pick the photo again.')}
 if(!a.covered)return say('That photo was taken outside the US. Plane window only knows US airports.');
 place={lat:p.lat,lon:p.lon};near=a.near;facing=p.facing??0;
 say(p.facing==null?'This photo doesn\u2019t say which way it was pointing. Turn the map until it matches.':p.magnetic?'This phone\u2019s compass may be off by a few degrees. Check the map with care.':'');
 URL.revokeObjectURL($('shot').src);$('shot').src=URL.createObjectURL(f);
 $('start').hidden=true;$('check').hidden=$('credit').hidden=false;$('replaces').hidden=!a.replaces;$('pick').textContent='Pick a different photo';$('pick').classList.add('quiet');
 lay();draw();scrollTo(0,0)};
$('save').onclick=async()=>{$('save').disabled=true;
 try{const r=await post('/api/setup',{...place,facing,width:+$('width').value});if(r.status===403){say('This is the demo, so nothing was saved.');scrollTo(0,0)}else if(!r.ok)throw 0;else location.href='/'}
 catch{say('Couldn\u2019t save it. Try again.');scrollTo(0,0)}$('save').disabled=false};
</script></body></html>`;
