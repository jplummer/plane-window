// Things that stick up: hills, water towers, chimneys, masts, steeples, tall buildings. They make the setup map easier
// to match with the view. They come from OpenStreetMap, through its public Overpass service.

// How tall a thing is likely to be, in meters, when the map doesn't say.
const USUAL = { communications_tower: 60, cooling_tower: 40, chimney: 35, water_tower: 35, lighthouse: 25, tower: 25, mast: 15, silo: 15, stadium: 20, church: 15 };
const WORDS = { communications_tower: 'Radio tower', cooling_tower: 'Cooling tower', chimney: 'Chimney', water_tower: 'Water tower', lighthouse: 'Lighthouse', tower: 'Tower', mast: 'Mast', silo: 'Silo', stadium: 'Stadium', church: 'Church', building: 'Tall building' };
const FT = 0.3048;

// The search box is rounded off, so the service learns the neighborhood and not the house.
export const boxAround = ({ lat, lon }) => {
  const a = Math.round(lat * 20) / 20, o = Math.round(lon * 20) / 20;
  return [a - 0.1, o - 0.14, a + 0.1, o + 0.14].map(n => n.toFixed(2)).join(',');
};
export async function fetchLandmarks(home) {
  const query = `[out:json][timeout:15][bbox:${boxAround(home)}];(
    nwr[man_made~"^(tower|communications_tower|water_tower|mast|chimney|lighthouse|cooling_tower|silo)$"];
    node[natural=peak][name];
    nwr[building~"^(church|cathedral|temple|stadium)$"][name]; nwr[leisure=stadium][name];
    nwr[building]["building:levels"~"^([6-9]|[1-9][0-9])$"];
    nwr[building][height~"^([2-9][0-9]|[1-9][0-9][0-9])"];);out tags center 800;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }),
    signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'plane-window (personal project)' } });
  if (!res.ok) throw new Error('landmarks: HTTP ' + res.status);
  return (await res.json()).elements;
}

const meters = text => {
  const m = /^\s*([\d.]+)\s*(ft|feet|')?/.exec(text || '');
  return m ? Number(m[1]) * (m[2] ? FT : 1) : NaN;
};
// Keeps the ones that would look tallest from the house, and drops any too close to give a good direction.
export function standouts(elements, home, groundFt, most = 14) {
  const found = [];
  for (const e of elements) {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null) continue;
    const kind = t.man_made || (t.natural === 'peak' && 'peak') || (t.leisure === 'stadium' && 'stadium') ||
      (/^(church|cathedral|temple)$/.test(t.building) ? 'church' : t.building === 'stadium' ? 'stadium' : 'building');
    const north = (lat - home.lat) * 111200, east = (lon - home.lon) * 111200 * Math.cos(home.lat * Math.PI / 180);
    const away = Math.hypot(north, east);
    let tall = meters(t.height);
    if (!(tall > 0)) tall = kind === 'peak' ? meters(t.ele) - groundFt * FT : Number(t['building:levels']) * 3.3 || USUAL[kind];
    if (!(tall > 0) || away < 250) continue;
    found.push({ lat, lon, name: t.name || WORDS[kind] || 'Tower', up: Math.atan(tall / away) * 180 / Math.PI, away });
  }
  found.sort((a, b) => b.up - a.up);
  const kept = [];
  for (const f of found) {
    // Under half a degree, about the size of the moon, it's lost among the trees.
    if (kept.length === most || f.up < 0.5) break;
    if (!kept.some(k => Math.hypot(k.lat - f.lat, (k.lon - f.lon) * Math.cos(f.lat * Math.PI / 180)) * 111200 < 200)) kept.push(f);
  }
  return kept.map(({ lat, lon, name, away }) => ({ lat, lon, name, miles: away / 1609.34 }));
}
