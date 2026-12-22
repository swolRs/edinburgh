'use strict';
/* Edinburgh Map. No accounts, keys or payments.
   Streets and buildings: OpenFreeMap / OpenStreetMap. Hills: Mapterhorn. Places: OpenStreetMap via Overpass.
   Car routes: FOSSGIS (routing.openstreetmap.de). */
const $ = (s) => document.querySelector(s);
const BOX = { w: -3.45, s: 55.87, e: -3.07, n: 56.005 };
const VIEW = { center: [-3.1935, 55.9493], zoom: 15.7, pitch: 60, bearing: -20 };
const CACHE = 'edinburgh-map-1';
const OVERPASS = ['https://ovp.dresel.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('edi-' + k)); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('edi-' + k, JSON.stringify(v)); return true; } catch { return false; } }
};
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? (n[k] = v) : n.setAttribute(k, v);
  n.append(...kids.filter((x) => x !== null && x !== undefined && x !== false)); return n;
};
let toastTimer;
const toast = (t, ms = 5000) => { const n = $('#toast'); n.textContent = t; n.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (n.hidden = true), ms); };

/* ---------- Map files: saved copy first, then the network ---------- */
let template;
const tileTemplate = async () => {
  if (template) return template;
  try {
    const r = await fetch('https://tiles.openfreemap.org/planet'); if (!r.ok) throw 0;
    template = (await r.json()).tiles[0]; store.set('tiles', template);
  } catch { const old = store.get('tiles'); if (!old) throw new Error('Map server unreachable'); return old; }
  return template;
};
const realUrl = async (key) => {
  const [kind, ...p] = key.split('/');
  if (kind === 't') return (await tileTemplate()).replace('{z}', p[0]).replace('{x}', p[1]).replace('{y}', p[2]);
  return `https://tiles.mapterhorn.com/${p[0]}/${p[1]}/${p[2]}.webp`;
};
const openCache = () => (window.caches ? caches.open(CACHE).catch(() => null) : Promise.resolve(null));
const load = async (key, { signal, fresh } = {}) => {
  const id = new URL('saved-map/' + key, location.href).href, c = await openCache();
  if (c && !fresh) { const hit = await c.match(id); if (hit) return hit.arrayBuffer(); }
  const r = await fetch(await realUrl(key), { signal });
  if (!r.ok && r.status !== 404 && r.status !== 204) throw new Error('Map file ' + r.status);
  const buf = r.ok ? await r.arrayBuffer() : new ArrayBuffer(0);
  if (c && buf.byteLength) try { await c.put(id, new Response(buf.slice(0))); } catch { if (fresh) throw new Error('full'); }
  return buf;
};
/* Accents outside the built-in lettering are drawn with the phone's own font. */
maplibregl.addProtocol('edi', async (req, abort) => {
  const data = await load(req.url.slice(6), { signal: abort.signal });
  return { data };
});

/* ---------- Style ---------- */
const src = 'city', ink = '#33475a';
const width = (a, b, c) => ['interpolate', ['exponential', 1.6], ['zoom'], 11, a, 15, b, 19, c];
const road = (id, classes, color, w, extra = {}) => ({ id, type: 'line', source: src, 'source-layer': 'transportation', filter: ['match', ['get', 'class'], classes, true, false], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w, ...extra } });
const name = ['coalesce', ['get', 'name_en'], ['get', 'name']];
const halo = { 'text-color': ink, 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 };
/* Many buildings have no recorded height. Those are estimated: taller in the centre, lower in the suburbs. */
const away = ['distance', { type: 'Point', coordinates: [-3.1925, 55.9495] }];
const HEIGHT = ['case', ['>', ['coalesce', ['get', 'render_height'], 0], 5.01], ['get', 'render_height'],
  ['+', ['interpolate', ['linear'], away, 0, 16, 1800, 13, 4500, 7.5], ['*', 0.9, ['%', ['coalesce', ['id'], 0], 4]]]];
const BASE = ['coalesce', ['get', 'render_min_height'], 0];
const solid = ['all', ['!', ['has', 'hide_3d']]];
const tone = (a, b, c) => ['match', ['%', ['coalesce', ['id'], 0], 3], 0, a, 1, b, c];
const wall = (z) => ['concat', 'wall', z, '-', ['to-string', ['%', ['coalesce', ['id'], 0], 3]]];
/* Night colours: every day colour on the map has a dark partner here. */
const NIGHT = { '#e7eae3': '#17212b', '#e9e3d6': '#1f2a35', '#a5c78f': '#1d3a2c', '#c9c2ae': '#2b3238', '#eee0b4': '#37362c', '#dfe6cf': '#1a2a28', '#c2dcae': '#1c3329', '#bbd8a6': '#1d392c', '#aed39a': '#234434',
  '#5b6a52': '#05090d', '#fffffe': '#3b4c5a', '#7c8a6a': '#0d151c', '#94c0da': '#0f3450', '#f5f3ec': '#2a3642', '#a08a62': '#8c7a58', '#bcc3c4': '#0f1820', '#a9b1b5': '#0f1820', '#fefefe': '#384654', '#fff3cf': '#6d6140', '#7d8793': '#55626f', '#1f5fa8': '#4f8fd6', '#8a1f54': '#c9568f',
  '#cfc6b6': '#333f4b', '#c5c9cd': '#2e3a46', '#d8d1c4': '#394551', '#a39d92': '#4c5a67', '#cdbfa4': '#434a52', '#d6cdbb': '#4a5057', '#bfb39d': '#3d454e', '#66727f': '#26303a', '#717c88': '#2a353f', '#5c6875': '#222c36',
  '#33475a': '#c6d2dc', '#ffffff': '#0d161e', '#1d5478': '#8fc3e6', '#2f5327': '#9fd0a4', '#16283a': '#f1f5f8', '#1467d9': '#5fb0ff', '#0b3f8a': '#062544', wall: 'dusk' };
const recolor = (v) => (Array.isArray(v) ? v.map(recolor) : typeof v === 'string' && NIGHT[v] ? NIGHT[v] : v);
const SKY = { 'sky-color': '#9cc4de', 'horizon-color': '#dfeaf0', 'fog-color': '#dfeaf0', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.75 };
const NIGHTSKY = { ...SKY, 'sky-color': '#060c14', 'horizon-color': '#1d2c3c', 'fog-color': '#17222e' };
const LIGHT = { anchor: 'map', position: [1.4, 215, 42], color: '#fff6e6', intensity: 0.42 };
const NIGHTLIGHT = { ...LIGHT, color: '#b9cdf0', intensity: 0.3 };
const style = {
  version: 8,
  glyphs: location.href.replace(/[^/]*([?#].*)?$/, '') + 'glyph-{fontstack}-{range}.pbf',
  sources: {
    city: { type: 'vector', tiles: ['edi://t/{z}/{x}/{y}'], minzoom: 0, maxzoom: 14, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>' },
    hills: { type: 'raster-dem', tiles: ['edi://h/{z}/{x}/{y}'], tileSize: 512, maxzoom: 12, encoding: 'terrarium', attribution: '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>' },
    shade: { type: 'raster-dem', tiles: ['edi://h/{z}/{x}/{y}'], tileSize: 512, maxzoom: 12, encoding: 'terrarium' },
    places: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
  },
  transition: { duration: 0, delay: 0 },
  sky: SKY,
  light: LIGHT,
  layers: [
    { id: 'land', type: 'background', paint: { 'background-color': '#e7eae3' } },
    { id: 'homes', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['school', 'university', 'college', 'hospital'], true, false], paint: { 'fill-color': '#e9e3d6' } },
    { id: 'green', type: 'fill', source: src, 'source-layer': 'landcover', paint: { 'fill-color': ['match', ['get', 'class'], 'wood', '#a5c78f', 'rock', '#c9c2ae', 'sand', '#eee0b4', 'farmland', '#dfe6cf', '#c2dcae'] } },
    { id: 'park', type: 'fill', source: src, 'source-layer': 'park', paint: { 'fill-color': '#bbd8a6', 'fill-opacity': 0.6 } },
    { id: 'pitch', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['pitch', 'playground', 'cemetery'], true, false], paint: { 'fill-color': '#aed39a' } },
    { id: 'relief', type: 'hillshade', source: 'shade', paint: { 'hillshade-exaggeration': 0.45, 'hillshade-shadow-color': '#5b6a52', 'hillshade-highlight-color': '#fffffe', 'hillshade-accent-color': '#7c8a6a' } },
    { id: 'sea', type: 'fill', source: src, 'source-layer': 'water', paint: { 'fill-color': '#94c0da' } },
    { id: 'burn', type: 'line', source: src, 'source-layer': 'waterway', paint: { 'line-color': '#94c0da', 'line-width': width(0.6, 2, 9) } },
    { id: 'squares', type: 'fill', source: src, 'source-layer': 'transportation', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#f5f3ec' } },
    road('path', ['path', 'track'], '#a08a62', width(0.3, 1.2, 5), { 'line-dasharray': [2, 1.2] }),
    road('small-edge', ['minor', 'service', 'busway'], '#bcc3c4', width(0.4, 5.6, 46)),
    road('main-edge', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], '#a9b1b5', width(1.4, 9.6, 66)),
    road('small', ['minor', 'service', 'busway'], '#fefefe', width(0.2, 4.2, 42)),
    road('main', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], '#fff3cf', width(0.9, 7.6, 60)),
    road('rail', ['rail'], '#7d8793', width(0.6, 2, 9)),
    road('tram', ['transit'], '#1f5fa8', width(0.5, 1.6, 6)),
    { id: 'steps', type: 'line', source: src, 'source-layer': 'transportation', minzoom: 15, filter: ['==', ['get', 'subclass'], 'steps'], paint: { 'line-color': '#8a1f54', 'line-width': width(0.5, 2.2, 12), 'line-dasharray': [0.35, 0.35] } },
    { id: 'route-edge', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b3f8a', 'line-width': width(6, 11, 30) } },
    { id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1467d9', 'line-width': width(4, 7.5, 24) } },
    { id: 'flat', type: 'fill', source: src, 'source-layer': 'building', minzoom: 13, layout: { visibility: 'none' }, paint: { 'fill-color': tone('#cfc6b6', '#c5c9cd', '#d8d1c4'), 'fill-outline-color': '#a39d92' } },
    { id: 'walls-far', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 13, maxzoom: 15.5, filter: solid, paint: { 'fill-extrusion-color': tone('#cdbfa4', '#d6cdbb', '#bfb39d'), 'fill-extrusion-height': HEIGHT, 'fill-extrusion-base': BASE } },
    { id: 'walls', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 15.5, filter: solid, paint: { 'fill-extrusion-pattern': ['step', ['zoom'], wall(16), 16.5, wall(17), 17.5, wall(18), 18.5, wall(19)], 'fill-extrusion-height': HEIGHT, 'fill-extrusion-base': BASE } },
    { id: 'roofs', type: 'fill-extrusion', source: src, 'source-layer': 'building', minzoom: 13, filter: solid, paint: { 'fill-extrusion-color': tone('#66727f', '#717c88', '#5c6875'), 'fill-extrusion-height': ['+', HEIGHT, 0.7], 'fill-extrusion-base': HEIGHT } },
    { id: 'street-names', type: 'symbol', source: src, 'source-layer': 'transportation_name', minzoom: 13.5, layout: { 'symbol-placement': 'line', 'symbol-spacing': 170, 'text-field': name, 'text-font': ['Noto_Sans_Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 11, 18, 16] }, paint: halo },
    { id: 'water-names', type: 'symbol', source: src, 'source-layer': 'water_name', layout: { 'text-field': name, 'text-font': ['Noto_Sans_Italic'], 'text-size': 14 }, paint: { ...halo, 'text-color': '#1d5478' } },
    { id: 'hills-names', type: 'symbol', source: src, 'source-layer': 'mountain_peak', minzoom: 12, layout: { 'text-field': ['concat', name, '\n', ['to-string', ['get', 'ele']], ' m'], 'text-font': ['Noto_Sans_Italic'], 'text-size': 14 }, paint: { ...halo, 'text-color': '#2f5327' } },
    { id: 'pins', type: 'symbol', source: 'places', minzoom: 12.5, layout: { 'icon-image': ['concat', 'pin-', ['get', 'cat']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.42, 13, 0.66, 17, 1], 'icon-padding': 3, 'symbol-sort-key': ['get', 'rank'], 'text-field': ['step', ['zoom'], '', 15, ['get', 'name']], 'text-font': ['Noto_Sans_Bold'], 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 1.25], 'text-max-width': 8, 'text-optional': true }, paint: { 'text-color': '#16283a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.8 } },
    { id: 'areas', type: 'symbol', source: src, 'source-layer': 'place', maxzoom: 15, filter: ['match', ['get', 'class'], ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood'], true, false], layout: { 'text-field': name, 'text-font': ['Noto_Sans_Bold'], 'text-size': ['match', ['get', 'class'], 'city', 20, ['town', 'suburb'], 15, 12.5] }, paint: { ...halo, 'text-color': '#16283a' } }
  ]
};

/* ---------- Drawn images: windows on walls, and pins ---------- */
const CATS = {
  eat: { label: 'Eat', color: '#8a1f54', icon: 'M5 2v12M3 2v3q0 2 2 2t2-2V2M11.500 14V2Q9 4 9.300 9h2.200' },
  cafe: { label: 'Cafés', color: '#7a4a12', icon: 'M3 5h8v4q0 3-4 3T3 9ZM11 6h1.500q1.500 1.500 0 3H11M3 14h8' },
  pub: { label: 'Pubs', color: '#9a5800', icon: 'M4 3h7v10H4ZM11 5.500h2.500v5H11M4 6h7' },
  stay: { label: 'Hotels', color: '#0f6b74', icon: 'M2 3v10M2 10.500h12V13M14 10.500V8.500q0-2-2-2H7v4M4.500 7.500v.1' },
  see: { label: 'Sights', color: '#1f5fa8', icon: 'M2 6l6-4 6 4ZM4 6v6M8 6v6M12 6v6M2 14h12' },
  view: { label: 'Views', color: '#2e6a3c', icon: 'M1.500 13 6 5l3 5 2-3 3.500 6Z' },
  loo: { label: 'Toilets', color: '#4a5b6a', icon: 'M5 2.600v.1M11 2.600v.1M5 5.500v8M3 6h4M11 5.500v8M9 11l2-5 2 5Z' },
  pin: { color: '#16283a', icon: 'M8 14.500Q3 9.500 3 6.500a5 5 0 0 1 10 0Q13 9.500 8 14.500ZM8 6.500v.1' }
};
const BRIGHT = { eat: '#f393c3', cafe: '#e0ab74', pub: '#f0b04e', stay: '#6bcdd6', see: '#8fbdf5', view: '#8fd4a0', loo: '#b8c5d0', pin: '#f2c230' };
const drawPin = (cat, size, ring) => {
  const c = document.createElement('canvas'), s = 3; c.width = c.height = size * s;
  const x = c.getContext('2d'); x.scale(s * size / 30, s * size / 30);
  x.beginPath();
  if (cat === 'see' || cat === 'loo') x.roundRect(1.5, 1.5, 27, 27, 7); else if (cat === 'view') x.roundRect(1.5, 1.5, 27, 27, [13.5, 13.5, 6, 6]); else x.arc(15, 15, 13.5, 0, 7);
  x.fillStyle = CATS[cat].color; x.fill(); x.lineWidth = 2.4; x.strokeStyle = ring; x.stroke();
  x.translate(7, 7); x.strokeStyle = '#fff'; x.lineWidth = 1.7; x.lineCap = x.lineJoin = 'round'; x.stroke(new Path2D(CATS[cat].icon));
  return c;
};
const addImages = (map) => {
  for (const cat of Object.keys(CATS)) { const c = drawPin(cat, 30, '#ffffff'); map.addImage('pin-' + cat, c.getContext('2d').getImageData(0, 0, c.width, c.height), { pixelRatio: 3 }); }
  for (const [kind, walls] of [['wall', ['#d2c4a8', '#dcd4c3', '#c4b69c']], ['dusk', ['#454c54', '#4d5359', '#3d444c']]]) for (const z of [16, 17, 18, 19]) walls.forEach((color, i) => {
    const night = kind === 'dusk';
    const mpp = 43828 / 2 ** z, w = Math.max(4, Math.round(3.3 / mpp * 2)), h = Math.max(5, Math.round(3.5 / mpp * 2)), c = document.createElement('canvas'), n = 4;
    c.width = w * n; c.height = h * n; const x = c.getContext('2d');
    x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const X = a * w + w * 0.3, Y = b * h + h * 0.24, W = w * 0.4, H = h * 0.52;
      if (z >= 18) { x.fillStyle = night ? '#5b6167' : '#efe8d8'; x.fillRect(X - w * 0.06, Y - h * 0.05, W + w * 0.12, H + h * 0.1); }
      x.fillStyle = night ? ((a * 7 + b * 5 + i) % 5 < 2 ? '#ffcf78' : '#1b242d') : (a * 7 + b * 5 + i) % 6 === 0 ? '#8fa3b3' : '#4b5b6b'; x.fillRect(X, Y, W, H);
      if (z >= 18) { x.fillStyle = night ? '#6a6f73' : '#e8e4da'; x.fillRect(X, Y + H * 0.47, W, Math.max(1, H * 0.06)); x.fillRect(X + W * 0.47, Y, Math.max(1, W * 0.07), H); }
    }
    map.addImage(`${kind}${z}-${i}`, x.getImageData(0, 0, c.width, c.height), { pixelRatio: 2 });
  });
};

/* ---------- Map ---------- */
let map;
try {
  map = new maplibregl.Map({ container: 'map', style, ...VIEW, minZoom: 10.5, maxZoom: 20, maxPitch: 78, maxBounds: [[BOX.w - 0.02, BOX.s - 0.02], [BOX.e + 0.02, BOX.n + 0.02]], attributionControl: false, dragRotate: true, fadeDuration: 150 });
} catch (e) { $('#map').textContent = 'This browser can’t draw the 3D map. Update iOS, then open the page in Safari.'; throw e; }
map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
map.touchPitch.enable();
const still = matchMedia('(prefers-reduced-motion: reduce)');
const fly = (o) => (still.matches ? map.jumpTo(o) : map.flyTo({ duration: 2200, essential: false, ...o }));

/* ---------- Day and night ---------- */
let ready = false, dark = store.get('dark');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (typeof dark === 'boolean' ? dark : systemDark.matches);
let paintedDark = false;
const paintMap = () => {
  if (!ready || paintedDark === isDark()) return; paintedDark = isDark();
  for (const l of style.layers) for (const [k, v] of Object.entries(l.paint || {})) {
    const n = recolor(v); if (JSON.stringify(n) !== JSON.stringify(v)) map.setPaintProperty(l.id, k, paintedDark ? n : v);
  }
  map.setSky(paintedDark ? NIGHTSKY : SKY); map.setLight(paintedDark ? NIGHTLIGHT : LIGHT);
};
const applyTheme = () => {
  document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]').content = isDark() ? '#111a22' : '#ffffff';
  $('#bnight').setAttribute('aria-pressed', String(isDark())); paintMap();
};
systemDark.addEventListener('change', () => { applyTheme(); render(); });
let warned = 0;
map.on('error', (e) => { console.warn(e.error && e.error.message); if (Date.now() - warned > 20000 && !(e.error && e.error.name === 'AbortError')) { warned = Date.now(); if (!navigator.onLine) toast('You’re offline. Parts you haven’t downloaded won’t show.'); } });
map.on('style.load', () => { addImages(map); map.setTerrain({ source: 'hills', exaggeration: 1.15 }); ready = true; paintMap(); drawPins(); drawRoute(); });

/* ---------- Places ---------- */
let places = [], filter = 'all', query = '', chosen = null, me = null, tab = 'map';
let saved = store.get('saved', []);
const nice = (s) => s.replace(/_/g, ' ').replace(/\s*;\s*/g, ', ').replace(/^./, (c) => c.toUpperCase());
const KIND = { restaurant: 'Restaurant', fast_food: 'Takeaway', ice_cream: 'Ice cream', cafe: 'Café', pub: 'Pub', bar: 'Bar', museum: 'Museum', gallery: 'Gallery', attraction: 'Attraction', viewpoint: 'Viewpoint', zoo: 'Zoo', castle: 'Castle', monument: 'Monument', theatre: 'Theatre', cinema: 'Cinema', arts_centre: 'Arts centre', peak: 'Hill', toilets: 'Public toilets', hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Guest house', motel: 'Motel', camp_site: 'Campsite', apartment: 'Holiday apartment' };
const toPlace = (e) => {
  const t = e.tags || {}, p = e.center || e;
  const type = t.tourism && KIND[t.tourism] ? t.tourism : t.natural === 'peak' ? 'peak' : t.amenity && KIND[t.amenity] ? t.amenity : t.building === 'hotel' ? 'hotel' : t.historic;
  if (!KIND[type] || typeof p.lat !== 'number' || (!t.name && type !== 'toilets')) return null;
  const cat = { restaurant: 'eat', fast_food: 'eat', ice_cream: 'eat', cafe: 'cafe', pub: 'pub', bar: 'pub', viewpoint: 'view', peak: 'view', toilets: 'loo', hotel: 'stay', hostel: 'stay', guest_house: 'stay', motel: 'stay', camp_site: 'stay', apartment: 'stay' }[type] || 'see';
  const phone = t.phone || t['contact:phone'], web = t.website || t['contact:website'];
  const o = { id: e.type[0] + e.id, name: t['name:en'] || t.name || 'Public toilets', cat, kind: KIND[type], lon: +p.lon.toFixed(6), lat: +p.lat.toFixed(6) };
  const extra = { food: t.cuisine && nice(t.cuisine), addr: [[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:postcode']].filter(Boolean).join(', '), hours: t.opening_hours, phone, web: /^https?:\/\//i.test(web || '') ? web : web ? 'https://' + web : '', chair: t.wheelchair, fee: t.fee, ele: t.ele, stars: /^\d(\.\d)?$/.test(t.stars || '') ? t.stars : '', wiki: /^[a-z-]+:.+/.test(t.wikipedia || '') ? t.wikipedia : '' };
  for (const k in extra) if (extra[k]) o[k] = extra[k];
  o.rank = (t.wikidata || t.wikipedia ? 0 : 5) + (cat === 'see' || cat === 'view' ? 0 : 3) + (type === 'fast_food' ? 3 : 0) + (cat === 'loo' ? 9 : 0) - (o.web ? 1 : 0);
  return o;
};
const fetchPlaces = async () => {
  const b = `(${BOX.s},${BOX.w},${BOX.n},${BOX.e})`;
  const q = `[out:json][timeout:60];(nwr["amenity"~"^(restaurant|fast_food|ice_cream|cafe|pub|bar|theatre|cinema|arts_centre)$"]["name"]${b};nwr["tourism"~"^(museum|gallery|attraction|viewpoint|zoo|hotel|hostel|guest_house|motel|apartment|camp_site)$"]["name"]${b};nwr["building"="hotel"]["name"~"hotel|inn|lodge",i][!"tourism"]${b};nwr["historic"~"^(castle|monument)$"]["name"]${b};node["natural"="peak"]["name"]${b};nwr["amenity"="toilets"]["access"!~"^(private|customers|no)$"]${b};);out tags center qt;`;
  for (const url of OVERPASS) {
    try {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 70000);
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), signal: stop.signal }); clearTimeout(timer);
      if (!r.ok) continue;
      const list = (await r.json()).elements.map(toPlace).filter(Boolean);
      if (list.length < 20) continue;
      const c = await openCache(); if (c) await c.put(new URL('saved-map/places', location.href).href, new Response(JSON.stringify(list))).catch(() => {});
      store.set('placesAt', Date.now()); store.set('placesV', 3); return list;
    } catch { /* try the next server */ }
  }
  return null;
};
let placesState = 'loading';
const getPlaces = async (fresh) => {
  let had = null; const c = await openCache();
  if (c) { const hit = await c.match(new URL('saved-map/places', location.href).href); if (hit) had = await hit.json().catch(() => null); }
  if (had && !fresh) { places = had; placesState = 'ready'; drawPins(); render(); }
  const old = Date.now() - store.get('placesAt', 0) > 30 * 864e5 || store.get('placesV') !== 3;
  if (!had || old || fresh) {
    if (!had) { placesState = 'loading'; toast('Loading Edinburgh’s restaurants, hotels and sights…', 60000); }
    const list = await fetchPlaces();
    if (list) { places = list; placesState = 'ready'; $('#toast').hidden = true; } else if (!had) { placesState = 'failed'; toast('Couldn’t load restaurants, hotels and sights. Open the Places tab to try again.', 8000); }
    else if (old) toast('Couldn’t get the latest places, so some hotels may be missing. Tap Refresh in the Places tab to try again.', 9000);
    drawPins(); render(); return !!list;
  }
  return true;
};
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f’']/g, '').toLowerCase();
const matches = (p) => (filter === 'all' ? p.cat !== 'loo' || query : p.cat === filter) && (!query || plain([p.name, p.kind, p.food, p.addr].filter(Boolean).join(' ')).includes(plain(query)));
const metres = (a, b) => { const k = Math.cos(a.lat * Math.PI / 180); return Math.hypot((a.lon - b.lon) * k, a.lat - b.lat) * 111320; };
const drawPins = () => {
  const s = map.getSource('places'); if (!s) return;
  /* With one kind chosen, or a search, show every match even where pins overlap. With All, thin them out. */
  const every = filter !== 'all' || !!query;
  if (map.getLayer('pins') && map.getLayoutProperty('pins', 'icon-allow-overlap') !== every) { map.setLayoutProperty('pins', 'icon-allow-overlap', every); map.setLayerZoomRange('pins', every ? 10 : 12.5, 24); }
  s.setData({ type: 'FeatureCollection', features: places.filter(matches).map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { id: p.id, name: p.name, cat: p.cat, rank: p.rank } })) });
};
let marker;
const choose = (p, move = true) => {
  if (p && route && route.pick) return setStop(p);
  if (p && route) endRoute(false);
  chosen = p; if (marker) marker.remove(); marker = null;
  if (p) {
    const c = drawPin(p.cat, 46, '#f2c230'); c.className = 'pin'; marker = new maplibregl.Marker({ element: c }).setLngLat([p.lon, p.lat]).addTo(map);
    if (move) fly({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 16.8), offset: [0, -90] });
  }
  render();
};
const pinAt = (ll) => ({ id: 'pin' + ll.lng.toFixed(5) + ll.lat.toFixed(5), name: 'Dropped pin', cat: 'pin', kind: 'A spot you picked', lon: +ll.lng.toFixed(6), lat: +ll.lat.toFixed(6), rank: 0 });
let dropping = false, held = false, holdTimer;
const setDropping = (on) => { dropping = on; $('#bpin').setAttribute('aria-pressed', String(on)); if (on) toast('Tap the map where you want the pin.', 6000); else $('#toast').hidden = true; };
map.on('click', (e) => {
  if (held) { held = false; return; }
  const r = 14, hit = map.getLayer('pins') && map.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ['pins'] })[0];
  const p = !dropping && hit && places.find((x) => x.id === hit.properties.id);
  $('#q').blur();
  if (p) return choose(p);
  if (dropping || (route && route.pick)) { setDropping(false); return choose(pinAt(e.lngLat), false); }
  if (chosen) choose(null);
});
/* Press and hold drops a pin too. */
const cancelHold = () => clearTimeout(holdTimer);
map.on('touchstart', (e) => { cancelHold(); held = false; if (e.points.length === 1) holdTimer = setTimeout(() => { held = true; setDropping(false); choose(pinAt(e.lngLat), false); }, 550); });
for (const n of ['touchmove', 'touchend', 'touchcancel', 'movestart']) map.on(n, cancelHold);
map.on('contextmenu', (e) => { if (!held) choose(pinAt(e.lngLat), false); });

/* ---------- Driving from A to B ---------- */
let route = null, routeStop, stops = [];
const drawRoute = () => {
  if (!ready) return;
  const line = route && route.res && route.res.line;
  map.getSource('route').setData(line ? { type: 'Feature', geometry: line, properties: {} } : { type: 'FeatureCollection', features: [] });
  /* See-through buildings while a route is shown, so they don't hide it. */
  for (const l of ['walls-far', 'walls', 'roofs']) map.setPaintProperty(l, 'fill-extrusion-opacity', line ? 0.35 : 1);
  stops.forEach((m) => m.remove()); stops = [];
  if (route) [['from', 'A'], ['to', 'B']].forEach(([k, letter]) => { const p = route[k]; if (p) stops.push(new maplibregl.Marker({ element: el('div', { className: 'stop', textContent: letter }), anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map)); });
};
const here = () => ({ id: 'me', name: 'My location', cat: 'pin', kind: '', ...me });
const startRoute = (to) => { const old = chosen; chosen = null; if (marker) marker.remove(); marker = null; setDropping(false); route = { from: me ? here() : null, to: to || old || null }; nextPick(); };
const endRoute = (draw = true) => { if (routeStop) routeStop.abort(); route = null; drawRoute(); if (draw) render(); };
const nextPick = () => { route.pick = !route.from ? 'from' : !route.to ? 'to' : null; drawRoute(); render(); if (!route.pick) findRoute(); };
const setStop = (p) => { route[route.pick] = p; route.res = route.err = null; nextPick(); };
const findRoute = async () => {
  if (routeStop) routeStop.abort();
  const mine = route, stop = (routeStop = new AbortController()), timer = setTimeout(() => stop.abort(), 20000), { from, to } = route;
  mine.res = mine.err = null; mine.busy = true; drawRoute(); render();
  try {
    const q = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`, { signal: stop.signal });
    const j = await q.json(); if (routeStop !== stop) return;
    if (j.code === 'Ok' && j.routes[0]) { const o = j.routes[0]; mine.res = { m: o.distance, s: o.duration, line: o.geometry }; } else mine.err = 'There’s no way to drive between these two points. Try moving one closer to a road.';
  } catch { if (routeStop !== stop) return; mine.err = navigator.onLine === false ? 'You’re offline, and driving routes need a connection.' : 'The route service didn’t answer. Wait a moment, then try again.'; }
  clearTimeout(timer); mine.busy = false; if (route !== mine) return;
  drawRoute(); render();
  if (mine.res && mine.res.line.coordinates.length > 1) {
    const b = new maplibregl.LngLatBounds(); mine.res.line.coordinates.forEach((c) => b.extend(c)); [from, to].forEach((p) => b.extend([p.lon, p.lat]));
    const h = $('#map').clientHeight, low = Math.min($('#panel').offsetHeight + 30, h * 0.55);
    map.fitBounds(b, { padding: { top: 150, bottom: low, left: 40, right: 76 }, maxZoom: 16.5, pitch: is3d ? 35 : 0, bearing: 0, duration: still.matches ? 0 : 1500 });
  }
};
const miles = (m) => `${(m / 1609.344).toFixed(m < 16093 ? 1 : 0)} miles (${(m / 1000).toFixed(1)} km)`;
const mins = (t) => { const m = Math.max(1, Math.round(t / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr ${m % 60} min`; };
const drawRoutePanel = (n) => {
  const { from, to, pick } = route;
  const x = el('button', { className: 'close', 'aria-label': 'Close the route', onclick: () => endRoute() }); x.innerHTML = CLOSE;
  n.append(x, el('h1', { textContent: route.res ? miles(route.res.m) : 'Driving distance' }));
  if (route.res) n.append(el('p', { className: 'kind', textContent: `About ${mins(route.res.s)} by car, without traffic` }));
  if (route.busy) n.append(el('p', { className: 'kind', textContent: 'Finding the route…' }));
  if (route.err) n.append(el('p', { className: 'kind', textContent: route.err }), el('p', { className: 'fine', textContent: `In a straight line it’s ${miles(metres(from, to))}.` }));
  const slot = (k, letter, p) => el('button', { className: 'slot', 'aria-pressed': String(pick === k), onclick: () => { route.pick = k; render(); } }, el('b', { textContent: letter }), el('span', { textContent: p ? p.name : pick === k ? 'Tap the map or a place' : 'Choose a point' }), p && el('em', { textContent: 'Change' }));
  n.append(el('div', { className: 'slots' }, slot('from', 'A', from), slot('to', 'B', to)));
  if (pick) n.append(el('p', { className: 'fine', textContent: `Tap any place or spot on the map for ${pick === 'from' ? 'A, the start' : 'B, the end'}. You can also search for it.` }), el('div', { className: 'acts one' }, el('button', { className: 'btn', textContent: 'Use my location', onclick: () => locate(() => { if (route && route.pick) setStop(here()); }) })));
  else {
    const ll = (p) => `${p.lat},${p.lon}`;
    n.append(el('div', { className: 'acts' },
      el('button', { className: 'btn', textContent: 'Swap A and B', onclick: () => { [route.from, route.to] = [to, from]; findRoute(); } }),
      route.err ? el('button', { className: 'btn main', textContent: 'Try again', onclick: findRoute }) : el('a', { className: 'btn main', target: '_blank', rel: 'noopener', href: `https://maps.apple.com/?saddr=${ll(from)}&daddr=${ll(to)}&dirflg=d`, textContent: 'Go in Apple Maps' })),
      el('p', { className: 'fine' }, el('a', { target: '_blank', rel: 'noopener', href: `https://www.google.com/maps/dir/?api=1&origin=${ll(from)}&destination=${ll(to)}&travelmode=driving`, textContent: 'Check live traffic in Google Maps' })));
    if (route.res) n.append(el('p', { className: 'fine' }, 'Route: © OpenStreetMap, FOSSGIS. ', el('a', { target: '_blank', rel: 'noopener', href: 'https://www.openstreetmap.org/fixthemap', textContent: 'Report a map mistake' })));
  }
};
const CLOSE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16"/></svg>';

/* ---------- Screens ---------- */
const SPOTS = [['Castle', -3.1985, 55.9484, 16.4, 25], ['Royal Mile', -3.1905, 55.9497, 17, 75], ['Grassmarket', -3.1962, 55.9474, 16.9, -60], ['New Town', -3.1985, 55.9535, 16, 20], ['Calton Hill', -3.1825, 55.9548, 16.3, -110], ['Arthur’s Seat', -3.1640, 55.9455, 14.7, 140], ['Stockbridge', -3.2090, 55.9583, 16.2, -30], ['Leith Shore', -3.1700, 55.9762, 16.3, 10], ['Portobello', -3.1130, 55.9535, 15.8, 60], ['Queensferry', -3.3960, 55.9905, 15.3, 0]];
const chip = (id, label) => el('button', { className: 'chip', 'aria-pressed': String(filter === id), textContent: label, onclick: () => { filter = id; if (chosen && id !== 'all' && chosen.cat !== id) choose(null); drawPins(); render(); } });
const allChips = () => [chip('all', 'All'), ...Object.entries(CATS).filter(([, c]) => c.label).map(([id, c]) => chip(id, c.label))];
const far = (m) => (m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km');
const row = (p, from) => el('button', { className: 'row', onclick: () => { go('map'); choose(p); } }, el('span', {}, el('b', { textContent: p.name }), el('small', { textContent: [p.kind, p.food].filter(Boolean).join(', ') })), from && el('em', { textContent: far(metres(from, p)) }));
const isSaved = (p) => saved.some((s) => s.id === p.id);
const toggleSave = (p) => { saved = isSaved(p) ? saved.filter((s) => s.id !== p.id) : [p, ...saved]; if (!store.set('saved', saved)) toast('Couldn’t save. Private browsing blocks saving.'); render(); };
const drawPanel = () => {
  const n = $('#panel'); n.textContent = '';
  if (route) return drawRoutePanel(n);
  if (!chosen) {
    n.append(el('div', { className: 'fly' }, el('b', { textContent: 'Fly to' }), ...SPOTS.map(([t, lon, lat, zoom, bearing]) => el('button', { className: 'chip', textContent: t, onclick: () => fly({ center: [lon, lat], zoom, bearing, pitch: is3d ? 66 : 0 }) }))));
    return;
  }
  const p = chosen, facts = el('div', { className: 'facts' });
  if (p.addr) facts.append(el('div', { textContent: p.addr }));
  if (p.hours) facts.append(el('div', { className: 'hours', textContent: 'Hours: ' + p.hours.replace(/;\s*/g, '\n') }));
  if (p.ele) facts.append(el('div', { textContent: p.ele + ' m high' }));
  if (p.chair) facts.append(el('div', { textContent: { yes: 'Wheelchair access', limited: 'Limited wheelchair access', no: 'No wheelchair access' }[p.chair] || '' }));
  if (p.phone) facts.append(el('a', { href: 'tel:' + p.phone.split(';')[0].replace(/[^\d+]/g, ''), textContent: p.phone.split(';')[0] }));
  if (p.stars) facts.prepend(el('div', { textContent: `${p.stars}-star rating` }));
  if (p.cat === 'pin') facts.append(el('div', { textContent: `${p.lat.toFixed(5)}, ${p.lon.toFixed(5)}` }));
  const kind = el('p', { className: 'kind', textContent: [p.kind, p.food].filter(Boolean).join(', ') }); kind.style.color = isDark() ? BRIGHT[p.cat] : CATS[p.cat].color;
  const x = el('button', { className: 'close', 'aria-label': 'Close', onclick: () => choose(null) }); x.innerHTML = CLOSE;
  n.append(x, el('h1', { textContent: p.name }), kind, facts, placeLinks(p), el('div', { className: 'acts three' },
    el('button', { className: 'btn main', textContent: 'Drive', onclick: () => startRoute(p) }),
    el('a', { className: 'btn', href: `https://maps.apple.com/?daddr=${p.lat},${p.lon}&dirflg=w`, target: '_blank', rel: 'noopener', textContent: 'Walk' }),
    el('button', { className: 'btn', 'aria-pressed': String(isSaved(p)), textContent: isSaved(p) ? 'Saved' : 'Save', onclick: () => toggleSave(p) })));
};
/* Links for every place: its own website if one is recorded, otherwise a web search, plus its Google listing. */
const placeLinks = (p) => {
  const enc = encodeURIComponent, spot = p.cat === 'pin' || (p.cat === 'loo' && p.name === 'Public toilets'), list = [];
  if (p.web) list.push(['Website', p.web]); else if (!spot) list.push(['Find website', `https://www.google.com/search?q=${enc(p.name + ' Edinburgh' + (p.cat === 'see' || p.cat === 'view' ? '' : ' ' + p.kind) + ' website')}`]);
  list.push([spot ? 'Google Maps' : 'Google listing', `https://www.google.com/maps/search/?api=1&query=${enc(spot ? `${p.lat},${p.lon}` : `${p.name}, ${p.addr ? p.addr + ', ' : ''}Edinburgh`)}`]);
  if (p.wiki) { const i = p.wiki.indexOf(':'); list.push(['Wikipedia', `https://${p.wiki.slice(0, i)}.wikipedia.org/wiki/${enc(p.wiki.slice(i + 1).replace(/ /g, '_'))}`]); }
  return el('div', { className: 'links' }, ...list.map(([t, href]) => el('a', { href, target: '_blank', rel: 'noopener', textContent: t })));
};
let listMax = 120, listFor = '';
const SCREENS = {
  places(box) {
    const c = map.getCenter(), from = me || { lon: c.lng, lat: c.lat };
    box.append(el('h1', { textContent: query ? `“${query}”` : 'Places' }), el('p', { textContent: me ? 'Closest to you first.' : 'Closest to the middle of the map first.' }), el('div', { id: 'chips2' }, ...allChips()));
    const shownFor = filter + '|' + query; if (listFor !== shownFor) { listFor = shownFor; listMax = 120; }
    if (placesState !== 'ready') { box.append(el('p', { textContent: placesState === 'loading' ? 'Loading Edinburgh’s restaurants, hotels and sights…' : 'Restaurants and sights didn’t load. Check your connection, then try again.' })); if (placesState === 'failed') box.append(el('p', {}, el('button', { className: 'btn main', textContent: 'Try again', onclick: () => { placesState = 'loading'; render(); getPlaces(true); } }))); return; }
    const list = places.filter(matches).map((p) => [metres(from, p), p]).sort((a, b) => a[0] - b[0]);
    if (!list.length) box.append(el('p', { textContent: 'Nothing matches. Try a shorter word, or choose All.' }));
    else box.append(el('p', { className: 'fine', textContent: `${list.length} ${filter === 'all' ? 'places' : filter === 'stay' ? 'places to stay' : CATS[filter].label.toLowerCase()} found` }));
    list.slice(0, listMax).forEach(([, p]) => box.append(row(p, from)));
    if (list.length > listMax) box.append(el('p', {}, el('button', { className: 'btn', textContent: `Show more (${list.length - listMax} left)`, onclick: () => { listMax += 200; render(); } })));
    if (filter === 'stay') box.append(el('p', {}, el('a', { className: 'btn', target: '_blank', rel: 'noopener', href: 'https://www.google.com/maps/search/?api=1&query=hotels%20in%20Edinburgh', textContent: 'Search all hotels on Google Maps' })));
    box.append(el('p', {}, el('button', { className: 'btn', textContent: 'Refresh places', onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'Refreshing…'; const ok = await getPlaces(true); toast(ok ? `Up to date: ${places.length} places.` : 'Couldn’t refresh. Check your connection, then try again.'); render(); } })));
  },
  saved(box) {
    box.append(el('h1', { textContent: 'Saved' }));
    if (!saved.length) box.append(el('p', { textContent: 'Tap a place on the map, then tap Save. It will be listed here.' }));
    saved.forEach((p) => box.append(row(p, me)));
  },
  offline(box) {
    const done = store.get('offline'), full = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    box.append(el('h1', { textContent: 'Use it offline' }), el('p', { textContent: 'Downloads all of Edinburgh and nothing else: streets, 3D buildings, hills, restaurants, hotels and sights. Driving routes and web links still need a connection.' }));
    if (!full) box.append(el('h2', { textContent: 'First, add it to your Home Screen' }), el('ol', {}, el('li', { textContent: 'In Safari, tap the Share button.' }), el('li', { textContent: 'Tap Add to Home Screen, then Add.' }), el('li', { textContent: 'Open Edinburgh from your Home Screen and come back to this tab.' })), el('p', { textContent: 'Do this before downloading. The Home Screen app keeps its own copy, separate from Safari.' }));
    box.append(el('h2', { textContent: done ? 'Edinburgh is downloaded' : 'Download' }));
    if (done) box.append(el('p', { textContent: `Uses about ${done.mb} MB. Saved ${new Date(done.at).toLocaleDateString()}.` }));
    if (dl) box.append(el('progress', { max: dl.total, value: dl.done, id: 'bar', 'aria-label': 'Download progress' }), el('p', { id: 'bartext', textContent: dlText() }));
    else if (!window.caches) box.append(el('p', { textContent: 'This browser can’t store the map. Open the page from its https address in Safari.' }));
    else box.append(el('p', {}, el('button', { className: 'btn main', textContent: done ? 'Update the download' : 'Download Edinburgh', onclick: download })));
    if (done && !dl) box.append(el('p', {}, el('button', { className: 'btn', textContent: 'Remove the download', onclick: async () => { await caches.delete(CACHE); store.set('offline', null); store.set('placesAt', 0); toast('Download removed.'); render(); } })));
    box.append(el('h2', { textContent: 'About the map' }), el('p', { textContent: 'Streets, buildings and places come from OpenStreetMap, which volunteers keep up to date. Where a building’s height isn’t recorded, the app estimates it. Check opening hours before you go.' }));
  }
};
let is3d = true;
const render = () => {
  $('#chips').replaceChildren(...allChips());
  document.querySelectorAll('#tabs button').forEach((b) => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const page = $('#page'), y = page.scrollTop; page.hidden = tab === 'map';
  if (tab === 'map') return drawPanel();
  const box = el('div', { className: 'in' }); SCREENS[tab](box); page.replaceChildren(box); page.scrollTop = y;
};
const go = (t) => { tab = t; $('#toast').hidden = true; $('#page').scrollTop = 0; render(); };
document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => { if (b.dataset.tab === 'map' && tab === 'map') { choose(null); } go(b.dataset.tab); }));
let typing;
$('#q').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(() => { query = e.target.value.trim(); drawPins(); if (!query) render(); }, 200); });
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Enter') { query = e.target.value.trim(); drawPins(); e.target.blur(); if (query) { filter = 'all'; go('places'); } } });
$('#b3d').onclick = () => {
  is3d = !is3d; $('#b3d').textContent = is3d ? '2D' : '3D'; $('#b3d').setAttribute('aria-pressed', String(is3d));
  for (const l of ['walls-far', 'walls', 'roofs']) map.setLayoutProperty(l, 'visibility', is3d ? 'visible' : 'none');
  map.setLayoutProperty('flat', 'visibility', is3d ? 'none' : 'visible');
  map.easeTo({ pitch: is3d ? 60 : 0, duration: still.matches ? 0 : 700 });
};
$('#bnorth').onclick = () => map.easeTo({ bearing: 0, duration: still.matches ? 0 : 500 });
map.on('rotate', () => ($('#bnorth svg').style.transform = `rotate(${-map.getBearing()}deg)`));
let dot;
const locate = (then) => {
  if (!navigator.geolocation) return toast('This browser can’t share your location.');
  navigator.geolocation.getCurrentPosition((g) => {
    me = { lon: g.coords.longitude, lat: g.coords.latitude };
    if (me.lon < BOX.w || me.lon > BOX.e || me.lat < BOX.s || me.lat > BOX.n) { me = null; return toast('You’re outside Edinburgh, so your location isn’t on this map.'); }
    if (!dot) { const d = el('div'); d.style.cssText = 'width:20px;height:20px;border-radius:50%;background:#1f5fa8;border:3px solid #fff;outline:1px solid #16283a'; dot = new maplibregl.Marker({ element: d }); }
    dot.setLngLat([me.lon, me.lat]).addTo(map); then();
  }, () => toast('Location is off. Allow it for Safari Websites in Settings, Privacy, Location Services.'), { enableHighAccuracy: true, timeout: 15000 });
};
$('#bme').onclick = () => locate(() => fly({ center: [me.lon, me.lat], zoom: 16.8 }));
$('#bpin').onclick = () => setDropping(!dropping);
$('#bcar').onclick = () => (route ? endRoute() : startRoute());
$('#bnight').onclick = () => { dark = !isDark(); store.set('dark', dark); applyTheme(); render(); };

/* ---------- Offline download, Edinburgh only ---------- */
let dl = null;
const dlText = () => `${Math.round(dl.done / dl.total * 100)}% done, ${(dl.bytes / 1e6).toFixed(0)} MB. Keep the app open.`;
const tilesIn = (z) => {
  const n = 2 ** z, X = (lon) => Math.floor((lon + 180) / 360 * n), Y = (lat) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n); }, out = [];
  for (let x = X(BOX.w); x <= X(BOX.e); x++) for (let y = Y(BOX.n); y <= Y(BOX.s); y++) out.push(`${z}/${x}/${y}`);
  return out;
};
const download = async () => {
  const keys = [];
  for (let z = 8; z <= 14; z++) keys.push(...tilesIn(z).map((t) => 't/' + t));
  for (let z = 8; z <= 12; z++) keys.push(...tilesIn(z).map((t) => 'h/' + t));
  dl = { total: keys.length + 1, done: 0, bytes: 0 }; render();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  const failed = []; let full = false;
  const tick = () => { dl.done++; const b = $('#bar'); if (b) { b.value = dl.done; $('#bartext').textContent = dlText(); } };
  const run = async (list, last) => { const q = [...list]; await Promise.all([1, 2, 3, 4].map(async () => { while (q.length && !full) { const k = q.shift(); try { dl.bytes += (await load(k, { fresh: true })).byteLength; tick(); } catch (e) { if (e.message === 'full') full = true; else if (last) failed.push(k); else retry.push(k); } } })); };
  const retry = []; await run(keys); if (retry.length && !full) await run(retry, true);
  const okPlaces = await getPlaces(true), mb = Math.max(1, Math.round(dl.bytes / 1e6)); dl = null;
  if (full) toast('Your iPhone is out of space for this app. Free some up, then try again.', 9000);
  else if (failed.length) toast('Part of the map didn’t download. Check your connection, then try again.', 9000);
  else { store.set('offline', { at: Date.now(), mb }); toast(okPlaces ? 'Edinburgh is ready to use offline.' : 'The map is ready offline, but restaurants and sights didn’t update.', 8000); }
  render();
};

applyTheme(); render(); getPlaces();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
