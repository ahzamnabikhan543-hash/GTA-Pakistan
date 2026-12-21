import {
  AbstractMesh,
  Color3,
  Mesh,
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
export type GameWorldBounds = { minX: number; maxX: number; minZ: number; maxZ: number };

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
    { pathArray: [left, right], sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  road.material = roadMaterials[highway] ?? roadMaterials.residential;
  road.isPickable = false;
}

function createBoxBuilding(
  scene: Scene,
  center: Vector3,
  width: number,
  depth: number,
  height: number,
  buildingMaterials: StandardMaterial[],
  index: number,
  rotationY = 0,
  label = 'house'
) {
  const root = new TransformNode(label + '-root-' + index, scene);
  root.position.copyFrom(center);
  root.rotation.y = rotationY;

  const wall = buildingMaterials[index % buildingMaterials.length];
  const body = MeshBuilder.CreateBox(label + '-body-' + index, {
    width, height, depth
  }, scene);
  body.position.y = height / 2;
  body.material = wall;
  body.parent = root;

  const roof = MeshBuilder.CreateBox(label + '-roof-' + index, {
    width: width + .35, height: .25, depth: depth + .35
  }, scene);
  roof.position.y = height + .12;
  roof.material = buildingMaterials[(index + 1) % buildingMaterials.length];
  roof.parent = root;

  // Basic façade details make the shells read as Pakistani houses, not blank blocks.
  const facadeZ = depth / 2 + .035;
  const door = MeshBuilder.CreateBox(label + '-door-' + index, {
    width: .95, height: 2.05, depth: .08
  }, scene);
  door.position.set(0, 1.03, facadeZ);
  door.material = wall;
  door.parent = root;

  const windowMat = material(scene, label + '-window-material-' + index, new Color3(.12,.22,.25));
  for (const side of [-1, 1]) {
    const window = MeshBuilder.CreateBox(label + '-window-' + index + '-' + side, {
      width: 1.45, height: 1.05, depth: .09
    }, scene);
    window.position.set(side * width * .27, Math.min(height - 1.3, 2.65), facadeZ);
    window.material = windowMat;
    window.parent = root;
  }
  return root;
}

function createFootprintBuilding(
  scene: Scene,
  feature: Feature,
  origin: {lat:number;lon:number},
  buildingMaterials: StandardMaterial[],
  index: number
): Vector3 | null {
  if (feature.geometry.type !== 'Polygon') return null;
  const rings = feature.geometry.coordinates as Position[][];
  const ring = rings[0];
  if (!ring || ring.length < 4) return null;

  const points = ring.map(point => toWorld(point, origin));
  const xs = points.map(point => point.x);
  const zs = points.map(point => point.z);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  const width = maxX - minX;
  const depth = maxZ - minZ;
  if (width < 2 || depth < 2 || width > 100 || depth > 100) return null;

  const rawLevels = Number.parseFloat(String(feature.properties['building:levels'] ?? ''));
  const levels = Number.isFinite(rawLevels) && rawLevels > 0 ? Math.min(rawLevels, 10) : 2;
  const height = Number.parseFloat(String(feature.properties.height ?? '')) || levels * 3.1;
  const center = new Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const limitedHeight = Math.min(Math.max(height, 3.2), 32);

  const building = MeshBuilder.CreateBox('osm-building-' + index, {
    width, height: limitedHeight, depth
  }, scene);
  building.position.set(center.x, limitedHeight / 2, center.z);
  building.material = buildingMaterials[index % buildingMaterials.length];
  building.isPickable = false;
  return center;
}

function createMappedBuildingNode(
  scene: Scene,
  feature: Feature,
  origin: {lat:number;lon:number},
  materials: StandardMaterial[],
  index: number,
  existingCenters: Vector3[]
): Vector3 | null {
  if (feature.geometry.type !== 'Point' || !feature.properties.building) return null;
  const coordinate = feature.geometry.coordinates as Position;
  const center = toWorld(coordinate, origin);
  if (existingCenters.some(other => Math.hypot(other.x - center.x, other.z - center.z) < 13)) return null;

  const name = String(feature.properties.name ?? '');
  const levelsTag = Number.parseFloat(String(feature.properties['building:levels'] ?? ''));
  const isLowRiseName = /bungalow|bunglow|cottage|house/i.test(name);
  const levels = Number.isFinite(levelsTag) && levelsTag > 0
    ? Math.min(levelsTag, 10)
    : (isLowRiseName ? 2 : 4);
  const height = Math.min(Math.max(levels * 3, 6), 30);
  const footprint = levels >= 7 ? 20 : (isLowRiseName ? 10 : 13);
  const root = createBoxBuilding(
    scene, center, footprint, footprint * .78, height, materials, index,
    0, 'mapped-building'
  );
  root.metadata = { source: 'OpenStreetMap building node', name };
  return center;
}

function addResidentialStreetFrontage(
  scene: Scene,
  features: Feature[],
  origin: {lat:number;lon:number},
  materials: StandardMaterial[],
  existingCenters: Vector3[]
): number {
  let created = 0;
  const maxGenerated = 150;
  const spacing = 17;
  for (const feature of features) {
    if (created >= maxGenerated || feature.properties.kind !== 'road') continue;
    const highway = String(feature.properties.highway ?? '');
    if (highway !== 'residential' && highway !== 'service') continue;
    if (feature.geometry.type !== 'LineString') continue;

    const coordinates = feature.geometry.coordinates as Position[];
    const points = coordinates.map(point => toWorld(point, origin));
    for (let segment = 0; segment < points.length - 1 && created < maxGenerated; segment++) {
      const a = points[segment], b = points[segment + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 12) continue;
      const tx = dx / length, tz = dz / length;
      const nx = -tz, nz = tx;
      const width = roadWidth(highway);
      const samples = Math.max(1, Math.floor(length / spacing));

      for (let i = 0; i < samples && created < maxGenerated; i++) {
        const t = (i + .5) / samples;
        const roadX = a.x + dx * t;
        const roadZ = a.z + dz * t;
        for (const side of [-1, 1]) {
          if (created >= maxGenerated) break;
          const houseWidth = 8.5 + (created % 3) * .7;
          const houseDepth = 7.5 + (created % 2) * .8;
          const offset = width / 2 + houseDepth / 2 + 2.2;
          const center = new Vector3(
            roadX + nx * side * offset,
            0,
            roadZ + nz * side * offset
          );
          if (existingCenters.some(other => Math.hypot(other.x - center.x, other.z - center.z) < 10.5)) continue;

          const heading = Math.atan2(-nx * side, -nz * side);
          createBoxBuilding(
            scene, center, houseWidth, houseDepth, 5.8 + (created % 3) * .35,
            materials, created, heading, 'procedural-house'
          );
          existingCenters.push(center);
          created++;
        }
      }
    }
  }
  return created;
}

export async function loadBlock17World(
  scene: Scene,
  player: TransformNode,
  placeholderMeshes: AbstractMesh[]
): Promise<{ loaded: boolean; message: string; bounds?: GameWorldBounds }> {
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

  const origin = data.metadata?.spawn ?? { lat: 24.9122875, lon: 67.1202656 };
  const boundaryRing = (boundary.geometry.coordinates as Position[][])[0];
  const boundaryPoints = boundaryRing.map(point => toWorld(point, origin));
  const minX = Math.min(...boundaryPoints.map(point => point.x));
  const maxX = Math.max(...boundaryPoints.map(point => point.x));
  const minZ = Math.min(...boundaryPoints.map(point => point.z));
  const maxZ = Math.max(...boundaryPoints.map(point => point.z));

  // Include nearby streets around the user's Naveed Cottages priority area.
  // Movement is bounded by this larger mapped district envelope, not the old tiny greybox rectangle.
  const bounds: GameWorldBounds = {
    minX: minX - 180,
    maxX: maxX + 180,
    minZ: minZ - 180,
    maxZ: maxZ + 180
  };

  placeholderMeshes.forEach(mesh => mesh.dispose(false, true));

  const ground = MeshBuilder.CreateGround('block17-ground', {
    width: bounds.maxX - bounds.minX,
    height: bounds.maxZ - bounds.minZ,
    subdivisions: 1
  }, scene);
  ground.position.set((bounds.minX + bounds.maxX) / 2, -0.14, (bounds.minZ + bounds.maxZ) / 2);
  ground.material = material(scene, 'block17-ground-material', new Color3(0.50, 0.53, 0.45));
  ground.isPickable = false;

  const boundaryLine = MeshBuilder.CreateLines('block17-boundary-outline', {
    points: [...boundaryPoints, boundaryPoints[0]].map(point => new Vector3(point.x, 0.12, point.z))
  }, scene);
  boundaryLine.color = new Color3(0.79, 0.82, 0.68);
  boundaryLine.isPickable = false;

  const roadBase = material(scene, 'osm-road-material', new Color3(0.17, 0.19, 0.19));
  const roadMaterials: Record<string, StandardMaterial> = {
    primary: roadBase, primary_link: roadBase, secondary: roadBase, tertiary: roadBase,
    residential: roadBase, service: roadBase, living_street: roadBase, unclassified: roadBase,
    footway: material(scene, 'osm-footway-material', new Color3(0.58, 0.57, 0.51)),
    path: material(scene, 'osm-path-material', new Color3(0.58, 0.57, 0.51)),
    pedestrian: material(scene, 'osm-pedestrian-material', new Color3(0.58, 0.57, 0.51)),
    steps: material(scene, 'osm-steps-material', new Color3(0.58, 0.57, 0.51))
  };
  const buildingMaterials = [
    material(scene, 'osm-building-sand', new Color3(.67,.59,.48)),
    material(scene, 'osm-building-grey', new Color3(.55,.57,.54)),
    material(scene, 'osm-building-cream', new Color3(.76,.70,.59)),
    material(scene, 'osm-building-warm', new Color3(.62,.51,.43)),
    material(scene, 'osm-building-green', new Color3(.48,.58,.48))
  ];

  let roadIndex = 0, footprintCount = 0, nodeBuildingCount = 0;
  const knownBuildingCenters: Vector3[] = [];
  for (const feature of data.features) {
    if (feature.properties.kind === 'road') {
      createRoad(scene, feature, origin, roadMaterials, roadIndex++);
    } else if (feature.properties.kind === 'building') {
      const center = createFootprintBuilding(scene, feature, origin, buildingMaterials, footprintCount);
      if (center) {
        knownBuildingCenters.push(center);
        footprintCount++;
      }
    }
  }

  for (const feature of data.features) {
    const center = createMappedBuildingNode(
      scene, feature, origin, buildingMaterials, nodeBuildingCount, knownBuildingCenters
    );
    if (center) {
      knownBuildingCenters.push(center);
      nodeBuildingCount++;
    }
  }

  const generatedHouses = addResidentialStreetFrontage(
    scene, data.features, origin, buildingMaterials, knownBuildingCenters
  );

  // Spawn is the Naveed Cottages reference point stored by the importer.
  player.position.set(0, 0, 0);
  return {
    loaded: true,
    bounds,
    message: `Block 17 loaded: ${roadIndex} road features, ${footprintCount} mapped footprints, ${nodeBuildingCount} mapped building points and ${generatedHouses} placeholder street houses.`
  };
}
