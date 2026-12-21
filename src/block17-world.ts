import {
  AbstractMesh,
  Color3,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3
} from '@babylonjs/core';

type Position = [number, number];
type Feature = {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: 'Polygon' | 'LineString' | 'Point';
    coordinates: Position[] | Position[][] | Position;
  };
};
type Block17Data = {
  type: 'FeatureCollection';
  metadata: {
    area: string;
    attribution: string;
    license: string;
    featureCounts: { roads: number; buildings: number; points: number };
    spawn: { lat: number; lon: number; source: string };
  };
  features: Feature[];
};

const REFERENCE_LAT = 24.9093;

function toWorld([lon, lat]: Position, origin: {lat:number;lon:number}): Vector3 {
  const metresPerDegreeLat = 111320;
  const metresPerDegreeLon = 111320 * Math.cos(origin.lat * Math.PI / 180);
  return new Vector3(
    (lon - origin.lon) * metresPerDegreeLon,
    0,
    (origin.lat - lat) * metresPerDegreeLat
  );
}

function material(scene: Scene, name: string, color: Color3): StandardMaterial {
  const value = new StandardMaterial(name, scene);
  value.diffuseColor = color;
  value.specularColor = Color3.Black();
  return value;
}

function roadWidth(highway: unknown): number {
  switch (String(highway ?? '')) {
    case 'motorway':
    case 'trunk':
    case 'primary': return 9;
    case 'secondary': return 7.5;
    case 'tertiary': return 6.2;
    case 'residential': return 5.2;
    case 'service': return 3.8;
    case 'living_street': return 4.5;
    case 'footway':
    case 'path':
    case 'pedestrian': return 1.7;
    case 'unclassified': return 4.5;
    default: return 4;
  }
}

function createRoad(
  scene: Scene,
  feature: Feature,
  origin: {lat:number;lon:number},
  roadMaterials: Record<string, StandardMaterial>,
  index: number
) {
  if (feature.geometry.type !== 'LineString') return;
  const coordinates = feature.geometry.coordinates as Position[];
  if (coordinates.length < 2) return;
  const points = coordinates.map(point => toWorld(point, origin));
  const highway = String(feature.properties.highway ?? 'residential');
  const width = Number.parseFloat(String(feature.properties.width ?? '')) || roadWidth(highway);
  const left: Vector3[] = [];
  const right: Vector3[] = [];

  for (let i = 0; i < points.length; i++) {
    const previous = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    const point = points[i];
    left.push(new Vector3(point.x + nx * width / 2, 0.015, point.z + nz * width / 2));
    right.push(new Vector3(point.x - nx * width / 2, 0.015, point.z - nz * width / 2));
  }

  const road = MeshBuilder.CreateRibbon(
    'osm-road-' + index,
    { pathArray: [left, right], sideOrientation: MeshBuilder.Mesh ? 2 : 2 },
    scene
  );
  road.material = roadMaterials[highway] ?? roadMaterials.residential;
  road.isPickable = false;
}

function createBuilding(
  scene: Scene,
  feature: Feature,
  origin: {lat:number;lon:number},
  buildingMaterials: StandardMaterial[],
  index: number
) {
  if (feature.geometry.type !== 'Polygon') return;
  const rings = feature.geometry.coordinates as Position[][];
  const ring = rings[0];
  if (!ring || ring.length < 4) return;

  const points = ring.map(point => toWorld(point, origin));
  const xs = points.map(point => point.x);
  const zs = points.map(point => point.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const width = maxX - minX;
  const depth = maxZ - minZ;
  if (width < 1 || depth < 1 || width > 100 || depth > 100) return;

  const rawLevels = Number.parseFloat(String(feature.properties['building:levels'] ?? ''));
  const levels = Number.isFinite(rawLevels) && rawLevels > 0 ? Math.min(rawLevels, 10) : 2;
  const height = Number.parseFloat(String(feature.properties.height ?? '')) || levels * 3.1;
  const building = MeshBuilder.CreateBox('osm-building-' + index, {
    width, height: Math.min(Math.max(height, 3), 32), depth
  }, scene);
  building.position.set((minX + maxX) / 2, Math.min(Math.max(height, 3), 32) / 2, (minZ + maxZ) / 2);
  building.material = buildingMaterials[index % buildingMaterials.length];
  building.isPickable = false;
}

export async function loadBlock17World(
  scene: Scene,
  player: TransformNode,
  placeholderMeshes: AbstractMesh[]
): Promise<{ loaded: boolean; message: string }> {
  let data: Block17Data;
  try {
    const response = await fetch('/data/block17.geojson', { cache: 'no-store' });
    if (!response.ok) {
      return { loaded: false, message: 'Greybox map active — run npm run map:import to load Block 17 mapping.' };
    }
    data = await response.json() as Block17Data;
  } catch {
    return { loaded: false, message: 'Greybox map active — Block 17 map data has not been imported yet.' };
  }

  const boundary = data.features.find(feature => feature.properties.kind === 'block-boundary');
  if (!boundary || boundary.geometry.type !== 'Polygon') {
    return { loaded: false, message: 'Map data is missing the Block 17 boundary; greybox remains active.' };
  }

  const origin = data.metadata?.spawn ?? { lat: REFERENCE_LAT, lon: 67.11973 };
  const boundaryRing = (boundary.geometry.coordinates as Position[][])[0];
  const boundaryPoints = boundaryRing.map(point => toWorld(point, origin));
  const minX = Math.min(...boundaryPoints.map(point => point.x));
  const maxX = Math.max(...boundaryPoints.map(point => point.x));
  const minZ = Math.min(...boundaryPoints.map(point => point.z));
  const maxZ = Math.max(...boundaryPoints.map(point => point.z));

  placeholderMeshes.forEach(mesh => mesh.dispose(false, true));

  const ground = MeshBuilder.CreateGround('block17-ground', {
    width: Math.max(maxX - minX + 40, 100),
    height: Math.max(maxZ - minZ + 40, 100),
    subdivisions: 1
  }, scene);
  ground.position.set((minX + maxX) / 2, -0.14, (minZ + maxZ) / 2);
  ground.material = material(scene, 'block17-ground-material', new Color3(0.50, 0.53, 0.45));
  ground.isPickable = false;

  const boundaryLine = MeshBuilder.CreateLines('block17-boundary-outline', {
    points: [...boundaryPoints, boundaryPoints[0]].map(point => new Vector3(point.x, 0.12, point.z))
  }, scene);
  boundaryLine.color = new Color3(0.79, 0.82, 0.68);
  boundaryLine.isPickable = false;

  const roadBase = material(scene, 'osm-road-material', new Color3(0.17, 0.19, 0.19));
  const roadMaterials: Record<string, StandardMaterial> = {
    primary: roadBase, secondary: roadBase, tertiary: roadBase, residential: roadBase,
    service: roadBase, living_street: roadBase, unclassified: roadBase,
    footway: material(scene, 'osm-footway-material', new Color3(0.58, 0.57, 0.51)),
    path: material(scene, 'osm-path-material', new Color3(0.58, 0.57, 0.51)),
    pedestrian: material(scene, 'osm-pedestrian-material', new Color3(0.58, 0.57, 0.51))
  };
  const buildingMaterials = [
    material(scene, 'osm-building-sand', new Color3(.67,.59,.48)),
    material(scene, 'osm-building-grey', new Color3(.55,.57,.54)),
    material(scene, 'osm-building-cream', new Color3(.76,.70,.59)),
    material(scene, 'osm-building-warm', new Color3(.62,.51,.43))
  ];

  let roadIndex = 0, buildingIndex = 0;
  for (const feature of data.features) {
    if (feature.properties.kind === 'road') {
      createRoad(scene, feature, origin, roadMaterials, roadIndex++);
    } else if (feature.properties.kind === 'building') {
      createBuilding(scene, feature, origin, buildingMaterials, buildingIndex++);
    }
  }

  // Spawn near Naveed Cottages when the importer can resolve it inside the mapped boundary.
  player.position.set(0, 0, 0);
  return {
    loaded: true,
    message: `Block 17 map loaded: ${roadIndex} mapped road segments, ${buildingIndex} building footprints. Spawn reference: ${origin.source ?? 'Block 17 centre'}.`
  };
}
