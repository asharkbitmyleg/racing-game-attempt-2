import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import './style.css';

const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing game element: #${id}`);
  return element as T;
};

const bySvgId = <T extends SVGElement>(id: string): T => {
  const element = document.querySelector<T>(`#${id}`);
  if (!element) throw new Error(`Missing SVG game element: #${id}`);
  return element;
};

const canvas = byId<HTMLCanvasElement>('scene');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080c16);
scene.fog = new THREE.FogExp2(0x080c16, 0.0019);

const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 700);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.72, 0.62, 0.83));
composer.addPass(new OutputPass());

const LAPS_TO_WIN = 3;
const TRACK_SAMPLE_COUNT = 448;
const TRACK_SCALE = 1.3;
const clock = new THREE.Clock();

scene.add(new THREE.HemisphereLight(0x8497c2, 0x12141d, 2.0));
const moon = new THREE.DirectionalLight(0xd8e4ff, 2.5);
moon.position.set(-80, 135, 45);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -220;
moon.shadow.camera.right = 220;
moon.shadow.camera.top = 220;
moon.shadow.camera.bottom = -220;
moon.shadow.bias = -0.00015;
scene.add(moon);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(560, 128),
  new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.95, metalness: 0.05 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.35;
ground.receiveShadow = true;
scene.add(ground);

type TrackDefinition = {
  id: string;
  name: string;
  location: string;
  detail: string;
  width: number;
  accent: number;
  centerline: THREE.Vector3[];
};

type TrackRuntime = TrackDefinition & {
  group: THREE.Group;
  curve: THREE.CatmullRomCurve3;
  points: THREE.Vector3[];
  tangents: THREE.Vector3[];
  normals: THREE.Vector3[];
  cumulative: number[];
  length: number;
  mapCenterX: number;
  mapCenterZ: number;
  mapScale: number;
};

const makeRingPoints = (radii: number[]): THREE.Vector3[] =>
  radii.map((radius, index) => {
    const angle = (index / radii.length) * Math.PI * 2;
    return new THREE.Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
  });

const trackDefinitions: TrackDefinition[] = [
  {
    id: 'midnight',
    name: 'MIDNIGHT CIRCUIT',
    location: 'TOKYO / NEON DISTRICT',
    detail: 'FLOWING LOOP · BALANCED LINES',
    width: 50,
    accent: 0x39e9df,
    centerline: makeRingPoints([108, 108, 99, 88, 83, 87, 98, 109, 112, 105, 93, 84, 82, 91, 104, 113]),
  },
  {
    id: 'dockside',
    name: 'DOCKSIDE SPRINT',
    location: 'TOKYO / BAYFRONT PORT',
    detail: 'LONG STRAIGHTS · LATE BRAKING',
    width: 46,
    accent: 0xffa53a,
    centerline: [
      [0, 88], [39, 82], [78, 64], [101, 28], [99, -13], [78, -52],
      [42, -77], [-3, -85], [-48, -73], [-83, -49], [-98, -12], [-88, 34],
      [-55, 69], [-20, 84],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  },
  {
    id: 'spine',
    name: "DRAGON'S SPINE",
    location: 'TOKYO / SHUTO EXPRESSWAY',
    detail: 'TIGHT SECTORS · TECHNICAL APEXES',
    width: 43,
    accent: 0xff4c94,
    centerline: [
      [0, 83], [30, 94], [59, 83], [86, 62], [94, 34], [77, 12],
      [91, -15], [79, -46], [54, -72], [22, -85], [-5, -76],
      [-30, -94], [-59, -79], [-83, -54], [-92, -25], [-70, -5],
      [-88, 22], [-69, 52], [-39, 74],
    ].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  },
];

function buildTrack(definition: TrackDefinition): TrackRuntime {
  const centerline = definition.centerline.map((point) => point.clone().multiplyScalar(TRACK_SCALE));
  const curve = new THREE.CatmullRomCurve3(centerline, true, 'catmullrom', 0.18);
  const points: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  const normals: THREE.Vector3[] = [];
  const cumulative = [0];
  for (let i = 0; i < TRACK_SAMPLE_COUNT; i += 1) {
    const t = i / TRACK_SAMPLE_COUNT;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    points.push(point);
    tangents.push(tangent);
    normals.push(new THREE.Vector3(-tangent.z, 0, tangent.x).normalize());
    if (i > 0) cumulative.push(cumulative[i - 1] + point.distanceTo(points[i - 1]));
  }
  cumulative.push(cumulative[cumulative.length - 1] + points[0].distanceTo(points[points.length - 1]));
  const length = cumulative[TRACK_SAMPLE_COUNT];
  const group = new THREE.Group();
  group.name = definition.name;
  const halfWidth = definition.width / 2;
  const positions = new Float32Array(TRACK_SAMPLE_COUNT * 2 * 3);
  const indices: number[] = [];
  const leftEdge: THREE.Vector3[] = [];
  const rightEdge: THREE.Vector3[] = [];
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < TRACK_SAMPLE_COUNT; i += 1) {
    const left = points[i].clone().addScaledVector(normals[i], halfWidth);
    const right = points[i].clone().addScaledVector(normals[i], -halfWidth);
    left.y = 0.025;
    right.y = 0.025;
    leftEdge.push(left);
    rightEdge.push(right);
    for (const [side, vertex] of [left, right].entries()) {
      const offset = (i * 2 + side) * 3;
      positions[offset] = vertex.x;
      positions[offset + 1] = vertex.y;
      positions[offset + 2] = vertex.z;
      minX = Math.min(minX, vertex.x);
      maxX = Math.max(maxX, vertex.x);
      minZ = Math.min(minZ, vertex.z);
      maxZ = Math.max(maxZ, vertex.z);
    }
    const next = ((i + 1) % TRACK_SAMPLE_COUNT) * 2;
    const current = i * 2;
    indices.push(current, next, current + 1, current + 1, next, next + 1);
  }
  const roadGeometry = new THREE.BufferGeometry();
  roadGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  roadGeometry.setIndex(indices);
  roadGeometry.computeVertexNormals();
  const roadMesh = new THREE.Mesh(
    roadGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x242a34,
      roughness: 0.88,
      metalness: 0.18,
      side: THREE.DoubleSide,
    }),
  );
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = true;
  group.add(roadMesh);

  const edgeMaterial = new THREE.MeshStandardMaterial({
    color: definition.accent,
    emissive: definition.accent,
    emissiveIntensity: 1.8,
    roughness: 0.4,
  });
  for (const edge of [leftEdge, rightEdge]) {
    const edgeCurve = new THREE.CatmullRomCurve3(edge, true, 'catmullrom', 0.02);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(edgeCurve, TRACK_SAMPLE_COUNT, 0.55, 6, true), edgeMaterial));
  }

  const dashCount = Math.max(48, Math.floor(length / 8));
  const dashMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.28, 0.07, 3.3),
    new THREE.MeshStandardMaterial({ color: 0x79828e, emissive: 0x253243, emissiveIntensity: 0.35 }),
    dashCount,
  );
  const dashTransform = new THREE.Object3D();
  for (let i = 0; i < dashCount; i += 1) {
    const index = Math.floor((i / dashCount) * TRACK_SAMPLE_COUNT);
    dashTransform.position.copy(points[index]).setY(0.12);
    dashTransform.rotation.set(0, Math.atan2(tangents[index].x, tangents[index].z), 0);
    dashTransform.updateMatrix();
    dashMesh.setMatrixAt(i, dashTransform.matrix);
  }
  dashMesh.receiveShadow = true;
  group.add(dashMesh);

  const startPoint = points[0];
  const startTangent = tangents[0];
  const startNormal = normals[0];
  const startYaw = Math.atan2(startTangent.x, startTangent.z);
  const finishStripeWidth = definition.width / 14;
  const finishLine = new THREE.Group();
  for (let i = 0; i < 14; i += 1) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(finishStripeWidth, 0.07, 1.35),
      new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xf6f7ff : 0x18202d,
        emissive: i % 2 === 0 ? 0x687381 : 0x080c15,
        emissiveIntensity: 0.2,
      }),
    );
    const offset = (i - 6.5) * finishStripeWidth;
    stripe.position.copy(startPoint).addScaledVector(startNormal, offset).setY(0.16);
    stripe.rotation.y = startYaw;
    finishLine.add(stripe);
  }
  group.add(finishLine);

  const gateMaterial = new THREE.MeshStandardMaterial({
    color: definition.accent,
    emissive: definition.accent,
    emissiveIntensity: 3.2,
    metalness: 0.5,
    roughness: 0.25,
  });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.15, 7, 1.15), gateMaterial);
    post.position.copy(startPoint).addScaledVector(startNormal, side * (halfWidth + 3));
    post.position.y = 3.5;
    post.castShadow = true;
    group.add(post);
  }
  const gateBeam = new THREE.Mesh(new THREE.BoxGeometry(definition.width + 7, 0.85, 1), gateMaterial);
  gateBeam.position.copy(startPoint);
  gateBeam.position.y = 7.1;
  gateBeam.rotation.y = startYaw;
  group.add(gateBeam);

  group.visible = false;
  scene.add(group);
  return {
    ...definition,
    centerline,
    group,
    curve,
    points,
    tangents,
    normals,
    cumulative,
    length,
    mapCenterX: (minX + maxX) / 2,
    mapCenterZ: (minZ + maxZ) / 2,
    mapScale: 172 / Math.max(maxX - minX, maxZ - minZ),
  };
}

const tracks = trackDefinitions.map(buildTrack);
let activeTrack = tracks[0];

const lampPoleMaterial = new THREE.MeshStandardMaterial({ color: 0x303d50, metalness: 0.8, roughness: 0.3 });
const cyanLampMaterial = new THREE.MeshStandardMaterial({ color: 0x71fff1, emissive: 0x1cebd9, emissiveIntensity: 5 });
const pinkLampMaterial = new THREE.MeshStandardMaterial({ color: 0xff6997, emissive: 0xff2368, emissiveIntensity: 4 });
for (let i = 0; i < 36; i += 1) {
  const angle = (i / 36) * Math.PI * 2;
  const x = Math.sin(angle) * 190;
  const z = Math.cos(angle) * 190;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.24, 10, 7), lampPoleMaterial);
  pole.position.set(x, 5, z);
  pole.castShadow = true;
  scene.add(pole);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.28, 0.5), i % 2 === 0 ? cyanLampMaterial : pinkLampMaterial);
  lamp.position.set(x, 10, z);
  scene.add(lamp);
}
for (const [color, position] of [
  [0x2bf7dc, new THREE.Vector3(0, 28, 0)],
  [0xff2475, new THREE.Vector3(-125, 18, 30)],
  [0x2b83ff, new THREE.Vector3(110, 22, -85)],
] as const) {
  const light = new THREE.PointLight(color, 260, 145, 1.8);
  light.position.copy(position);
  scene.add(light);
}

const buildingMaterial = new THREE.MeshStandardMaterial({
  color: 0x101827,
  roughness: 0.72,
  metalness: 0.42,
  emissive: 0x080e19,
  emissiveIntensity: 0.5,
});
const windowGeometry = new THREE.BoxGeometry(0.72, 1.05, 0.1);
const windowMaterial = new THREE.MeshStandardMaterial({
  color: 0x83ffef,
  emissive: 0x35d7cf,
  emissiveIntensity: 2.0,
  roughness: 0.28,
});
const windowMatrices: THREE.Matrix4[] = [];
const windowColors: THREE.Color[] = [];
const buildingSeed = 17;
let randomSeed = buildingSeed;
function seededRandom(): number {
  randomSeed = (randomSeed * 16807) % 2147483647;
  return (randomSeed - 1) / 2147483646;
}

const buildingCount = 34;
for (let i = 0; i < buildingCount; i += 1) {
  const angle = (i / buildingCount) * Math.PI * 2 + (seededRandom() - 0.5) * 0.11;
  const radius = 205 + seededRandom() * 110;
  const width = 16 + seededRandom() * 20;
  const depth = 16 + seededRandom() * 22;
  const height = 28 + seededRandom() * 100;
  const x = Math.sin(angle) * radius;
  const z = Math.cos(angle) * radius;
  const tower = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), buildingMaterial);
  tower.position.set(x, height / 2 - 0.2, z);
  tower.rotation.y = -angle * 0.35;
  tower.castShadow = true;
  tower.receiveShadow = true;
  scene.add(tower);

  const sides = [
    { yaw: 0, columns: Math.max(2, Math.floor(width / 3.6)), offset: depth / 2 + 0.07 },
    { yaw: Math.PI, columns: Math.max(2, Math.floor(width / 3.6)), offset: depth / 2 + 0.07 },
    { yaw: Math.PI / 2, columns: Math.max(2, Math.floor(depth / 3.6)), offset: width / 2 + 0.07 },
    { yaw: -Math.PI / 2, columns: Math.max(2, Math.floor(depth / 3.6)), offset: width / 2 + 0.07 },
  ];
  const floors = Math.floor(height / 5.2);
  for (const side of sides) {
    for (let floor = 1; floor < floors; floor += 1) {
      for (let column = 0; column < side.columns; column += 1) {
        if (seededRandom() < 0.44) continue;
        const horizontal = (column - (side.columns - 1) / 2) * 2.7;
        const localPosition = new THREE.Vector3(
          horizontal,
          floor * 5 + 2.5,
          side.offset,
        ).applyAxisAngle(new THREE.Vector3(0, 1, 0), tower.rotation.y);
        const position = new THREE.Vector3(x, 0, z).add(localPosition);
        const matrixObject = new THREE.Object3D();
        matrixObject.position.set(position.x, localPosition.y, position.z);
        matrixObject.rotation.set(0, side.yaw + tower.rotation.y, 0);
        matrixObject.updateMatrix();
        windowMatrices.push(matrixObject.matrix.clone());
        const tint = seededRandom() > 0.76 ? new THREE.Color(0xff4785) : new THREE.Color(0x69f4e3);
        windowColors.push(tint);
      }
    }
  }
}
const buildingWindows = new THREE.InstancedMesh(windowGeometry, windowMaterial, windowMatrices.length);
for (let i = 0; i < windowMatrices.length; i += 1) {
  buildingWindows.setMatrixAt(i, windowMatrices[i]);
  buildingWindows.setColorAt(i, windowColors[i]);
}
buildingWindows.instanceMatrix.needsUpdate = true;
if (buildingWindows.instanceColor) buildingWindows.instanceColor.needsUpdate = true;
scene.add(buildingWindows);

const starPositions = new Float32Array(1050 * 3);
for (let i = 0; i < 1050; i += 1) {
  const angle = seededRandom() * Math.PI * 2;
  const radius = 320 + seededRandom() * 300;
  starPositions[i * 3] = Math.cos(angle) * radius;
  starPositions[i * 3 + 1] = 100 + seededRandom() * 190;
  starPositions[i * 3 + 2] = Math.sin(angle) * radius;
}
const starsGeometry = new THREE.BufferGeometry();
starsGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
const stars = new THREE.Points(
  starsGeometry,
  new THREE.PointsMaterial({ color: 0x9cadcf, size: 0.85, transparent: true, opacity: 0.7, sizeAttenuation: true }),
);
scene.add(stars);

function material(color: number, metalness = 0.2, roughness = 0.4, emissive = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive, emissiveIntensity: emissive ? 2 : 0 });
}

function makeCar(color: number, accent: number): { root: THREE.Group; wheels: THREE.Mesh[] } {
  const root = new THREE.Group();
  const bodyPaint = new THREE.MeshPhysicalMaterial({
    color,
    metalness: 0.74,
    roughness: 0.24,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
  });
  const dark = material(0x10151e, 0.25, 0.22);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x111f2c, metalness: 0.65, roughness: 0.13, clearcoat: 1 });
  const trim = material(accent, 0.3, 0.26, accent);
  const headlightMat = material(0xb9fff9, 0.1, 0.12, 0x31ffed);
  const tailMat = material(0xff496f, 0.1, 0.15, 0xff1654);

  const addBox = (geometry: THREE.BoxGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const part = new THREE.Mesh(geometry, mat);
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    root.add(part);
    return part;
  };
  addBox(new THREE.BoxGeometry(2.3, 0.66, 4.4), bodyPaint, 0, 0.82, 0);
  addBox(new THREE.BoxGeometry(2.16, 0.28, 1.28), bodyPaint, 0, 1.14, -1.32);
  addBox(new THREE.BoxGeometry(1.84, 0.2, 0.9), bodyPaint, 0, 1.1, 1.56);
  addBox(new THREE.BoxGeometry(1.73, 0.72, 1.92), glass, 0, 1.38, 0.02);
  addBox(new THREE.BoxGeometry(1.62, 0.1, 1.08), bodyPaint, 0, 1.77, -0.04);
  addBox(new THREE.BoxGeometry(2.32, 0.12, 0.12), trim, 0, 0.83, -2.13);
  addBox(new THREE.BoxGeometry(2.25, 0.12, 0.12), trim, 0, 0.84, 2.12);
  addBox(new THREE.BoxGeometry(2.52, 0.12, 0.22), dark, 0, 1.46, 1.95);
  addBox(new THREE.BoxGeometry(0.11, 0.64, 0.12), dark, -0.92, 1.22, 1.9);
  addBox(new THREE.BoxGeometry(0.11, 0.64, 0.12), dark, 0.92, 1.22, 1.9);
  for (const side of [-1, 1]) {
    addBox(new THREE.BoxGeometry(0.64, 0.1, 0.28), headlightMat, side * 0.78, 0.92, -2.17);
    addBox(new THREE.BoxGeometry(0.65, 0.12, 0.2), tailMat, side * 0.75, 0.92, 2.18);
    addBox(new THREE.BoxGeometry(0.09, 0.1, 1.75), trim, side * 1.13, 0.77, 0.1);
  }
  const wheels: THREE.Mesh[] = [];
  for (const x of [-1.12, 1.12]) {
    for (const z of [-1.34, 1.35]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.38, 18), dark);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(x, 0.52, z);
      tire.castShadow = true;
      root.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.4, 12), material(0xa6b6c4, 0.9, 0.2));
      rim.rotation.z = Math.PI / 2;
      rim.position.set(x, 0.52, z);
      root.add(rim);
      wheels.push(tire, rim);
    }
  }
  const underglow = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.06, 2.8),
    new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.52 }),
  );
  underglow.position.set(0, 0.34, 0);
  root.add(underglow);
  const underlight = new THREE.PointLight(accent, 11, 12, 2);
  underlight.position.set(0, 0.5, 0);
  root.add(underlight);
  return { root, wheels };
}

type CarVisual = ReturnType<typeof makeCar>;
type CarModelOption = {
  name: string;
  template?: THREE.Group;
  create?: () => CarVisual;
};

const availableCarModels: CarModelOption[] = [
  { name: 'NEON GT / CYAN', create: () => makeCar(0x18b9bd, 0x33fff0) },
  { name: 'STREET GT / RED', create: () => makeCar(0xf12a61, 0xff2865) },
  { name: 'STREET GT / GOLD', create: () => makeCar(0xf2a527, 0xffc342) },
  { name: 'STREET GT / VIOLET', create: () => makeCar(0x7a5cff, 0x936eff) },
];

function instantiateModel(option: CarModelOption): CarVisual {
  if (option.create) return option.create();
  if (!option.template) throw new Error(`Car model "${option.name}" has no model source.`);
  const root = option.template.clone(true);
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  return { root, wheels: [] };
}

const playerRig = new THREE.Group();
scene.add(playerRig);
let playerModelOption = availableCarModels[0];
let playerVisual = instantiateModel(playerModelOption);
playerRig.add(playerVisual.root);

type TrackPose = {
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
};

function getTrackPose(track: TrackRuntime, distance: number): TrackPose {
  const wrappedDistance = ((distance % track.length) + track.length) % track.length;
  let low = 0;
  let high = TRACK_SAMPLE_COUNT;
  while (low + 1 < high) {
    const middle = Math.floor((low + high) / 2);
    if (track.cumulative[middle] <= wrappedDistance) low = middle;
    else high = middle;
  }
  const segmentLength = track.cumulative[low + 1] - track.cumulative[low];
  const fraction = segmentLength > 0 ? (wrappedDistance - track.cumulative[low]) / segmentLength : 0;
  const next = (low + 1) % TRACK_SAMPLE_COUNT;
  const point = track.points[low].clone().lerp(track.points[next], fraction);
  const tangent = track.tangents[low].clone().lerp(track.tangents[next], fraction).normalize();
  const normal = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
  return { point, tangent, normal };
}

function placeRacer(rig: THREE.Group, distance: number, lane: number): void {
  const pose = getTrackPose(activeTrack, distance);
  rig.position.copy(pose.point).addScaledVector(pose.normal, lane);
  rig.position.y = 0;
  rig.rotation.y = Math.atan2(-pose.tangent.x, -pose.tangent.z);
}

placeRacer(playerRig, 0, 0);

type Rival = {
  rig: THREE.Group;
  visual: CarVisual;
  modelOption: CarModelOption;
  color: number;
  name: string;
  startDistance: number;
  distance: number;
  speed: number;
  baseSpeed: number;
  maxSpeed: number;
  skill: number;
  aggression: number;
  lane: number;
  preferredLane: number;
  targetLane: number;
  decisionTimer: number;
  boostTimer: number;
  boostCooldown: number;
  mistakeTimer: number;
};
const rivals: Rival[] = [];
const rivalSpecs = [
  { name: 'YUKI "GHOST" TANAKA', color: 0xf12a61, accent: 0xff2865, start: -12, speed: 58, skill: 0.9, aggression: 0.78, lane: -10 },
  { name: 'MIKA "SWITCH" ARAI', color: 0xf2a527, accent: 0xffc342, start: -24, speed: 61, skill: 0.84, aggression: 0.96, lane: 0 },
  { name: 'KENJI "REDLINE" SATO', color: 0x7a5cff, accent: 0x936eff, start: -36, speed: 56, skill: 0.75, aggression: 0.7, lane: 10 },
];
for (const spec of rivalSpecs) {
  const modelOption: CarModelOption = {
    name: spec.name,
    create: () => makeCar(spec.color, spec.accent),
  };
  const rivalCar = instantiateModel(modelOption);
  const rig = new THREE.Group();
  rig.add(rivalCar.root);
  placeRacer(rig, spec.start, spec.lane);
  scene.add(rig);
  rivals.push({
    rig,
    visual: rivalCar,
    modelOption,
    color: spec.color,
    name: spec.name,
    startDistance: spec.start,
    distance: 0,
    speed: spec.speed * 0.72,
    baseSpeed: spec.speed,
    maxSpeed: spec.speed + spec.skill * 12,
    skill: spec.skill,
    aggression: spec.aggression,
    lane: spec.lane,
    preferredLane: spec.lane,
    targetLane: spec.lane,
    decisionTimer: 0,
    boostTimer: 0,
    boostCooldown: 2 + Math.random() * 2,
    mistakeTimer: 0,
  });
}
let playerLaneOffset = 0;

function randomizeRivalModels(): void {
  const modelOptions = [...availableCarModels];
  if (modelOptions.length === 0) throw new Error('No car models are available for the rival fleet.');
  for (let i = modelOptions.length - 1; i > 0; i -= 1) {
    const swapIndex = Math.floor(Math.random() * (i + 1));
    [modelOptions[i], modelOptions[swapIndex]] = [modelOptions[swapIndex], modelOptions[i]];
  }
  rivals.forEach((rival, index) => {
    rival.rig.remove(rival.visual.root);
    if (rival.modelOption.create) disposeObject(rival.visual.root);
    const option = modelOptions[index % modelOptions.length];
    rival.modelOption = option;
    rival.visual = instantiateModel(option);
    rival.rig.add(rival.visual.root);
  });
}

const controls = { accelerate: false, brake: false, left: false, right: false, nitro: false, drift: false };
const heldKeys = new Set<string>();
let phase: 'intro' | 'countdown' | 'racing' | 'paused' | 'finished' = 'intro';
let countdown = 3;
let raceTime = 0;
const bestTimes = new Map<string, number>();
let playerSpeed = 0;
let nitro = 100;
let playerProgress = 0;
let previousTrackDistance = 0;
let messageTimer = 0;
let soundOn = true;
let carLoadId = 0;
let cameraMode = 0;
const cameraModes = ['CHASE', 'HOOD', 'OVERHEAD'] as const;
let audioContext: AudioContext | undefined;
let engineOscillator: OscillatorNode | undefined;
let engineGain: GainNode | undefined;
let audioMaster: GainNode | undefined;

const introScreen = byId('intro-screen');
const raceHud = byId('race-hud');
const speedometer = byId('speedometer');
const minimap = bySvgId<SVGCircleElement>('map-player');
const mapPath = bySvgId<SVGPathElement>('track-map-path');
const rivalMapMarkers = [
  bySvgId<SVGCircleElement>('map-rival-one'),
  bySvgId<SVGCircleElement>('map-rival-two'),
  bySvgId<SVGCircleElement>('map-rival-three'),
];
const raceMessage = byId('race-message');
const pauseScreen = byId('pause-screen');
const finishScreen = byId('finish-screen');
const modelStatus = byId('model-status');
const trackSelect = byId<HTMLSelectElement>('track-select');
const trackDetails = byId('track-details');

function mapCoordinates(position: THREE.Vector3): [number, number] {
  return [
    (position.x - activeTrack.mapCenterX) * activeTrack.mapScale,
    -(position.z - activeTrack.mapCenterZ) * activeTrack.mapScale,
  ];
}

function updateMapMarker(marker: SVGCircleElement, position: THREE.Vector3): void {
  const [x, y] = mapCoordinates(position);
  marker.setAttribute('cx', x.toFixed(2));
  marker.setAttribute('cy', y.toFixed(2));
}

function selectTrack(trackId: string): void {
  const selected = tracks.find((track) => track.id === trackId);
  if (!selected) throw new Error(`Unknown track: ${trackId}`);
  activeTrack = selected;
  for (const track of tracks) track.group.visible = track === selected;

  const path = activeTrack.points
    .filter((_, index) => index % 2 === 0)
    .map((point, index) => {
      const [x, y] = mapCoordinates(point);
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(' ');
  mapPath.setAttribute('d', `${path} Z`);
  mapPath.style.stroke = `#${activeTrack.accent.toString(16).padStart(6, '0')}`;
  byId('map-label').textContent = `${activeTrack.name.split(' ')[0]} / ${tracks.indexOf(activeTrack) + 1}`;
  byId('track-location').textContent = activeTrack.location;
  byId('top-track-name').textContent = `${activeTrack.name} · ${activeTrack.location}`;
  trackDetails.textContent = activeTrack.detail;
  trackSelect.value = activeTrack.id;

  playerProgress = 0;
  previousTrackDistance = 0;
  playerLaneOffset = 0;
  playerSpeed = 0;
  placeRacer(playerRig, 0, 0);
  for (const rival of rivals) {
    rival.distance = 0;
    rival.speed = rival.baseSpeed * 0.72;
    rival.lane = rival.preferredLane;
    rival.targetLane = rival.preferredLane;
    rival.decisionTimer = 0;
    rival.boostTimer = 0;
    rival.boostCooldown = 2 + Math.random() * 2;
    rival.mistakeTimer = 0;
  }
  updateRivalPositions();
  updateMapMarker(minimap, playerRig.position);
  rivals.forEach((rival, index) => updateMapMarker(rivalMapMarkers[index], rival.rig.position));
}

function showMessage(title: string, subtitle = ''): void {
  raceMessage.innerHTML = `${title}${subtitle ? `<small>${subtitle}</small>` : ''}`;
  raceMessage.classList.add('visible');
}

function hideMessage(): void {
  raceMessage.classList.remove('visible');
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const wholeSeconds = Math.floor(seconds % 60).toString().padStart(2, '0');
  const milliseconds = Math.floor((seconds % 1) * 1000).toString().padStart(3, '0');
  return `${minutes}:${wholeSeconds}.${milliseconds}`;
}

function initializeAudio(): void {
  if (audioContext) {
    void audioContext.resume();
    return;
  }
  const AudioContextConstructor = window.AudioContext;
  if (!AudioContextConstructor) return;
  audioContext = new AudioContextConstructor();
  engineOscillator = audioContext.createOscillator();
  const filter = audioContext.createBiquadFilter();
  engineGain = audioContext.createGain();
  audioMaster = audioContext.createGain();
  engineOscillator.type = 'sawtooth';
  engineOscillator.frequency.value = 48;
  filter.type = 'lowpass';
  filter.frequency.value = 330;
  engineGain.gain.value = 0.32;
  audioMaster.gain.value = soundOn ? 0.075 : 0;
  engineOscillator.connect(filter);
  filter.connect(engineGain);
  engineGain.connect(audioMaster);
  audioMaster.connect(audioContext.destination);
  engineOscillator.start();
}

function updateSound(): void {
  if (!audioContext || !engineOscillator || !engineGain) return;
  const now = audioContext.currentTime;
  const rpm = 48 + Math.min(Math.abs(playerSpeed), 105) * 2.65 + (controls.nitro ? 28 : 0);
  engineOscillator.frequency.setTargetAtTime(rpm, now, 0.07);
  engineGain.gain.setTargetAtTime(0.12 + Math.min(Math.abs(playerSpeed) / 130, 0.28), now, 0.08);
  audioMaster?.gain.setTargetAtTime(soundOn ? 0.075 : 0, now, 0.08);
}

function updateRivalPositions(): void {
  for (const rival of rivals) {
    placeRacer(rival.rig, rival.startDistance + rival.distance, rival.lane);
  }
}

function positiveGap(from: number, to: number): number {
  let gap = to - from;
  while (gap <= 0) gap += activeTrack.length;
  return gap;
}

function moveToward(value: number, target: number, amount: number): number {
  return value < target ? Math.min(value + amount, target) : Math.max(value - amount, target);
}

function getNearestTrackPoint(position: THREE.Vector3): {
  distance: number;
  lateral: number;
  point: THREE.Vector3;
  normal: THREE.Vector3;
} {
  let bestDistanceSquared = Number.POSITIVE_INFINITY;
  let bestDistance = 0;
  let bestX = 0;
  let bestZ = 0;
  let bestNormalX = 0;
  let bestNormalZ = 0;
  for (let i = 0; i < TRACK_SAMPLE_COUNT; i += 1) {
    const next = (i + 1) % TRACK_SAMPLE_COUNT;
    const start = activeTrack.points[i];
    const end = activeTrack.points[next];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const segmentLengthSquared = dx * dx + dz * dz;
    const fraction = THREE.MathUtils.clamp(
      ((position.x - start.x) * dx + (position.z - start.z) * dz) / segmentLengthSquared,
      0,
      1,
    );
    const x = start.x + dx * fraction;
    const z = start.z + dz * fraction;
    const errorX = position.x - x;
    const errorZ = position.z - z;
    const distanceSquared = errorX * errorX + errorZ * errorZ;
    if (distanceSquared >= bestDistanceSquared) continue;
    const segmentLength = Math.sqrt(segmentLengthSquared);
    bestDistanceSquared = distanceSquared;
    bestDistance = activeTrack.cumulative[i] + segmentLength * fraction;
    bestX = x;
    bestZ = z;
    bestNormalX = -dz / segmentLength;
    bestNormalZ = dx / segmentLength;
  }
  const lateral = (position.x - bestX) * bestNormalX + (position.z - bestZ) * bestNormalZ;
  return {
    distance: bestDistance,
    lateral,
    point: new THREE.Vector3(bestX, 0, bestZ),
    normal: new THREE.Vector3(bestNormalX, 0, bestNormalZ),
  };
}

function updateRivalAI(dt: number): void {
  const laneOptions = [-activeTrack.width * 0.23, 0, activeTrack.width * 0.23];
  for (const rival of rivals) {
    const progress = rival.startDistance + rival.distance;
    let nearestGap = Number.POSITIVE_INFINITY;
    let threatLane = 0;
    let threatSpeed = rival.baseSpeed;

    const competitors = [
      { progress: playerProgress, lane: playerLaneOffset, speed: Math.abs(playerSpeed) },
      ...rivals
        .filter((other) => other !== rival)
        .map((other) => ({
          progress: other.startDistance + other.distance,
          lane: other.lane,
          speed: other.speed,
        })),
    ];
    for (const competitor of competitors) {
      const gap = positiveGap(progress, competitor.progress);
      if (gap < nearestGap) {
        nearestGap = gap;
        threatLane = competitor.lane;
        threatSpeed = competitor.speed;
      }
    }

    rival.decisionTimer -= dt;
    rival.boostCooldown = Math.max(0, rival.boostCooldown - dt);
    if (rival.decisionTimer <= 0) {
      rival.decisionTimer = 0.3 + Math.random() * 0.35;
      const preferredLane = nearestGap < 32 ? threatLane : rival.preferredLane;
      rival.targetLane = laneOptions.reduce((bestLane, lane) => {
        const laneChangeCost = Math.abs(lane - rival.lane) * 0.12;
        const preferenceCost = Math.abs(lane - rival.preferredLane) * 0.35;
        const trafficPenalty = nearestGap < 30 && Math.abs(lane - preferredLane) < 7
          ? nearestGap < 18 ? 28 : 13
          : 0;
        const bestCost = Math.abs(bestLane - rival.lane) * 0.12
          + Math.abs(bestLane - rival.preferredLane) * 0.35
          + (nearestGap < 30 && Math.abs(bestLane - preferredLane) < 7
            ? nearestGap < 18 ? 28 : 13
            : 0);
        return laneChangeCost + preferenceCost + trafficPenalty < bestCost ? lane : bestLane;
      }, laneOptions[0]);
      if (nearestGap > 9 && nearestGap < 42 && rival.boostCooldown === 0 && Math.random() < 0.16 * rival.aggression) {
        rival.boostTimer = 1.35 + Math.random() * 0.8;
        rival.boostCooldown = 5 + Math.random() * 4;
      }
      if (rival.skill < 0.82 && rival.mistakeTimer <= 0 && Math.random() < 0.012 * (1 - rival.skill)) {
        rival.mistakeTimer = 0.55 + Math.random() * 0.55;
      }
    }

    rival.lane = moveToward(rival.lane, rival.targetLane, (7 + rival.aggression * 3) * dt);
    const lookBehind = getTrackPose(activeTrack, progress - 9).tangent;
    const lookAhead = getTrackPose(activeTrack, progress + 9).tangent;
    const turnAngle = Math.acos(THREE.MathUtils.clamp(lookBehind.dot(lookAhead), -1, 1));
    const curvature = turnAngle / 18;
    const cornerSpeed = Math.sqrt((25 + rival.skill * 27) / Math.max(curvature, 0.001));
    const catchUp = THREE.MathUtils.clamp((playerProgress - progress - 12) / 170, 0, 0.07);
    let targetSpeed = Math.min(rival.maxSpeed, rival.baseSpeed * (1 + catchUp), cornerSpeed);

    if (nearestGap < 12 && Math.abs(rival.lane - threatLane) < 5) {
      targetSpeed = Math.min(targetSpeed, threatSpeed * 0.88);
    } else if (nearestGap < 24 && Math.abs(rival.lane - threatLane) < 7) {
      targetSpeed += 2.5;
    }
    if (rival.boostTimer > 0) {
      rival.boostTimer -= dt;
      targetSpeed += 10;
    }
    if (rival.mistakeTimer > 0) {
      rival.mistakeTimer -= dt;
      targetSpeed *= 0.68;
    }
    rival.speed = moveToward(
      rival.speed,
      targetSpeed,
      (targetSpeed < rival.speed ? 76 : 30 + rival.skill * 16) * dt,
    );
    rival.distance += rival.speed * dt;
    for (const wheel of rival.visual.wheels) wheel.rotation.x -= rival.speed * 0.035 * dt;
  }
  updateRivalPositions();
}

function setHudVisibility(visible: boolean): void {
  raceHud.classList.toggle('visible', visible);
  speedometer.classList.toggle('visible', visible);
  document.querySelector('.mini-map')?.classList.toggle('visible', visible);
}

function updateCameraButton(): void {
  const button = byId<HTMLButtonElement>('camera-button');
  button.innerHTML = `◉ <span>${cameraModes[cameraMode]}</span><kbd>C</kbd>`;
  button.setAttribute('aria-label', `Camera view: ${cameraModes[cameraMode]}. Activate to change view.`);
}

function cycleCamera(): void {
  cameraMode = (cameraMode + 1) % cameraModes.length;
  camera.fov = cameraMode === 1 ? 76 : cameraMode === 2 ? 58 : 62;
  camera.updateProjectionMatrix();
  updateCameraButton();
}

function startRace(): void {
  selectTrack(activeTrack.id);
  randomizeRivalModels();
  phase = 'countdown';
  countdown = 3;
  raceTime = 0;
  messageTimer = 0;
  playerSpeed = 0;
  nitro = 100;
  playerProgress = 0;
  previousTrackDistance = 0;
  finishScreen.classList.remove('visible');
  pauseScreen.classList.remove('visible');
  introScreen.classList.add('is-hidden');
  byId('controls-hint').classList.remove('hidden');
  setHudVisibility(true);
  showMessage('3');
  initializeAudio();
}

function pauseRace(): void {
  if (phase === 'racing') {
    phase = 'paused';
    pauseScreen.classList.add('visible');
  } else if (phase === 'paused') {
    phase = 'racing';
    pauseScreen.classList.remove('visible');
  }
}

function returnToGarage(): void {
  phase = 'intro';
  playerSpeed = 0;
  finishScreen.classList.remove('visible');
  pauseScreen.classList.remove('visible');
  introScreen.classList.remove('is-hidden');
  setHudVisibility(false);
  hideMessage();
}

function finishRace(): void {
  phase = 'finished';
  const bestTime = Math.min(bestTimes.get(activeTrack.id) ?? Number.POSITIVE_INFINITY, raceTime);
  bestTimes.set(activeTrack.id, bestTime);
  byId('finish-track-name').textContent = `${activeTrack.name} / RESULTS`;
  byId('finish-title').textContent = 'RACE COMPLETE';
  byId('finish-position').innerHTML = `${getRacePosition().toString().padStart(2, '0')}<span> / 04</span>`;
  byId('finish-time').innerHTML = `${formatTime(raceTime).slice(0, 5)}<span>${formatTime(raceTime).slice(5)}</span>`;
  byId('best-time').textContent = formatTime(bestTime);
  finishScreen.classList.add('visible');
  setHudVisibility(false);
  hideMessage();
}

function getRacePosition(): number {
  const standings = [
    { progress: playerProgress, player: true },
    ...rivals.map((rival) => ({ progress: rival.startDistance + rival.distance, player: false })),
  ].sort((a, b) => b.progress - a.progress);
  return standings.findIndex((entry) => entry.player) + 1;
}

function disposeObject(root: THREE.Object3D): void {
  const textures = new Set<THREE.Texture>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const currentMaterial of materials) {
      for (const value of Object.values(currentMaterial)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
      currentMaterial.dispose();
    }
  });
  for (const texture of textures) texture.dispose();
}

function installCarModel(model: THREE.Group, name: string, status: string): boolean {
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const longestSide = Math.max(size.x, size.y, size.z);
  if (bounds.isEmpty() || longestSide <= 0) {
    disposeObject(model);
    return false;
  }
  const scale = 5.2 / longestSide;
  model.scale.multiplyScalar(scale);
  model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);
  model.traverse((node) => {
    if (node instanceof THREE.Mesh) {
      node.castShadow = true;
      node.receiveShadow = true;
    }
  });
  let uniqueName = name;
  let suffix = 2;
  while (availableCarModels.some((entry) => entry.name === uniqueName)) {
    uniqueName = `${name} #${suffix}`;
    suffix += 1;
  }
  const option: CarModelOption = { name: uniqueName, template: model };
  availableCarModels.push(option);
  playerRig.remove(playerVisual.root);
  if (playerModelOption.create) disposeObject(playerVisual.root);
  playerModelOption = option;
  playerVisual = instantiateModel(option);
  playerRig.add(playerVisual.root);
  randomizeRivalModels();
  modelStatus.textContent = status.replace(name, uniqueName);
  return true;
}

function loadCarModel(file: File): void {
  if (!file.name.toLowerCase().endsWith('.glb')) {
    modelStatus.textContent = 'PLEASE CHOOSE A .GLB MODEL';
    return;
  }
  const loadId = ++carLoadId;
  modelStatus.textContent = `LOADING ${file.name.toUpperCase()}…`;
  const url = URL.createObjectURL(file);
  new GLTFLoader().load(
    url,
    (gltf) => {
      URL.revokeObjectURL(url);
      if (loadId !== carLoadId) {
        disposeObject(gltf.scene);
        return;
      }
      const modelName = file.name.replace(/\.glb$/i, '').toUpperCase();
      if (!installCarModel(gltf.scene, modelName, `LOADED ${modelName} // ADDED TO BOT FLEET`)) {
        modelStatus.textContent = 'THAT MODEL HAS NO VISIBLE GEOMETRY';
      }
    },
    undefined,
    (error) => {
      URL.revokeObjectURL(url);
      console.error('Unable to load the selected car model.', error);
      if (loadId === carLoadId) modelStatus.textContent = 'MODEL LOAD FAILED — TRY A VALID .GLB FILE';
    },
  );
}

function loadFactoryCar(): void {
  const loadId = ++carLoadId;
  const modelPath = '/models/ae86/';
  const materialsLoader = new MTLLoader();
  materialsLoader.setPath(modelPath);
  materialsLoader.load(
    'AE86Trueno.mtl',
    (materials) => {
      if (loadId !== carLoadId) return;
      materials.preload();
      const objectLoader = new OBJLoader();
      objectLoader.setMaterials(materials).setPath(modelPath);
      objectLoader.load(
        'AE86Trueno.obj',
        (model) => {
          if (loadId !== carLoadId) {
            disposeObject(model);
            return;
          }
          if (!installCarModel(model, 'TOYOTA AE86 TRUENO', 'TOYOTA AE86 TRUENO // BOT FLEET READY')) {
            modelStatus.textContent = 'AE86 MODEL HAS NO VISIBLE GEOMETRY';
          }
        },
        undefined,
        (error) => {
          console.error('Unable to load the supplied AE86 model.', error);
          if (loadId === carLoadId) modelStatus.textContent = 'AE86 MODEL LOAD FAILED — USING THE PROCEDURAL CAR';
        },
      );
    },
    undefined,
    (error) => {
      console.error('Unable to load the supplied AE86 materials.', error);
      if (loadId === carLoadId) modelStatus.textContent = 'AE86 MATERIALS FAILED TO LOAD — USING THE PROCEDURAL CAR';
    },
  );
}

function resize(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  composer.setSize(width, height);
}

function updateHud(): void {
  const speed = Math.round(Math.abs(playerSpeed) * 4.1);
  byId('speed-value').textContent = speed.toString().padStart(3, '0');
  byId('speed-line').style.width = `${Math.min(speed / 300, 1) * 100}%`;
  byId('nitro-value').textContent = `${Math.round(nitro)}%`;
  byId('nitro-bar').style.width = `${nitro}%`;
  const lapDistance = activeTrack.length;
  const lap = Math.min(Math.floor(Math.max(playerProgress, 0) / lapDistance) + 1, LAPS_TO_WIN);
  byId('lap-number').textContent = lap.toString().padStart(2, '0');
  byId('lap-progress').style.width = `${((Math.max(playerProgress, 0) % lapDistance) / lapDistance) * 100}%`;
  byId('race-time').innerHTML = `${formatTime(raceTime).slice(0, 5)}<span>${formatTime(raceTime).slice(5)}</span>`;
  const position = getRacePosition();
  byId('position').innerHTML = `${position.toString().padStart(2, '0')}<small> / 04</small>`;
  const ahead = rivals
    .filter((rival) => rival.startDistance + rival.distance > playerProgress)
    .sort((a, b) => a.startDistance + a.distance - (b.startDistance + b.distance))[0];
  byId('position-change').textContent = position === 1
    ? 'LEAD THE PACK'
    : `CHASE ${ahead?.name.split('"')[1] ?? 'THE PACK'}`;
  const bestTime = bestTimes.get(activeTrack.id);
  byId('best-time').textContent = bestTime === undefined ? '--:--.---' : formatTime(bestTime);
  updateMapMarker(minimap, playerRig.position);
  rivals.forEach((rival, index) => {
    updateMapMarker(rivalMapMarkers[index], rival.rig.position);
  });
}

function update(dt: number): void {
  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) hideMessage();
  }
  if (phase === 'countdown') {
    countdown -= dt;
    if (countdown <= 0) {
      phase = 'racing';
      showMessage('GO', 'MAKE YOUR MOVE');
      messageTimer = 0.85;
    } else {
      const number = Math.ceil(countdown);
      if (raceMessage.textContent !== number.toString()) showMessage(number.toString());
    }
    return;
  }
  if (phase !== 'racing') return;

  raceTime += dt;
  const throttle = controls.accelerate ? 1 : 0;
  const boostActive = controls.nitro && nitro > 0 && throttle > 0;
  if (throttle) {
    playerSpeed += (boostActive ? 66 : 42) * dt;
    if (boostActive) nitro = Math.max(0, nitro - 35 * dt);
  } else if (controls.brake) {
    playerSpeed -= 58 * dt;
  } else {
    playerSpeed *= Math.max(0, 1 - dt * 0.42);
    nitro = Math.min(100, nitro + 3.5 * dt);
  }
  const maxSpeed = boostActive ? 104 : 77;
  playerSpeed = THREE.MathUtils.clamp(playerSpeed, -12, maxSpeed);

  const steering = Number(controls.left) - Number(controls.right);
  const turnRate = (0.25 + Math.min(Math.abs(playerSpeed) / 24, 1.45)) * (controls.drift ? 1.3 : 1);
  playerRig.rotation.y += steering * turnRate * dt * (playerSpeed < 0 ? -1 : 1);
  const forward = new THREE.Vector3(-Math.sin(playerRig.rotation.y), 0, -Math.cos(playerRig.rotation.y));
  playerRig.position.addScaledVector(forward, playerSpeed * dt);
  playerRig.position.y = Math.sin(performance.now() * 0.012) * Math.min(Math.abs(playerSpeed) / 1800, 0.035);
  playerVisual.root.rotation.z = THREE.MathUtils.damp(playerVisual.root.rotation.z, -steering * 0.08, 7, dt);
  for (const wheel of playerVisual.wheels) wheel.rotation.x -= playerSpeed * 0.035 * dt;

  const nearest = getNearestTrackPoint(playerRig.position);
  const laneLimit = activeTrack.width / 2 - 2.8;
  if (Math.abs(nearest.lateral) > laneLimit) {
    const constrainedLane = THREE.MathUtils.clamp(nearest.lateral, -laneLimit, laneLimit);
    playerRig.position.copy(nearest.point).addScaledVector(nearest.normal, constrainedLane);
    playerSpeed *= Math.max(0, 1 - dt * 2.8);
  }
  playerLaneOffset = THREE.MathUtils.clamp(nearest.lateral, -laneLimit, laneLimit);
  if (Math.abs(nearest.lateral) > activeTrack.width / 2 - 6) {
    playerSpeed *= Math.max(0, 1 - dt * 1.4);
  }
  let distanceDelta = nearest.distance - previousTrackDistance;
  if (distanceDelta > activeTrack.length / 2) distanceDelta -= activeTrack.length;
  if (distanceDelta < -activeTrack.length / 2) distanceDelta += activeTrack.length;
  playerProgress = Math.max(0, playerProgress + distanceDelta);
  previousTrackDistance = nearest.distance;

  updateRivalAI(dt);
  updateHud();
  updateSound();
  if (playerProgress >= activeTrack.length * LAPS_TO_WIN) finishRace();
}

const cameraLookTarget = new THREE.Vector3();
const cameraDesiredPosition = new THREE.Vector3();
const cameraLocalPosition = new THREE.Vector3();
function renderFrame(): void {
  requestAnimationFrame(renderFrame);
  const dt = Math.min(clock.getDelta(), 0.045);
  update(dt);

  const forward = new THREE.Vector3(-Math.sin(playerRig.rotation.y), 0, -Math.cos(playerRig.rotation.y));
  camera.up.set(0, 1, 0);
  if (cameraMode === 1) {
    cameraDesiredPosition.copy(playerRig.localToWorld(cameraLocalPosition.set(0, 1.75, -1.35)));
    cameraLookTarget.copy(playerRig.localToWorld(cameraLocalPosition.set(0, 1.6, -30)));
  } else if (cameraMode === 2) {
    cameraDesiredPosition.copy(playerRig.position);
    cameraDesiredPosition.y += 58;
    cameraLookTarget.copy(playerRig.position);
    camera.up.copy(forward);
  } else {
    cameraDesiredPosition.copy(playerRig.position).addScaledVector(forward, -18);
    cameraDesiredPosition.y += 10 + Math.min(Math.abs(playerSpeed) * 0.025, 2);
    cameraLookTarget.copy(playerRig.position).addScaledVector(forward, 8);
    cameraLookTarget.y += 1.6;
  }
  camera.position.lerp(cameraDesiredPosition, 1 - Math.exp(-(cameraMode === 1 ? 9 : 3.2) * dt));
  camera.lookAt(cameraLookTarget);
  composer.render();
}

byId<HTMLButtonElement>('start-button').addEventListener('click', startRace);
byId<HTMLButtonElement>('race-again-button').addEventListener('click', startRace);
byId<HTMLButtonElement>('change-track-button').addEventListener('click', returnToGarage);
byId<HTMLButtonElement>('resume-button').addEventListener('click', pauseRace);
trackSelect.addEventListener('change', () => selectTrack(trackSelect.value));
byId<HTMLButtonElement>('camera-button').addEventListener('click', cycleCamera);
byId<HTMLInputElement>('model-input').addEventListener('change', (event) => {
  const file = (event.currentTarget as HTMLInputElement).files?.[0];
  if (file) loadCarModel(file);
});

byId<HTMLButtonElement>('sound-toggle').addEventListener('click', (event) => {
  soundOn = !soundOn;
  const button = event.currentTarget as HTMLButtonElement;
  button.innerHTML = soundOn ? '♫ <span>SOUND ON</span>' : '♫ <span>SOUND OFF</span>';
  button.setAttribute('aria-label', soundOn ? 'Turn sound off' : 'Turn sound on');
  initializeAudio();
  updateSound();
});

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  if (key === 'p' && !event.repeat) pauseRace();
  if (key === 'c' && !event.repeat) cycleCamera();
  heldKeys.add(key);
  controls.accelerate = heldKeys.has('w') || heldKeys.has('arrowup');
  controls.brake = heldKeys.has('s') || heldKeys.has('arrowdown');
  controls.left = heldKeys.has('a') || heldKeys.has('arrowleft');
  controls.right = heldKeys.has('d') || heldKeys.has('arrowright');
  controls.nitro = heldKeys.has('shift');
  controls.drift = heldKeys.has(' ');
});
window.addEventListener('keyup', (event) => {
  heldKeys.delete(event.key.toLowerCase());
  controls.accelerate = heldKeys.has('w') || heldKeys.has('arrowup');
  controls.brake = heldKeys.has('s') || heldKeys.has('arrowdown');
  controls.left = heldKeys.has('a') || heldKeys.has('arrowleft');
  controls.right = heldKeys.has('d') || heldKeys.has('arrowright');
  controls.nitro = heldKeys.has('shift');
  controls.drift = heldKeys.has(' ');
});
window.addEventListener('blur', () => {
  heldKeys.clear();
  for (const key of Object.keys(controls) as Array<keyof typeof controls>) controls[key] = false;
});

for (const button of document.querySelectorAll<HTMLButtonElement>('.touch-controls button')) {
  const control = button.dataset.control as keyof typeof controls;
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    controls[control] = true;
  });
  const release = () => { controls[control] = false; };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}

window.addEventListener('resize', resize);
resize();
selectTrack(activeTrack.id);
updateCameraButton();
updateRivalPositions();
modelStatus.textContent = 'LOADING TOYOTA AE86 TRUENO…';
loadFactoryCar();
renderFrame();
