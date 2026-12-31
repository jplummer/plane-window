// The aircraft in the window view and on the map. Each is a simple 3D shape. The window works out its outline for the
// way it's flying, and the map looks straight down on it.
// The page runs this too, so keep it free of anything a browser lacks.
// Each aircraft is a handful of convex solids, in fuselage lengths: x forward, y to its right, z up.
const ring=([x,w,h=w,z=0],y=0)=>Array.from({length:16},(_,i)=>[x,y+w*Math.cos(i*Math.PI/8),z+h*Math.sin(i*Math.PI/8)]);
const tube=(rings,y)=>rings.slice(1).map((r,i)=>[...ring(rings[i],y),...ring(r,y)]);
const both=f=>[1,-1].flatMap(f);
// A body with a rounded nose of length n, tapering up to the tail from x = t.
const body=(w,h,n,t,end=.014)=>tube([...[0,.04,.15,.35,.65,1].map(d=>{const q=Math.sqrt(1-(1-d)**2);return[.5-d*n,w*q,h*q,-.012*(1-d)]}),[t,w,h],[(t-.5)/2,w*.68,h*.68,h*.3],[-.5,end,end,h*.68]]);
const wing=(rf,rb,tf,tb,span,z0,z1,t=.015)=>both(s=>[[[rf,0,z0+t],[rb,0,z0+t],[rf,0,z0-t],[rb,0,z0-t],[tf,s*span,z1+t*.5],[tb,s*span,z1+t*.5],[tf,s*span,z1-t*.5],[tb,s*span,z1-t*.5]]]);
const fin=(rf,rb,tf,tb,z0,z1,t=.013)=>[Object.assign([[rf,t,z0],[rf,-t,z0],[rb,t,z0],[rb,-t,z0],[tf,t,z1],[tf,-t,z1],[tb,t,z1],[tb,-t,z1]],{fin:1})];
const pod=(x0,x1,y,z,r)=>both(s=>tube([[x0,r*.85,r*.85,z],[x0-.02,r,r,z],[x1,r*.6,r*.6,z]],s*y));
const strut=(x0,x1,y,z0,z1,t=.01)=>both(s=>[[x0,x1].flatMap(x=>[z0,z1].flatMap(z=>[[x,s*y+t,z],[x,s*y-t,z]]))]);
// Spinning propellers can't be seen, so they're a thin line from the side and left out otherwise.
const side=P=>Object.assign(P,{side:1}),prop=(x,z,r)=>side([[-1,1].flatMap(e=>[-.009,.009].flatMap(d=>[-.01,.01].map(y=>[x+d,y,z+e*r])))][0]);
// Parts only the map draws: a flat bar, centered at x and y. Propellers and rotor blades are wider than true, so they show at the map's size.
const bar=(x,y,long,wide,turn=0)=>{const c=Math.cos(turn*Math.PI/180),s=Math.sin(turn*Math.PI/180);return Object.assign([-1,1].flatMap(e=>[-1,1].map(w=>[x+e*long*s+w*wide*c,y+e*long*c-w*wide*s,0])),{above:1})};
// Some parts sit elsewhere on the map, or they'd run together: back by dx, out from the middle by a factor of ky.
const moved=(dx,ky,parts)=>parts.map(P=>Object.assign(P,{place:([x,y])=>[x-dx,y*ky]}));
export const SHAPES={
 quad:[...body(.086,.092,.17,-.16),...tube([[.41,.03,.03,.06],[.35,.055,.055,.074],[.17,.055,.055,.074],[.06,.04,.03,.06]]),
  ...wing(.2,-.1,-.19,-.27,.48,-.045,.03,.019),...wing(-.35,-.47,-.47,-.525,.18,.05,.07),...fin(-.27,-.46,-.45,-.54,.05,.3,.015),
  ...pod(.17,.03,.17,-.09,.042),...strut(.12,.02,.17,-.08,-.02),...pod(.02,-.11,.31,-.065,.04),...strut(-.02,-.1,.31,-.055,0)],
 wide:[...body(.082,.086,.15,-.16),
  ...wing(.17,-.1,-.17,-.235,.49,-.045,.04,.018),...wing(-.34,-.46,-.46,-.515,.18,.05,.07),...fin(-.28,-.45,-.45,-.53,.05,.3,.015),
  ...pod(.17,0,.17,-.1,.052),...strut(.1,-.02,.17,-.08,-.02)],
 jet:[...body(.07,.074,.13,-.16),
  ...wing(.13,-.1,-.13,-.185,.46,-.04,.035,.015),...wing(-.35,-.46,-.45,-.5,.17,.045,.06),...fin(-.27,-.45,-.45,-.525,.04,.28,.013),
  ...pod(.13,-.01,.155,-.09,.045),...strut(.07,-.03,.155,-.08,-.02)],
 rearjet:[...body(.06,.064,.16,-.12),
  ...wing(.05,-.13,-.13,-.185,.46,-.04,.015,.014),...wing(-.4,-.51,-.47,-.535,.17,.26,.262,.013),...fin(-.28,-.46,-.42,-.515,.02,.265,.013),
  ...moved(.06,1.5,[...pod(-.12,-.31,.1,.065,.043),...both(s=>[[-.17,-.28].flatMap(x=>[.03,.07].flatMap(z=>[[x,0,z],[x,s*.095,z]]))])])],
 turboprop:[...body(.064,.068,.16,-.12),
  ...wing(.13,-.05,.07,-.02,.56,.065,.08,.016),...wing(-.4,-.51,-.44,-.52,.15,.26,.262,.013),...fin(-.28,-.46,-.42,-.515,.02,.265,.014),
  ...moved(0,1.26,pod(.21,-.1,.19,.055,.04)),prop(.225,.055,.125),...both(s=>[bar(.235,s*.24,.1,.024)])],
 light:[...tube([[.44,.02,.026,-.012],[.42,.045,.05,-.012],[.36,.056,.06,-.01],[.2,.06,.066,-.006],[-.06,.056,.066,0],[-.46,.018,.022,.03]]),
  [[.25,.04],[-.13,.04],[.15,.13],[0,.13]].flatMap(([x,z])=>[[x,.042,z],[x,-.042,z]]),
  ...wing(.2,-.06,.17,-.03,.62,.14,.15,.017).map(P=>Object.assign(P,{place:([x,y])=>[.07+(x-.07)*.65,y]})),      // slimmer on the map, or it outweighs the jets
  ...wing(-.35,-.47,-.38,-.47,.16,.03,.03,.013),...fin(-.3,-.46,-.42,-.5,.02,.21,.015),prop(.45,-.012,.13),bar(.46,0,.17,.028)],
 heli:[...tube([[.4,.03,.035,-.03],[.385,.055,.06,-.025],[.35,.08,.085,-.02],[.24,.105,.115,0],[.07,.1,.115,0],[-.03,.065,.075,.02],[-.1,.035,.04,.035],[-.5,.018,.02,.06]]),
  ...fin(-.41,-.5,-.5,-.56,.03,.19,.015),[[.12,.018,.08],[.05,-.018,.08],[.12,-.018,.2],[.05,.018,.2]],
  Object.assign([[.085,0,.206]],{rotor:1}),bar(.085,0,.46,.03,45),bar(.085,0,.46,.03,-45),bar(-.27,0,.036,.25),bar(-.48,0,.13,.04),
  ...[...both(s=>tube([[.3,.012,.012,-.18],[-.12,.012,.012,-.18]],s*.085)),...both(s=>[.18,0].map(x=>[[x+.013,s*.05,-.08],[x-.013,s*.05,-.08],[x+.013,s*.085,-.18],[x-.013,s*.085,-.18]]))].map(P=>Object.assign(P,{skid:1}))]};
const hull=P=>{P=P.map(p=>[...p]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const half=Q=>{const h=[];for(const p of Q){while(h.length>1&&(h.at(-1)[0]-h.at(-2)[0])*(p[1]-h.at(-2)[1])-(h.at(-1)[1]-h.at(-2)[1])*(p[0]-h.at(-2)[0])<=0)h.pop();h.push(p)}h.pop();return h};return[...half(P),...half([...P].reverse())]};
// How much of the lift each kind gets on a diagonal. Long straight wings look banked with more.
const LEAN={light:.6,turboprop:.35,heli:0};
// turn: 0 flying straight toward you, 90 to your right, 180 away, -90 to your left. climb: nose up, in degrees.
// lift: how far near wings are raised, as if seen from below (or lowered, from above). The body itself stays level.
export function outline(kind,turn,climb,lift,size=42){const r=Math.PI/180,s=Math.sin(turn*r),c=Math.cos(turn*r),across=Math.abs(s)>.9,end=Math.abs(s)<.1;
 if(kind==='turboprop'&&!across&&!end)climb/=2;      // more, and its wing tangles with its tail
 if(kind==='heli'&&end)climb=0;      // end-on, a helicopter's climb doesn't read
 const u=Math.sin(climb*r),v=Math.cos(climb*r),k=kind in LEAN?(across?0:lift*LEAN[kind]):across?lift*.65:lift;
 return SHAPES[kind].filter(P=>!P.above&&(across||!P.side)).map(P=>{const flat=(across||kind in LEAN)&&P.every(p=>p[0]<-.33);      // tailplanes stay flat from the side, and never run parallel to a long straight wing
  // From anywhere but end-on, the two skids are drawn as one.
  let Q=P.map(([x,y,z])=>{if(P.skid&&!end)y=0;return[24+size*(x*v*s-z*u*s-y*c),24-size*(x*u+z*v+(flat?0:k)*y*s)]});
  // A spinning rotor is a thin line, tilted with the climb.
  if(P.rotor){const[[X,Y]]=Q,t=Math.atan2(u*s,v),a=Math.cos(t),b=Math.sin(t);Q=[-1,1].flatMap(e=>[-.011,.011].map(w=>[X+size*(e*.5*a-w*b),Y-size*(e*.5*b+w*a)]))}
  return hull(Q).map((p,i)=>(i?'L':'M')+p.map(n=>n.toFixed(1)).join(' ')).join('')+'z'}).join('')}

// Seen from above, nose up, with a body 36 units long in a 48-unit square. The map sizes it and turns it to its heading.
export function fromAbove(kind){const size=36;return SHAPES[kind].filter(P=>!P.side&&!P.rotor&&!P.skid&&!P.fin).map(P=>
 hull(P.map(P.place??(p=>p)).map(([x,y])=>[24+size*y,24-size*x])).map((p,i)=>(i?'L':'M')+p.map(n=>n.toFixed(1)).join(' ')).join('')+'z').join('')}

// Which of the eight headings to draw, or four when it's too small for a diagonal to show.
// It holds the last one until the plane is well past halfway to the next, so a wobbling track doesn't flicker.
export function headingStep(turn,px,was){const step=px<20?90:45,off=was==null||was%step?Infinity:Math.abs((turn-was+540)%360-180);
 return off<step*.6?was:(Math.round(turn/step)*step%360+360)%360}
