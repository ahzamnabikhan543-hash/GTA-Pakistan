import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const BLOCK_WAY_ID = 393928540;
const SHORT_PLUS_CODE = 'W46C+W46';
const REFERENCE = { lat: 24.9093, lon: 67.11973 };
const OUTPUT = resolve('public/data/block17.geojson');
const ENDPOINTS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass-api.de/api/interpreter'
];

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function queryOverpass(query, label) {
  let lastError;
  let attempt = 0;

  for (const endpoint of ENDPOINTS) {
    for (let endpointAttempt = 1; endpointAttempt <= 2; endpointAttempt++) {
      try {
        console.log(`Fetching ${label} from ${endpoint} (attempt ${endpointAttempt}/2)...`);
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
            'user-agent': 'GTA-Pakistan-Block17/0.1 (educational game map importer)'
          },
          body: new URLSearchParams({ data: query }),
          signal: AbortSignal.timeout(120000)
        });
        const body = await response.text();
        const trimmed = body.trim();

        if (!response.ok) {
          const error = new Error(`HTTP ${response.status}: ${trimmed.slice(0, 240)}`);
          error.retryAfter = response.headers.get('retry-after');
          throw error;
        }
        if (trimmed.startsWith('<') || trimmed.startsWith('<!DOCTYPE')) {
          const error = new Error(`Server returned HTML/XML instead of JSON (likely busy or proxy error): ${trimmed.slice(0, 180)}`);
          error.retryAfter = response.headers.get('retry-after');
          throw error;
        }

        const json = JSON.parse(trimmed);
        if (!Array.isArray(json.elements)) {
          throw new Error('Overpass response did not contain an elements array.');
        }
        return json.elements;
      } catch (error) {
        lastError = error;
        const message = String(error?.message ?? error);
        const retryAfterRaw = error?.retryAfter;
        const retryAfterSeconds = retryAfterRaw && /^\\d+$/.test(retryAfterRaw)
          ? Number(retryAfterRaw)
          : 0;
        const waitMs = Math.min(
          retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 2500 * (2 ** attempt),
          15000
        );
        console.warn(`Overpass request failed at ${endpoint}: ${message}`);

        if (endpointAttempt < 2 || endpoint !== ENDPOINTS.at(-1)) {
          console.log(`Waiting ${Math.ceil(waitMs / 1000)}s before retry/failover...`);
          await sleep(waitMs);
        }
        attempt++;
      }
    }
  }
  throw new Error(`Unable to fetch ${label} after retrying all Overpass mirrors. Last error: ${lastError?.message ?? 'unknown'}. Your previous saved map file has not been overwritten.`);
}

function insidePolygon(point, polygon) {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects = ((yi > y) !== (yj > y)) &&
      (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-12) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}

// Recover this short Open Location Code near the known Block 17 reference.
// This is only used as a spawn fallback; a mapped Naveed feature takes priority.
function decodeNaveedPlusCode() {
  const alphabet = '23456789CFGHJMPQRVWX';
  const full = '7JP9W46CW46';
  const pairRes = [20, 1, 0.05, 0.0025, 0.000125];
  let lat = -90, lon = -180;
  for (let i = 0; i < 5; i++) {
    lat += alphabet.indexOf(full[i * 2]) * pairRes[i];
    lon += alphabet.indexOf(full[i * 2 + 1]) * pairRes[i];
  }
  let latRes = pairRes[4], lonRes = pairRes[4];
  for (const ch of full.slice(10)) {
    const index = alphabet.indexOf(ch);
    latRes /= 5; lonRes /= 4;
    lat += Math.floor(index / 4) * latRes;
    lon += (index % 4) * lonRes;
  }
  return { lat: lat + latRes / 2, lon: lon + lonRes / 2, source: SHORT_PLUS_CODE };
}

const boundaryQuery = `[out:json][timeout:60];way(${BLOCK_WAY_ID});out geom;`;
const boundaryElements = await queryOverpass(boundaryQuery, 'Block 17 neighbourhood boundary');
const boundaryWay = boundaryElements.find(element => element.type === 'way' && element.id === BLOCK_WAY_ID);
if (!boundaryWay?.geometry || boundaryWay.geometry.length < 4) {
  throw new Error(`OSM way ${BLOCK_WAY_ID} returned no closed boundary geometry.`);
}
const ring = boundaryWay.geometry.map(point => [point.lon, point.lat]);
if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ring.push([...ring[0]]);

const allLons = ring.map(point => point[0]);
const allLats = ring.map(point => point[1]);
// Include a modest surrounding buffer so the Naveed Cottages priority area is
// included even though the current OSM neighbourhood polygon is drawn too tightly.
const south = Math.min(...allLats) - 0.0015;
const west = Math.min(...allLons) - 0.0015;
const north = Math.max(...allLats) + 0.0015;
const east = Math.max(...allLons) + 0.0015;
const bbox = `${south},${west},${north},${east}`;
const detailQuery = `[out:json][timeout:120];
(
  way(${bbox})[highway];
  way(${bbox})[building];
  way(${bbox})[name];
  node(${bbox})[building];
  node(${bbox})[name];
  node(${bbox})[amenity];
  node(${bbox})[shop];
  node(${bbox})[highway];
);
out body geom;`;
const elements = await queryOverpass(detailQuery, 'Block 17 roads, buildings and named places');

const features = [{
  type: 'Feature',
  properties: { kind: 'block-boundary', name: 'Gulistan-e-Johar Block 17', osm_way_id: BLOCK_WAY_ID },
  geometry: { type: 'Polygon', coordinates: [ring] }
}];

for (const element of elements) {
  const tags = element.tags ?? {};
  const properties = { ...tags, osm_type: element.type, osm_id: element.id };
  if (element.type === 'node' && Number.isFinite(element.lat) && Number.isFinite(element.lon)) {
    features.push({
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: [element.lon, element.lat] }
    });
    continue;
  }
  if (element.type !== 'way' || !Array.isArray(element.geometry) || element.geometry.length < 2) continue;
  const coordinates = element.geometry.map(point => [point.lon, point.lat]);
  const closed = coordinates.length >= 4 &&
    coordinates[0][0] === coordinates.at(-1)[0] &&
    coordinates[0][1] === coordinates.at(-1)[1];
  const isBuilding = Boolean(tags.building) && closed;
  const isNamedArea = Boolean(tags.name) && closed && !tags.highway;
  if (isBuilding || isNamedArea) {
    features.push({
      type: 'Feature',
      properties: { ...properties, kind: isBuilding ? 'building' : 'named-area' },
      geometry: { type: 'Polygon', coordinates: [coordinates] }
    });
  } else if (tags.highway) {
    features.push({
      type: 'Feature',
      properties: { ...properties, kind: 'road' },
      geometry: { type: 'LineString', coordinates }
    });
  } else if (tags.name) {
    features.push({
      type: 'Feature',
      properties: { ...properties, kind: 'named-line' },
      geometry: { type: 'LineString', coordinates }
    });
  }
}

const naveed = elements.find(element =>
  /naveed/i.test(element.tags?.name ?? '') &&
  (Number.isFinite(element.lat) || Array.isArray(element.geometry))
);
let spawn = decodeNaveedPlusCode();
if (naveed?.type === 'node') {
  spawn = { lat: naveed.lat, lon: naveed.lon, source: 'OpenStreetMap feature: ' + naveed.tags.name };
} else if (naveed?.geometry?.length) {
  const points = naveed.geometry;
  spawn = {
    lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length,
    lon: points.reduce((sum, p) => sum + p.lon, 0) / points.length,
    source: 'OpenStreetMap feature: ' + naveed.tags.name
  };
}
// Keep the Naveed Cottages reference even when it falls just outside the current OSM boundary polygon.

const output = {
  type: 'FeatureCollection',
  metadata: {
    area: 'Gulistan-e-Johar Block 17, Karachi, Pakistan',
    boundary: { source: 'OpenStreetMap', type: 'way', id: BLOCK_WAY_ID },
    attribution: '© OpenStreetMap contributors',
    license: 'Open Database Licence (ODbL) 1.0',
    generatedAt: new Date().toISOString(),
    featureCounts: {
      roads: features.filter(feature => feature.properties.kind === 'road').length,
      buildings: features.filter(feature => feature.properties.kind === 'building').length,
      points: features.filter(feature => feature.geometry.type === 'Point').length
    },
    naveedReference: SHORT_PLUS_CODE,
    spawn
  },
  features
};

await mkdir(dirname(OUTPUT), { recursive: true });
await writeFile(OUTPUT, JSON.stringify(output));
console.log('Block 17 map data saved to ' + OUTPUT);
console.log(output.metadata.featureCounts);
console.log('Spawn source: ' + spawn.source);
console.log('OSM attribution: ' + output.metadata.attribution + ' · ' + output.metadata.license);
