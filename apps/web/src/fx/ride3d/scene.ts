import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  BackSide,
  CylinderGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { PIPELINE_STOPS } from "../coaster";
import { buildRideTrack, frameAt, newFrame, rideSchedule, seeded, type RideTrack, type TrackFrame } from "./track";

/**
 * The 3D KAIRO coaster: a first-person ride through a city of code, drawn
 * with three.js. The towers are giant source files (their windows are lines
 * of highlighted code), the track has rails, a spine, ties and supports, and
 * each of the seven stations has a gate with a comic sign. The camera sits
 * in the front cart (its nose is in view), leans into the banked turns,
 * turns upside down through the loop and widens its view with speed.
 *
 * Cheap by design, as it shares the page with everything else: about twenty
 * draw calls, unlit flat colours with ink edges (comic style, no lights or
 * shadows), all the static geometry merged once, textures drawn on small
 * canvases. The page draws a frame only when the ride moves (ride3d/
 * CoasterRide3D.tsx); this module never starts a loop of its own.
 */

export type RideTheme = "dark" | "light";
type Tone = (typeof PIPELINE_STOPS)[number]["tone"];

interface Palette {
  /** The horizon (also the fog) and the top of the sky. */
  sky: string;
  zenith: string;
  stars: boolean;
  fog: [near: number, far: number];
  facade: string;
  code: string[];
  dim: string;
  edge: string;
  rail: string;
  spine: string;
  tie: string;
  support: string;
  ground: string;
  grid: string;
  cart: string;
  ink: string;
  platform: string;
  ring: string;
  particles: string[];
  additive: boolean;
  tones: Record<Tone, string>;
}

const PALETTES: Record<RideTheme, Palette> = {
  dark: {
    sky: "#07120d",
    zenith: "#010302",
    stars: true,
    fog: [24, 235],
    facade: "#0b120e",
    code: ["#22c55e", "#22d3ee", "#f59e0b", "#a78bfa", "#4ade80", "#e8e8e8"],
    dim: "#1c2a22",
    edge: "#2d4a3a",
    rail: "#cfd9d3",
    spine: "#22c55e",
    tie: "#18211c",
    support: "#22302a",
    ground: "#050907",
    grid: "#10221a",
    cart: "#22c55e",
    ink: "#0b1510",
    platform: "#121b16",
    ring: "#22c55e",
    particles: ["#22c55e", "#22d3ee", "#f59e0b"],
    additive: true,
    tones: { info: "#3b82f6", warn: "#f59e0b", danger: "#dc2626", ai: "#22d3ee", brand: "#22c55e" },
  },
  light: {
    sky: "#e7efe9",
    zenith: "#bfe0d0",
    stars: false,
    fog: [26, 245],
    facade: "#ffffff",
    code: ["#137a3a", "#0b7185", "#a14e07", "#6d28d9", "#16a34a", "#435049"],
    dim: "#d4ddd7",
    edge: "#0b1510",
    rail: "#0b1510",
    spine: "#16a34a",
    tie: "#5f6b64",
    support: "#435049",
    ground: "#f1f5f2",
    grid: "#cfdad3",
    cart: "#22c55e",
    ink: "#0b1510",
    platform: "#dfe7e2",
    ring: "#0b1510",
    particles: ["#137a3a", "#0b7185", "#a14e07"],
    additive: false,
    tones: { info: "#2563eb", warn: "#f59e0b", danger: "#dc2626", ai: "#06b6d4", brand: "#22c55e" },
  },
};

/** Rows of the sign atlas: the seven stops, then the extra signs. */
const SIGNS: { label: string; word: string; tone: Tone | "ink" | "accent"; number?: string }[] = [
  ...PIPELINE_STOPS.map((s, i) => ({ label: s.key, word: s.word, tone: s.tone, number: String(i + 1).padStart(2, "0") })),
  { label: "ALL ABOARD!", word: "", tone: "accent" },
  { label: "SANDBOX", word: "NO NETWORK", tone: "ink" },
  { label: "RUN VERIFIED", word: "✓", tone: "brand" },
];
const SIGN_W = 512;
const SIGN_H = 128;
const FONT = 'Bangers, Impact, "Arial Black", sans-serif';

/**
 * Where the gates stand: the first one ahead of the CODE station, in view
 * while the ride waits to start; the others just before their station, so
 * the cart rolls under the sign as it arrives and the view ahead stays open.
 */
const GATE_AHEAD = 12;
const GATE_BEHIND = 3;
const EYE = 1.75;
const BASE_FOV = 68;

export interface RideScene {
  track: RideTrack;
  /** Scroll progress (0..1) → arc length, and the leg of the ride with its progress. */
  schedule(t: number): { s: number; leg: number; p: number };
  /** Draw the view from arc length `s`; `speed` (units per second) widens the view and shakes the cart a little. */
  draw(s: number, speed: number, time: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
  setTheme(theme: RideTheme): void;
  /** What the last frame cost the GPU: draw calls and triangles. */
  stats(): { calls: number; triangles: number };
  dispose(): void;
}

export interface RideSceneOptions {
  theme: RideTheme;
  /** A small screen: fewer towers and particles, a wider view. */
  narrow: boolean;
}

/** Throws when WebGL is not available; the page then shows the ride's captions without it. */
export async function createRideScene(canvas: HTMLCanvasElement, options: RideSceneOptions): Promise<RideScene> {
  try {
    await document.fonts?.load(`64px ${FONT}`);
  } catch {
    // The signs fall back to Impact.
  }
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: "default" });
  renderer.outputColorSpace = SRGBColorSpace;
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const track = buildRideTrack();
  const schedule = rideSchedule(track);
  const rand = seeded(20261222);
  const scene = new Scene();
  scene.fog = new Fog(0x000000, 20, 200);
  const camera = new PerspectiveCamera(BASE_FOV, 1, 0.1, 320);
  scene.add(camera);

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x);
    return x;
  };
  const canvasTexture = (width: number, height: number, repeat = false) => {
    const el = document.createElement("canvas");
    el.width = width;
    el.height = height;
    const texture = keep(new CanvasTexture(el));
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = maxAniso;
    if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
    return { el, g: el.getContext("2d")!, texture };
  };

  // ------------------------------------------------------------ textures
  const facade = canvasTexture(256, 256, true);
  const ground = canvasTexture(128, 128, true);
  const atlas = canvasTexture(SIGN_W, SIGN_H * SIGNS.length);
  const screen = canvasTexture(256, 128);

  const drawFacade = (p: Palette) => {
    const { g } = facade;
    const r = seeded(4);
    g.fillStyle = p.facade;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = p.dim;
    for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 2, 256); // mullions
    for (let row = 0; row < 21; row++) {
      const y = row * 12 + 4;
      g.fillStyle = p.dim;
      g.fillRect(9, y, 8, 4); // the line number
      if (r() < 0.2) continue; // an empty line
      let x = 25 + Math.floor(r() * 4) * 11; // indentation
      const words = 1 + Math.floor(r() * 4);
      for (let w = 0; w < words; w++) {
        const len = 8 + r() * 40;
        if (x + len > 246) break;
        g.fillStyle = p.code[Math.floor(r() * p.code.length)];
        g.fillRect(x, y, len, 4);
        x += len + 7;
      }
    }
    facade.texture.needsUpdate = true;
  };
  const drawGround = (p: Palette) => {
    const { g } = ground;
    g.fillStyle = p.ground;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = p.grid;
    g.fillRect(0, 0, 128, 2);
    g.fillRect(0, 0, 2, 128);
    g.fillRect(0, 63, 128, 1);
    g.fillRect(63, 0, 1, 128);
    ground.texture.needsUpdate = true;
  };
  const drawSigns = (p: Palette) => {
    const { g } = atlas;
    SIGNS.forEach((sign, row) => {
      const y = row * SIGN_H;
      const fill = sign.tone === "ink" ? p.ink : sign.tone === "accent" ? "#f59e0b" : p.tones[sign.tone];
      g.fillStyle = "#0b1510";
      g.fillRect(0, y, SIGN_W, SIGN_H);
      g.fillStyle = fill;
      g.fillRect(7, y + 7, SIGN_W - 14, SIGN_H - 14);
      // Halftone dots in the lower right corner, like printed shading.
      g.fillStyle = "rgba(11, 21, 16, 0.22)";
      for (let dy = 0; dy < SIGN_H - 20; dy += 9) {
        for (let dx = 0; dx < 200; dx += 9) {
          const k = (dx / 200) * (dy / (SIGN_H - 20));
          if (k < 0.12) continue;
          g.beginPath();
          g.arc(SIGN_W - 16 - dx, y + SIGN_H - 14 - dy, 1.1 + k * 1.6, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.lineJoin = "round";
      g.textBaseline = "middle";
      let x = 24;
      if (sign.number) {
        g.fillStyle = "#0b1510";
        g.beginPath();
        g.arc(x + 26, y + SIGN_H / 2, 26, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = "#ffffff";
        g.font = `34px ${FONT}`;
        g.textAlign = "center";
        g.fillText(sign.number, x + 26, y + SIGN_H / 2 + 2);
        x += 70;
      }
      g.textAlign = "left";
      g.font = `${sign.word ? 66 : 74}px ${FONT}`;
      g.lineWidth = 10;
      g.strokeStyle = "#0b1510";
      g.strokeText(sign.label, x, y + SIGN_H / 2 + 3);
      g.fillStyle = sign.tone === "ink" ? "#22c55e" : "#ffffff";
      g.fillText(sign.label, x, y + SIGN_H / 2 + 3);
      if (sign.word) {
        g.font = `30px ${FONT}`;
        g.textAlign = "right";
        const w = g.measureText(sign.word).width + 22;
        g.save();
        g.translate(SIGN_W - 22 - w / 2, y + SIGN_H / 2);
        g.rotate(-0.08);
        g.fillStyle = "#fde047";
        g.fillRect(-w / 2, -21, w, 42);
        g.lineWidth = 4;
        g.strokeRect(-w / 2, -21, w, 42);
        g.fillStyle = "#0b1510";
        g.textAlign = "center";
        g.fillText(sign.word, 0, 2);
        g.restore();
      }
    });
    atlas.texture.needsUpdate = true;
  };
  const drawScreen = (p: Palette) => {
    const { g } = screen;
    g.fillStyle = "#06100b";
    g.fillRect(0, 0, 256, 128);
    const r = seeded(9);
    for (let row = 0; row < 6; row++) {
      let x = 18 + (row % 3) * 14;
      for (let w = 0; w < 3; w++) {
        const len = 16 + r() * 50;
        if (x + len > 238) break;
        g.fillStyle = [p.code[0], "#22d3ee", "#f59e0b"][Math.floor(r() * 3)];
        g.fillRect(x, 16 + row * 17, len, 7);
        x += len + 9;
      }
    }
    screen.texture.needsUpdate = true;
  };

  // ------------------------------------------------------------ materials
  const mats = {
    towers: keep(new MeshBasicMaterial({ map: facade.texture, vertexColors: true })),
    edges: keep(new LineBasicMaterial({ color: 0x000000, fog: true })),
    rail: keep(new MeshBasicMaterial({ color: 0xffffff })),
    spine: keep(new MeshBasicMaterial({ color: 0xffffff })),
    tie: keep(new MeshBasicMaterial({ color: 0xffffff })),
    support: keep(new MeshBasicMaterial({ color: 0xffffff })),
    post: keep(new MeshBasicMaterial({ color: 0xffffff })),
    beam: keep(new MeshBasicMaterial({ vertexColors: true })),
    sign: keep(new MeshBasicMaterial({ map: atlas.texture })),
    ink: keep(new LineBasicMaterial({ color: 0x0b1510, fog: true })),
    platform: keep(new MeshBasicMaterial({ color: 0xffffff })),
    ring: keep(new MeshBasicMaterial({ color: 0xffffff })),
    ground: keep(new MeshBasicMaterial({ map: ground.texture })),
    particles: keep(new PointsMaterial({ size: 0.34, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true })),
    cart: keep(new MeshBasicMaterial({ color: 0x22c55e, fog: false })),
    cartInk: keep(new LineBasicMaterial({ color: 0x0b1510, fog: false })),
    screen: keep(new MeshBasicMaterial({ map: screen.texture, fog: false })),
    bar: keep(new MeshBasicMaterial({ color: 0x0b1510, fog: false })),
  };

  const frame = newFrame();
  const right = new Vector3();
  const back = new Vector3();
  const m = new Matrix4();
  /** The frame's basis: x to the rider's right, y up, z backwards (like a camera). */
  const basis = (f: TrackFrame) => {
    right.crossVectors(f.tan, f.up).normalize();
    back.copy(f.tan).negate();
    return m.makeBasis(right, f.up, back);
  };
  const place = (geometry: BufferGeometry, f: TrackFrame, offset: Vector3) => {
    basis(f);
    const at = f.pos.clone().addScaledVector(right, offset.x).addScaledVector(f.up, offset.y).addScaledVector(back, offset.z);
    m.setPosition(at);
    return geometry.applyMatrix4(m);
  };

  // ------------------------------------------------------------ the city
  const samples: { x: number; z: number }[] = [];
  for (let s = 0; s <= track.length; s += 2) {
    frameAt(track, s, frame);
    samples.push({ x: frame.pos.x, z: frame.pos.z });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const towerParts: BufferGeometry[] = [];
  const spacing = options.narrow ? 16 : 12.5;
  const TILE = 11;
  for (let gx = minX - 70; gx <= maxX + 70; gx += spacing) {
    for (let gz = minZ - 60; gz <= maxZ + 40; gz += spacing) {
      const x = gx + (rand() - 0.5) * spacing * 0.7;
      const z = gz + (rand() - 0.5) * spacing * 0.7;
      const w = 5.5 + rand() * 8;
      const d = 5.5 + rand() * 8;
      const tall = rand();
      let nearest = Infinity;
      for (const p of samples) nearest = Math.min(nearest, (p.x - x) ** 2 + (p.z - z) ** 2);
      nearest = Math.sqrt(nearest);
      const clearance = Math.max(w, d) * 0.72 + 5;
      if (nearest < clearance || nearest > 78) continue;
      const h = Math.min(62, 6 + tall * (8 + nearest * 0.55));
      const box = new BoxGeometry(w, h, d);
      const uv = box.getAttribute("uv");
      const ou = rand();
      const ov = rand();
      for (let face = 0; face < 6; face++) {
        const [su, sv] = face < 2 ? [d / TILE, h / TILE] : face < 4 ? [w / TILE, d / TILE] : [w / TILE, h / TILE];
        for (let k = 0; k < 4; k++) {
          const i = face * 4 + k;
          uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov);
        }
      }
      const shade = 0.78 + rand() * 0.22;
      box.setAttribute("color", new Float32BufferAttribute(new Array(box.getAttribute("position").count * 3).fill(shade), 3));
      box.rotateY((rand() - 0.5) * 0.5);
      box.translate(x, h / 2, z);
      towerParts.push(box);
    }
  }
  const towersGeometry = keep(mergeGeometries(towerParts)!);
  towerParts.forEach((g) => g.dispose());
  scene.add(new Mesh(towersGeometry, mats.towers));
  const towerEdges = keep(new EdgesGeometry(towersGeometry, 20));
  scene.add(new LineSegments(towerEdges, mats.edges));

  // ------------------------------------------------------------ the track
  const left: Vector3[] = [];
  const rightRail: Vector3[] = [];
  const spinePts: Vector3[] = [];
  for (let s = 0; s <= track.length; s += 1) {
    frameAt(track, s, frame);
    right.crossVectors(frame.tan, frame.up).normalize();
    left.push(frame.pos.clone().addScaledVector(right, -0.8));
    rightRail.push(frame.pos.clone().addScaledVector(right, 0.8));
    spinePts.push(frame.pos.clone().addScaledVector(frame.up, -0.55));
  }
  const tube = (points: Vector3[], radius: number) =>
    keep(new TubeGeometry(new CatmullRomCurve3(points), Math.round(points.length * 1.2), radius, 6, false));
  const railsGeometry = keep(mergeGeometries([tube(left, 0.11), tube(rightRail, 0.11)])!);
  scene.add(new Mesh(railsGeometry, mats.rail));
  scene.add(new Mesh(tube(spinePts, 0.3), mats.spine));

  const tieGeometry = keep(new BoxGeometry(1.9, 0.13, 0.34));
  const tieCount = Math.floor(track.length / 1.4);
  const ties = keep(new InstancedMesh(tieGeometry, mats.tie, tieCount));
  for (let i = 0; i < tieCount; i++) {
    frameAt(track, i * 1.4, frame);
    basis(frame);
    m.setPosition(frame.pos.clone().addScaledVector(frame.up, -0.2));
    ties.setMatrixAt(i, m);
  }
  scene.add(ties);

  const columns: Matrix4[] = [];
  const column = (x: number, top: number, z: number) => {
    if (top < 0.8) return;
    columns.push(new Matrix4().makeScale(1, top, 1).setPosition(x, top / 2, z));
  };
  for (let s = 2; s <= track.length; s += 5) {
    if (s > track.loop[0] - 3 && s < track.loop[1] + 3) continue;
    if (s > track.tunnel[0] - 2 && s < track.tunnel[1] + 2) continue;
    frameAt(track, s, frame);
    if (frame.up.y < 0.75) continue;
    column(frame.pos.x, frame.pos.y - 0.75, frame.pos.z);
  }
  // Two legs hold the loop up at its front and back.
  for (const f of [0.25, 0.75]) {
    frameAt(track, track.loop[0] + (track.loop[1] - track.loop[0]) * f, frame);
    column(frame.pos.x, frame.pos.y, frame.pos.z);
  }
  const supports = keep(new InstancedMesh(keep(new CylinderGeometry(0.17, 0.26, 1, 6)), mats.support, columns.length));
  columns.forEach((c, i) => supports.setMatrixAt(i, c));
  scene.add(supports);

  // ------------------------------------------------------------ gates, signs, platforms, tunnel
  const posts: BufferGeometry[] = [];
  const beams: BufferGeometry[] = [];
  const signs: BufferGeometry[] = [];
  const signPlane = (row: number, w: number, h: number) => {
    const plane = new PlaneGeometry(w, h);
    const uv = plane.getAttribute("uv");
    const top = 1 - row / SIGNS.length;
    const bottom = 1 - (row + 1) / SIGNS.length;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? top : bottom);
    return plane;
  };
  track.stations.forEach((station, i) => {
    frameAt(track, i === 0 ? station + GATE_AHEAD : station - GATE_BEHIND, frame);
    posts.push(place(new BoxGeometry(0.5, 7, 0.5), frame, new Vector3(-3.15, 2.85, 0)));
    posts.push(place(new BoxGeometry(0.5, 7, 0.5), frame, new Vector3(3.15, 2.85, 0)));
    beams.push(place(new BoxGeometry(6.9, 0.55, 0.55), frame, new Vector3(0, 5.3, 0)));
    signs.push(place(signPlane(i, 6.4, 1.6), frame, new Vector3(0, 6.55, 0.05)));
  });
  // The CODE station's platform and "ALL ABOARD!", the VERIFY station's platform and "RUN VERIFIED".
  const platforms: BufferGeometry[] = [];
  for (const [station, sign] of [
    [track.stations[0], 7],
    [track.stations[6], 9],
  ] as const) {
    frameAt(track, station, frame);
    platforms.push(place(new BoxGeometry(3.4, 1.1, 18), frame, new Vector3(-3.4, -1.05, 0)));
    frameAt(track, station + 9, frame);
    posts.push(place(new BoxGeometry(0.35, 4.2, 0.35), frame, new Vector3(-4.6, 1.3, 0)));
    signs.push(place(signPlane(sign, 4.4, 1.1), frame, new Vector3(-4.6, 3.6, 0.1)));
  }
  // The sandbox tunnel: rings of light (dark theme) or ink (light theme), and its sign.
  const ring = mergeGeometries([
    new BoxGeometry(6.5, 0.2, 0.2).translate(0, 6.2, 0),
    new BoxGeometry(0.2, 6.6, 0.2).translate(-3.15, 2.9, 0),
    new BoxGeometry(0.2, 6.6, 0.2).translate(3.15, 2.9, 0),
  ])!;
  keep(ring);
  const ringCount = Math.floor((track.tunnel[1] - track.tunnel[0]) / 2.8);
  const rings = keep(new InstancedMesh(ring, mats.ring, ringCount));
  for (let i = 0; i < ringCount; i++) {
    frameAt(track, track.tunnel[0] + i * 2.8, frame);
    basis(frame);
    m.setPosition(frame.pos.clone().addScaledVector(frame.up, -0.4));
    rings.setMatrixAt(i, m);
  }
  scene.add(rings);
  frameAt(track, track.tunnel[0], frame);
  signs.push(place(signPlane(8, 5.2, 1.3), frame, new Vector3(0, 7.2, 0.2)));

  const postsGeometry = keep(mergeGeometries(posts)!);
  scene.add(new Mesh(postsGeometry, mats.post));
  const platformGeometry = keep(mergeGeometries(platforms)!);
  scene.add(new Mesh(platformGeometry, mats.platform));
  const beamsGeometry = keep(mergeGeometries(beams)!);
  beamsGeometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(beamsGeometry.getAttribute("position").count * 3), 3));
  scene.add(new Mesh(beamsGeometry, mats.beam));
  const signsGeometry = keep(mergeGeometries(signs)!);
  scene.add(new Mesh(signsGeometry, mats.sign));
  const gateEdges = keep(new EdgesGeometry(mergeGeometries([...posts, ...beams, ...platforms])!, 20));
  scene.add(new LineSegments(gateEdges, mats.ink));
  [...posts, ...beams, ...signs, ...platforms].forEach((g) => g.dispose());

  // ------------------------------------------------------------ ground and particles
  const groundGeometry = keep(new PlaneGeometry(1400, 1400));
  groundGeometry.rotateX(-Math.PI / 2);
  groundGeometry.translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  ground.texture.repeat.set(1400 / 14, 1400 / 14);
  scene.add(new Mesh(groundGeometry, mats.ground));

  const dustCount = options.narrow ? 360 : 720;
  const dust = new Float32Array(dustCount * 3);
  const dustPick = new Uint8Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    frameAt(track, rand() * track.length, frame);
    right.crossVectors(frame.tan, frame.up).normalize();
    const side = (rand() < 0.5 ? -1 : 1) * (3 + rand() * 34);
    dust[i * 3] = frame.pos.x + right.x * side;
    dust[i * 3 + 1] = 1 + rand() * 34;
    dust[i * 3 + 2] = frame.pos.z + right.z * side + (rand() - 0.5) * 6;
    dustPick[i] = Math.floor(rand() * 3);
  }
  const dustGeometry = keep(new BufferGeometry());
  dustGeometry.setAttribute("position", new Float32BufferAttribute(dust, 3));
  dustGeometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(dustCount * 3), 3));
  scene.add(new Points(dustGeometry, mats.particles));

  // ------------------------------------------------------------ the sky (a dome that travels with the camera)
  const domeGeometry = keep(new SphereGeometry(270, 32, 16));
  domeGeometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(domeGeometry.getAttribute("position").count * 3), 3));
  const dome = new Group();
  dome.add(new Mesh(domeGeometry, keep(new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }))));
  const starCount = options.narrow ? 260 : 520;
  const stars = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = rand() * Math.PI * 2;
    const y = 0.08 + rand() * 0.92;
    const r = Math.sqrt(1 - y * y) * 255;
    stars[i * 3] = Math.cos(a) * r;
    stars[i * 3 + 1] = y * 255;
    stars[i * 3 + 2] = Math.sin(a) * r;
  }
  const starGeometry = keep(new BufferGeometry());
  starGeometry.setAttribute("position", new Float32BufferAttribute(stars, 3));
  const starField = new Points(starGeometry, keep(new PointsMaterial({ size: 1.6, sizeAttenuation: false, color: 0xcfe9db, fog: false, transparent: true, opacity: 0.8, depthWrite: false })));
  dome.add(starField);
  dome.renderOrder = -1;
  scene.add(dome);

  // ------------------------------------------------------------ the cart (rides with the camera)
  const cart = new Group();
  const hull = keep(
    mergeGeometries([
      new BoxGeometry(2.2, 0.34, 0.42).translate(0, -1.66, -2.45), // the nose
      new BoxGeometry(0.2, 0.5, 1.7).translate(-1.02, -1.62, -1.55), // the side walls
      new BoxGeometry(0.2, 0.5, 1.7).translate(1.02, -1.62, -1.55),
    ])!,
  );
  cart.add(new Mesh(hull, mats.cart));
  cart.add(new LineSegments(keep(new EdgesGeometry(hull)), mats.cartInk));
  const dash = keep(new PlaneGeometry(0.95, 0.3));
  dash.rotateX(-Math.PI / 2 + 0.5);
  dash.translate(0, -1.46, -2.38);
  cart.add(new Mesh(dash, mats.screen));
  const bar = keep(new CylinderGeometry(0.05, 0.05, 1.7, 8));
  bar.rotateZ(Math.PI / 2);
  bar.translate(0, -1.2, -1.45);
  cart.add(new Mesh(bar, mats.bar));
  camera.add(cart);

  // ------------------------------------------------------------ theme
  const color = new Color();
  const setTheme = (theme: RideTheme) => {
    const p = PALETTES[theme];
    scene.background = new Color(p.sky);
    const domeColors = domeGeometry.getAttribute("color");
    const domePos = domeGeometry.getAttribute("position");
    const horizon = new Color(p.sky);
    const zenith = new Color(p.zenith);
    for (let i = 0; i < domeColors.count; i++) {
      const k = Math.min(1, Math.max(0, domePos.getY(i) / 270 / 0.7));
      color.copy(horizon).lerp(zenith, k * k * (3 - 2 * k));
      domeColors.setXYZ(i, color.r, color.g, color.b);
    }
    domeColors.needsUpdate = true;
    starField.visible = p.stars;
    (scene.fog as Fog).color.set(p.sky);
    (scene.fog as Fog).near = p.fog[0];
    (scene.fog as Fog).far = p.fog[1];
    drawFacade(p);
    drawGround(p);
    drawSigns(p);
    drawScreen(p);
    mats.edges.color.set(p.edge);
    mats.ink.color.set(p.ink);
    mats.rail.color.set(p.rail);
    mats.spine.color.set(p.spine);
    mats.tie.color.set(p.tie);
    mats.support.color.set(p.support);
    mats.post.color.set(theme === "dark" ? "#0f1712" : p.ink);
    mats.platform.color.set(p.platform);
    mats.ring.color.set(p.ring);
    mats.cart.color.set(p.cart);
    mats.particles.blending = p.additive ? AdditiveBlending : NormalBlending;
    mats.particles.opacity = p.additive ? 0.95 : 0.8;
    mats.particles.needsUpdate = true;
    const beamColors = beamsGeometry.getAttribute("color");
    const perBeam = beamColors.count / track.stations.length;
    for (let i = 0; i < beamColors.count; i++) {
      color.set(p.tones[PIPELINE_STOPS[Math.min(PIPELINE_STOPS.length - 1, Math.floor(i / perBeam))].tone]);
      beamColors.setXYZ(i, color.r, color.g, color.b);
    }
    beamColors.needsUpdate = true;
    const dustColors = dustGeometry.getAttribute("color");
    for (let i = 0; i < dustCount; i++) {
      color.set(p.particles[dustPick[i]]);
      dustColors.setXYZ(i, color.r, color.g, color.b);
    }
    dustColors.needsUpdate = true;
  };
  setTheme(options.theme);

  // ------------------------------------------------------------ drawing
  const ahead = newFrame();
  const look = new Vector3();
  const draw = (s: number, speed: number, time: number) => {
    const at = Math.min(track.length - 6, Math.max(0, s));
    frameAt(track, at, frame);
    frameAt(track, at + 3, ahead);
    const rush = Math.min(1, Math.abs(speed) / 24);
    camera.position.copy(frame.pos).addScaledVector(frame.up, EYE);
    // A little rumble at speed, as on a real track.
    right.crossVectors(frame.tan, frame.up).normalize();
    camera.position.addScaledVector(frame.up, Math.sin(time / 31) * 0.02 * rush).addScaledVector(right, Math.cos(time / 43) * 0.014 * rush);
    camera.up.copy(frame.up);
    dome.position.copy(camera.position);
    look.copy(ahead.pos).addScaledVector(ahead.up, EYE);
    camera.lookAt(look);
    const fov = BASE_FOV + (options.narrow ? 8 : 0) + rush * 9;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
  };

  return {
    track,
    schedule,
    draw,
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },
    setTheme,
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    dispose() {
      scene.traverse((o) => {
        const material = (o as Mesh).material as Material | Material[] | undefined;
        if (Array.isArray(material)) material.forEach((x) => x.dispose());
      });
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    },
  };
}

