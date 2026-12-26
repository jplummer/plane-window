// The window's own page: where it is, which way it looks, and how wide the view is.
//
// The first time, a photo supplies the location. The phone reads the photo itself and the photo never leaves it.
// The direction and width come from tapping what's straight ahead and at each edge of the view, since a phone's own idea
// of direction can be a quarter turn off. The page fetches the map around the house from OpenStreetMap.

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

// The view from one edge to the other. Null if that isn't a view anyone could have.
export const spanOf = (left, right) => { const width = (right - left + 720) % 360; return width < 30 || width > 180 ? null : { facing: (left + width / 2) % 360, width }; };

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
.turn output{line-height:1.25}
#map a{position:absolute;right:0;bottom:0;padding:2px 6px;font-size:12px;color:var(--ink);background:rgba(255,255,255,.85)}
#over text{font-size:13px;font-weight:600;fill:#151918;stroke:#fff;stroke-width:3.5;stroke-linejoin:round;paint-order:stroke}
#ask{min-height:4.2em}#note{min-height:1.4em}
.back{display:block;text-align:center;padding:12px;color:inherit}
</style></head><body><main>
<section id="start" hidden><h1>Where is your window?</h1>
<ol><li>Stand at the window and take a photo with the Camera app.</li><li>Come back here and pick it.</li></ol>
<p>The photo says where it was taken. Any photo you took there will do.</p></section>
<p id="say" role="status" hidden></p>
<section id="check" hidden><h1 id="title"></h1>
<p id="ask" aria-live="polite"></p>
<div id="map" tabindex="0" role="slider" aria-label="Direction the window looks. Arrow keys turn it." aria-valuemin="0" aria-valuemax="359"><div id="ground"></div><svg id="over" aria-hidden="true"></svg><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a></div>
<p class="small" id="note" role="status" style="margin-top:8px"></p>
<div id="aimed"><div class="turn"><button id="left" aria-label="Turn left one degree">&#8630;</button><output id="way"></output><button id="right" aria-label="Turn right one degree">&#8631;</button></div>
<div class="turn"><button id="less" aria-label="Narrower">&minus;</button><output id="wide"></output><button id="more" aria-label="Wider">+</button></div>
<p id="ports"></p></div>
<button class="go quiet" id="again" style="margin-bottom:10px" hidden>Tap all three again</button>
<button class="go" id="save">Use this view</button>
<p class="small" id="replaces" hidden style="margin-top:8px">This replaces the window you have now.</p>
<a class="back" id="back" href="/" hidden>Back without saving</a></section>
<div id="photo" hidden style="margin-top:14px"><input id="file" type="file" accept="image/*"><label class="go" id="pick" for="file">Pick your photo</label>
<p class="small" style="margin-top:12px">In the photo picker, tap Options and check that Location is on. The photo stays on this phone.</p></div>
<p class="small" id="credit" hidden>The map comes from OpenStreetMap. It's fetched for your neighborhood, so that service can tell roughly where you are.</p>
</main><script>
const readPhoto=${readPhoto},toWorld=${toWorld},toPlace=${toPlace},headingTo=${headingTo},spanOf=${spanOf};
const $=i=>document.getElementById(i),R=Math.PI/180,map=$('map');
// house and center are points on the world square. spots are what was tapped, in order. base is the view before those taps.
let house=null,center=null,spots=[],base=null,facing=null,width=120,zoom=14.5,near=[],marks=[],had=false,step=0,touched=false;
const STEPS=[
 ['What do you see straight ahead?','Look out from where you usually sit or stand. Tap the farthest thing you can find on the map that\u2019s straight ahead.'],
 ['What\u2019s at the left edge?','Stay where you are. Tap the farthest thing you can see at the left edge of the window.'],
 ['What\u2019s at the right edge?','Now the farthest thing at the right edge.'],
 ['Does this look right?','The clear part of the map is what your window sees. Drag a black dot to fix a direction. If the house is in the wrong place, drag it.']];
const ask=n=>{step=n;$('title').textContent=STEPS[n][0];$('ask').textContent=STEPS[n][1]+(!n&&marks.length?' A dot in a circle marks something that sticks up.':'');$('again').hidden=n<3};
const note=t=>{$('note').textContent=t||''};
const NAMES=['north','northeast','east','southeast','south','southwest','west','northwest'];
const say=t=>{$('say').textContent=t||'';$('say').hidden=!t};
const post=(u,b)=>fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});
const size=()=>256*2**zoom;
const onScreen=p=>({x:(p.x-center.x)*size()+map.clientWidth/2,y:(p.y-center.y)*size()+map.clientHeight/2});
const onMap=q=>({x:(q.x-map.clientWidth/2)/size()+center.x,y:(q.y-map.clientHeight/2)/size()+center.y});
const tiles=new Map();
function lay(){
 const z=Math.min(19,Math.round(zoom)),n=2**z,px=size()/n,a=onMap({x:0,y:0}),b=onMap({x:map.clientWidth,y:map.clientHeight}),want=new Set();
 for(let y=Math.floor(a.y*n);y<=b.y*n;y++)for(let x=Math.floor(a.x*n);x<=b.x*n;x++){
  const k=z+'/'+x+'/'+y;want.add(k);let i=tiles.get(k);
  if(!i){i=new Image();i.alt='';i.draggable=false;tiles.set(k,i);
   i.onload=()=>{i.ok=true;if($('say').dataset.map){delete $('say').dataset.map;say('')}};
   i.onerror=()=>{i.remove();setTimeout(()=>tiles.delete(k),5000);if(![...tiles.values()].some(t=>t.ok)){say('The street map didn\u2019t load. Check the internet connection, then move the map to try again.');$('say').dataset.map=1}};
   i.src='https://tile.openstreetmap.org/'+k+'.png';$('ground').append(i)}
  const s=onScreen({x:x/n,y:y/n});i.style.cssText='left:'+s.x+'px;top:'+s.y+'px;width:'+(px+.5)+'px;height:'+(px+.5)+'px'}
 for(const [k,i] of tiles)if(!want.has(k)){i.onerror=null;i.remove();tiles.delete(k)}}
const away=(h,d,r)=>({x:h.x+r*Math.sin(d*R),y:h.y-r*Math.cos(d*R)});
// Works the view out again from the taps, so moving the house keeps it pointed at the same things.
function work(){
 if(!base)return false;const to=n=>{const s=spots.find(s=>s.side===n);return s&&headingTo(house,s)};
 const l=to('left'),r=to('right'),f=to('mid')??base.facing,v=l==null&&r==null?{facing:f,width:base.width}:spanOf(l??f-base.width/2,r??f+base.width/2);
 if(!v)return false;facing=v.facing;width=v.width;return true}
const SIDES=['mid','left','right'],bend=s=>s==='left'?-width/2:s==='right'?width/2:0;
// Where a handle sits: on the thing tapped, or a little way out when there isn't one in sight.
const handle=s=>{const p=spots.find(p=>p.side===s),q=p&&onScreen(p),w=map.clientWidth,h=map.clientHeight;
 return q&&q.x>0&&q.y>0&&q.x<w&&q.y<h?q:away(onScreen(house),facing+bend(s),Math.min(w,h)*(s==='mid'?.36:.3))};
const miles=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)*24901*Math.cos(toPlace(house).lat*R);
function draw(){
 if(!house)return;lay();
 const w=map.clientWidth,h=map.clientHeight,at=onScreen(house);let g='';
 if(facing!=null){const far=4*(w+h)+Math.hypot(at.x-w/2,at.y-h/2),fan=[-.5,-.25,0,.25,.5].map(k=>{const p=away(at,facing+k*width,far);return p.x+' '+p.y});
  g='<path fill-rule="evenodd" fill="#101413" fill-opacity=".42" d="M'+-9*far+' '+-9*far+'H'+9*far+'V'+9*far+'H'+-9*far+'ZM'+at.x+' '+at.y+'L'+fan.join('L')+'Z"/>'}
 // Survey maps mark a landmark with a dot in a circle. Names that would run into another are left off.
 const taken=[[at.x-20,at.y-20,at.x+20,at.y+20]],clear=b=>b[0]>0&&b[2]<w&&b[1]>0&&b[3]<h&&!taken.some(t=>b[0]<t[2]&&b[2]>t[0]&&b[1]<t[3]&&b[3]>t[1]);
 const seen=marks.map(m=>({m,q:onScreen(m)})).filter(({q})=>q.x>0&&q.y>0&&q.x<w&&q.y<h);
 for(const {q} of seen)taken.push([q.x-9,q.y-9,q.x+9,q.y+9]);
 for(const {m,q} of seen){
  g+='<circle cx="'+q.x+'" cy="'+q.y+'" r="8" fill="#fff" stroke="#151918" stroke-width="2.5"/><circle cx="'+q.x+'" cy="'+q.y+'" r="2.5"/>';
  const n=m.name.replace(/[&<]/g,c=>c==='&'?'&amp;':'&lt;'),l=m.name.length*7.6,right=[q.x+11,q.y-8,q.x+13+l,q.y+8],left=[q.x-13-l,q.y-8,q.x-11,q.y+8],b=clear(right)?right:clear(left)?left:null;
  if(b){taken.push(b);g+='<text x="'+(b===right?q.x+13:q.x-13)+'" y="'+(q.y+4.5)+'"'+(b===right?'':' text-anchor="end"')+'>'+n+'</text>'}}
 if(facing!=null)for(const s of ['left','right','mid']){if(s!=='mid'&&step<(s==='left'?1:2)&&!had)continue;const t=handle(s),mid=s==='mid';
  g+='<path d="M'+at.x+' '+at.y+'L'+t.x+' '+t.y+'" stroke="#151918" stroke-width="2.5"'+(mid?' stroke-dasharray="7 5"':'')+'/><circle cx="'+t.x+'" cy="'+t.y+'" r="'+(mid?10:8)+'" fill="#151918" stroke="#fff" stroke-width="3"/>'}
 g+='<path transform="translate('+at.x+' '+at.y+')" d="M0 -17L17 -2H12V14H-12V-2H-17Z" fill="#151918" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" paint-order="stroke"/>';
 $('over').innerHTML=g;
 $('aimed').hidden=$('save').hidden=facing==null;
 if(facing==null){map.setAttribute('aria-valuenow',0);map.setAttribute('aria-valuetext','No direction yet');return}
 const f=Math.round(facing)%360,words='Looking '+NAMES[Math.round(f/45)%8]+', '+f+'\u00b0';$('way').textContent=words;map.setAttribute('aria-valuenow',f);map.setAttribute('aria-valuetext',words);
 $('wide').textContent=Math.round(width)+'\u00b0 wide';
 const ports=near.filter(a=>a.served&&Math.abs((a.az-facing+540)%360-180)<=width/2).map(a=>a.label);
 $('ports').textContent=!ports.length?'No airline airport this way.':(ports.length>1?ports.slice(0,-1).join(', ')+' and '+ports.at(-1)+' are':ports[0]+' is')+' this way.'}
// Points one side of the view at a spot on the screen. A landmark close to the finger wins.
function aim(q,side){
 const h=onScreen(house);if(Math.hypot(q.x-h.x,q.y-h.y)<20)return false;
 const mark=marks.map(m=>{const p=onScreen(m);return{m,d:Math.hypot(p.x-q.x,p.y-q.y)}}).filter(o=>o.d<24).sort((a,b)=>a.d-b.d)[0]?.m;
 const p={...(mark?{x:mark.x,y:mark.y}:onMap(q)),side},old=spots,was=base;
 if(side==='mid'){base={facing:0,width};spots=[p]}else spots=[...spots.filter(s=>s.side!==side),p];
 if(!work()){spots=old;base=was;work();note(side==='mid'?'':'The '+side+' edge has to be '+side+' of straight ahead, and the whole view between 30 and 180 degrees.');draw();return false}
 const d=miles(house,p);
 note((mark?mark.name+'. ':'')+(d<.1?'That\u2019s only about '+Math.round(d*52.8)*100+' feet away. Something farther will be more accurate.':''));
 draw();return true}
const set=(f,w)=>{spots=[];base={facing:(f+360)%360,width:Math.min(180,Math.max(30,w))};work();note('');draw()};
const turn=d=>set(Math.round(facing??0)+d,width);
const zoomBy=d=>{touched=true;zoom=Math.min(19,Math.max(11,zoom+d));draw()};
$('left').onclick=()=>turn(-1);$('right').onclick=()=>turn(1);$('less').onclick=()=>set(facing,Math.round(width)-5);$('more').onclick=()=>set(facing,Math.round(width)+5);$('again').onclick=()=>{ask(0);note('');scrollTo(0,0)};addEventListener('resize',draw);
map.onkeydown=e=>{if(e.target!==map)return;const d={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[e.key];if(d){e.preventDefault();turn(d)}};
map.addEventListener('wheel',e=>{e.preventDefault();zoomBy(-Math.sign(e.deltaY)*Math.min(.25,Math.abs(e.deltaY)/200))},{passive:false});
// A tap picks the direction. A drag moves the house, the handle, or the map, whichever is under the finger. Two fingers zoom.
const down=new Map();let hold=null;
const point=e=>{const b=map.getBoundingClientRect();return{x:e.clientX-b.left-map.clientLeft,y:e.clientY-b.top-map.clientTop}};
const gap=()=>{const [a,b]=[...down.values()];return Math.hypot(a.x-b.x,a.y-b.y)};
map.onpointerdown=e=>{if(e.target.closest('button,a')||e.button)return;const q=point(e);down.set(e.pointerId,q);map.setPointerCapture(e.pointerId);
 if(down.size>1){hold={what:'zoom',gap:gap()};return}
 const far=p=>Math.hypot(p.x-q.x,p.y-q.y),things=[['house',onScreen(house)],...(facing==null?[]:SIDES.map(s=>[s,handle(s)]))].sort((a,b)=>far(a[1])-far(b[1]));
 hold={what:far(things[0][1])>26?'map':things[0][0],from:q,last:q,moved:false}};
map.onpointermove=e=>{if(!down.has(e.pointerId)||!hold)return;const q=point(e);down.set(e.pointerId,q);
 if(hold.what==='zoom'){if(down.size>1){const g=gap();zoomBy(Math.log2(g/hold.gap));hold.gap=g}return}
 if(!hold.moved&&Math.hypot(q.x-hold.from.x,q.y-hold.from.y)<8)return;hold.moved=touched=true;
 const dx=(q.x-hold.last.x)/size(),dy=(q.y-hold.last.y)/size();hold.last=q;
 if(SIDES.includes(hold.what))return aim(q,hold.what);
 if(hold.what==='map')center={x:center.x-dx,y:center.y-dy};
 else{house={x:house.x+dx,y:house.y+dy};if(!work()&&facing!=null)set(facing,width)}
 draw()};
map.onpointerup=e=>{if(!down.delete(e.pointerId))return;if(hold&&hold.what!=='zoom'&&!hold.moved&&hold.what!=='house'&&step<3){touched=true;if(aim(point(e),SIDES[step]))ask(step+1)}if(!down.size)hold=null};
map.onpointercancel=e=>{down.delete(e.pointerId);if(!down.size)hold=null};
for(const [t,l,d] of [['+','Zoom in',.5],['\u2212','Zoom out',-.5]]){const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-label',l);b.onclick=()=>zoomBy(d);let z=map.querySelector('.zoom');if(!z){z=document.createElement('div');z.className='zoom';map.append(z)}z.append(b)}
function show(place,view){
 house=center=toWorld(place.lat,place.lon);spots=[];marks=[];touched=false;zoom=14.5;width=view?view.width:120;facing=view?view.facing:null;base=view?{facing,width}:null;ask(0);note('');
 $('start').hidden=true;$('check').hidden=$('credit').hidden=$('photo').hidden=false;$('back').hidden=!had;
 $('pick').textContent=had?'Use a photo from a different place':'Pick a different photo';$('pick').classList.add('quiet');draw();landmarks(place)}
// The map works without these, so a failure only gets a note.
async function landmarks(place){
 const here=house;let list;try{const r=await post('/api/landmarks',place);if(!r.ok)throw 0;list=await r.json()}catch{if(center&&!marks.length)note('Couldn\u2019t look up landmarks. The map still works without them.');return}
 if(house!==here&&!touched)return;
 marks=list.map(m=>({...toWorld(m.lat,m.lon),name:m.name,miles:m.miles}));
 // Start far enough out to show a few of them. Farther things give a better direction.
 if(!touched){const need=marks.filter(m=>m.miles>.7).map(m=>Math.log2(Math.min((map.clientWidth/2-20)/Math.abs(m.x-house.x),(map.clientHeight/2-20)/Math.abs(m.y-house.y))/256)).sort((a,b)=>b-a);
  if(need.length)zoom=Math.min(15,Math.max(13.5,need[Math.min(2,need.length-1)]))}
 if(!step)ask(0);draw()}
$('file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;let p={};try{p=readPhoto(await f.arrayBuffer())}catch{}
 if(p.lat==null)return say('This photo doesn\u2019t say where it was taken. Pick it again with Location on, under Options. If you took it from this page, take it with the Camera app instead.');
 let a;try{const r=await post('/api/around',p);if(!r.ok)throw 0;a=await r.json()}catch{return say('Lost the connection to Plane window. Check that it\u2019s running, then pick the photo again.')}
 if(!a.covered)return say('That photo was taken outside the US. Plane window only knows US airports.');
 near=a.near;say('');$('replaces').hidden=!had;show(p);scrollTo(0,0)};
$('save').onclick=async()=>{$('save').disabled=true;
 try{const r=await post('/api/setup',{...toPlace(house),facing,width});if(r.status===403){say('This is the demo, so the house can\u2019t move.');scrollTo(0,0)}else if(!r.ok)throw 0;else location.href='/'}
 catch{say('Couldn\u2019t save it. Try again.');scrollTo(0,0)}$('save').disabled=false};
(async()=>{let w;try{const r=await fetch('/api/window');if(!r.ok)throw 0;w=await r.json()}catch{return say('Lost the connection to Plane window. Check that it\u2019s running, then reload this page.')}
 if(w.home){had=true;near=w.near;show(w.home,w)}else $('start').hidden=$('photo').hidden=false})();
</script></body></html>`;
