import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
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
  OctahedronGeometry,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildFlightPath, flightSchedule, frameAt, newFrame, seeded, type FlightPath, type PathFrame } from "./path";
import { FLIGHT_STOPS } from "./stops";

/**
 * Saarthi's flight through a city of code, drawn with three.js. The towers
 * are giant source files (their windows are lines of highlighted code); each
 * of the seven features is a ring with a comic sign that Saarthi flies
 * through, the sandbox is a tube of rings, and a dotted line of lights shows
 * the way ahead. The camera flies right behind Saarthi (drawn by the page,
 * over the canvas): it banks into the turns, turns upside down through the
 * loop and widens its view with speed.
 *
 * Cheap by design, as it shares the page with everything else: about a
 * dozen draw calls, unlit flat colours with ink edges (comic style, no
 * lights or shadows), all the static geometry merged or instanced once,
 * textures drawn on small canvases. The page draws a frame only while the
 * flight moves (auth/SaarthiFlight.tsx); this module never starts a loop of
 * its own.
 */

export type FlightTheme = "dark" | "light";
type Tone = (typeof FLIGHT_STOPS)[number]["tone"];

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
  ground: string;
  grid: string;
  ink: string;
  /** The sandbox tube's rings and the lights along the way. */
  ring: string;
  route: string;
  particles: string[];
  additive: boolean;
  tones: Record<Tone, string>;
}

const PALETTES: Record<FlightTheme, Palette> = {
  dark: {
    sky: "#07120d",
    zenith: "#010302",
    stars: true,
    fog: [24, 235],
    facade: "#0b120e",
    code: ["#22c55e", "#22d3ee", "#f59e0b", "#a78bfa", "#4ade80", "#e8e8e8"],
    dim: "#1c2a22",
    edge: "#2d4a3a",
    ground: "#050907",
    grid: "#10221a",
    ink: "#0b1510",
    ring: "#22c55e",
    route: "#4ade80",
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
    ground: "#f1f5f2",
    grid: "#cfdad3",
    ink: "#0b1510",
    ring: "#0b1510",
    route: "#16a34a",
    particles: ["#137a3a", "#0b7185", "#a14e07"],
    additive: false,
    tones: { info: "#2563eb", warn: "#f59e0b", danger: "#dc2626", ai: "#06b6d4", brand: "#22c55e" },
  },
};

/** Rows of the sign atlas: the seven features, then the sign at the start. */
const SIGNS: { label: string; word: string; tone: Tone | "accent"; number?: string }[] = [
  ...FLIGHT_STOPS.map((s, i) => ({ label: s.key, word: s.word, tone: s.tone, number: String(i + 1).padStart(2, "0") })),
  { label: "LET'S FLY!", word: "", tone: "accent" },
];
const SIGN_W = 512;
const SIGN_H = 128;
const FONT = 'Bangers, Impact, "Arial Black", sans-serif';

/** Each feature's ring stands this far ahead of the spot where Saarthi hovers, so it is in view there. */
const RING_AHEAD = 16;
const RING_R = 4.4;
const RING_TUBE = 0.32;
/** The camera flies this far above the path, right behind Saarthi. */
const EYE = 1.75;
const BASE_FOV = 68;

export interface FlightScene {
  path: FlightPath;
  /** Scroll progress (0..1) → arc length, and the leg of the flight with its progress. */
  schedule(t: number): { s: number; leg: number; p: number };
  /** Draw the view from arc length `s`; `speed` (units per second) widens the view. */
  draw(s: number, speed: number, time: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
  setTheme(theme: FlightTheme): void;
  /** What the last frame cost the GPU: draw calls and triangles. */
  stats(): { calls: number; triangles: number };
  dispose(): void;
}

export interface FlightSceneOptions {
  theme: FlightTheme;
  /** A small screen: fewer towers and particles, a wider view. */
  narrow: boolean;
}

/** Throws when WebGL is not available; the page then shows the flight's captions without it. */
export async function createFlightScene(canvas: HTMLCanvasElement, options: FlightSceneOptions): Promise<FlightScene> {
  try {
    await document.fonts?.load(`64px ${FONT}`);
  } catch {
    // The signs fall back to Impact.
  }
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: "default" });
  renderer.outputColorSpace = SRGBColorSpace;
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  const path = buildFlightPath();
  const schedule = flightSchedule(path);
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
      const fill = sign.tone === "accent" ? "#f59e0b" : p.tones[sign.tone];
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
      // The sound's tag on the right; the name gets the room that is left (smaller if it must).
      g.font = `30px ${FONT}`;
      const tag = sign.word ? g.measureText(sign.word).width + 22 : 0;
      const room = SIGN_W - x - (sign.word ? tag + 40 : 24);
      let size = sign.word ? 66 : 74;
      g.font = `${size}px ${FONT}`;
      while (size > 36 && g.measureText(sign.label).width > room) {
        size -= 2;
        g.font = `${size}px ${FONT}`;
      }
      g.textAlign = "left";
      g.lineWidth = 10;
      g.strokeStyle = "#0b1510";
      g.strokeText(sign.label, x, y + SIGN_H / 2 + 3);
      g.fillStyle = "#ffffff";
      g.fillText(sign.label, x, y + SIGN_H / 2 + 3);
      if (sign.word) {
        g.font = `30px ${FONT}`;
        g.save();
        g.translate(SIGN_W - 22 - tag / 2, y + SIGN_H / 2);
        g.rotate(-0.08);
        g.fillStyle = "#fde047";
        g.fillRect(-tag / 2, -21, tag, 42);
        g.lineWidth = 4;
        g.strokeRect(-tag / 2, -21, tag, 42);
        g.fillStyle = "#0b1510";
        g.textAlign = "center";
        g.fillText(sign.word, 0, 2);
        g.restore();
      }
    });
    atlas.texture.needsUpdate = true;
  };

  // ------------------------------------------------------------ materials
  const mats = {
    towers: keep(new MeshBasicMaterial({ map: facade.texture, vertexColors: true })),
    edges: keep(new LineBasicMaterial({ color: 0x000000, fog: true })),
    rings: keep(new MeshBasicMaterial({ vertexColors: true })),
    outline: keep(new MeshBasicMaterial({ color: 0x0b1510, side: BackSide })),
    hangers: keep(new MeshBasicMaterial({ color: 0xffffff })),
    sign: keep(new MeshBasicMaterial({ map: atlas.texture })),
    tube: keep(new MeshBasicMaterial({ color: 0xffffff })),
    route: keep(new MeshBasicMaterial({ color: 0xffffff })),
    ground: keep(new MeshBasicMaterial({ map: ground.texture })),
    particles: keep(new PointsMaterial({ size: 0.34, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true })),
  };

  const frame = newFrame();
  const right = new Vector3();
  const back = new Vector3();
  const m = new Matrix4();
  /** The frame's basis: x to the flyer's right, y up, z backwards (like a camera). */
  const basis = (f: PathFrame) => {
    right.crossVectors(f.tan, f.up).normalize();
    back.copy(f.tan).negate();
    return m.makeBasis(right, f.up, back);
  };
  const place = (geometry: BufferGeometry, f: PathFrame, offset: Vector3) => {
    basis(f);
    const at = f.pos.clone().addScaledVector(right, offset.x).addScaledVector(f.up, offset.y).addScaledVector(back, offset.z);
    m.setPosition(at);
    return geometry.applyMatrix4(m);
  };

  // ------------------------------------------------------------ the city
  const samples: { x: number; z: number }[] = [];
  for (let s = 0; s <= path.length; s += 2) {
    frameAt(path, s, frame);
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
      const clearance = Math.max(w, d) * 0.72 + 6;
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

  // ------------------------------------------------------------ the features: a ring and a sign each
  const rings: BufferGeometry[] = [];
  const outlines: BufferGeometry[] = [];
  const hangers: BufferGeometry[] = [];
  const signs: BufferGeometry[] = [];
  const signPlane = (row: number, w: number, h: number) => {
    const plane = new PlaneGeometry(w, h);
    const uv = plane.getAttribute("uv");
    const top = 1 - row / SIGNS.length;
    const bottom = 1 - (row + 1) / SIGNS.length;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? top : bottom);
    return plane;
  };
  const ringTop = EYE + RING_R + RING_TUBE;
  path.stops.forEach((stop, i) => {
    frameAt(path, stop + RING_AHEAD, frame);
    rings.push(place(new TorusGeometry(RING_R, RING_TUBE, 10, 56), frame, new Vector3(0, EYE, 0)));
    // A slightly fatter copy, drawn inside out: the ring's ink outline.
    outlines.push(place(new TorusGeometry(RING_R, RING_TUBE + 0.11, 8, 56), frame, new Vector3(0, EYE, 0)));
    hangers.push(place(new BoxGeometry(0.14, 1.1, 0.14), frame, new Vector3(-2.3, ringTop + 0.35, 0)));
    hangers.push(place(new BoxGeometry(0.14, 1.1, 0.14), frame, new Vector3(2.3, ringTop + 0.35, 0)));
    signs.push(place(signPlane(i, 6.4, 1.6), frame, new Vector3(0, ringTop + 1.55, 0.05)));
  });
  // "LET'S FLY!" on a pole at the start, beside the way.
  frameAt(path, path.stops[0] + 11, frame);
  right.crossVectors(frame.tan, frame.up).normalize();
  const pole = frame.pos.clone().addScaledVector(right, -5.6);
  const poleTop = frame.pos.y + 2.2;
  hangers.push(new BoxGeometry(0.3, poleTop, 0.3).translate(pole.x, poleTop / 2, pole.z));
  signs.push(place(signPlane(7, 3.6, 0.9), frame, new Vector3(-5.6, 2.6, 0.1)));

  const ringsGeometry = keep(mergeGeometries(rings)!);
  ringsGeometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(ringsGeometry.getAttribute("position").count * 3), 3));
  scene.add(new Mesh(ringsGeometry, mats.rings));
  scene.add(new Mesh(keep(mergeGeometries(outlines)!), mats.outline));
  scene.add(new Mesh(keep(mergeGeometries(hangers)!), mats.hangers));
  scene.add(new Mesh(keep(mergeGeometries(signs)!), mats.sign));
  const perRing = rings[0].getAttribute("position").count;
  [...rings, ...outlines, ...hangers, ...signs].forEach((g) => g.dispose());

  // ------------------------------------------------------------ the sandbox tube and the lights along the way
  const tubeCount = Math.floor((path.tunnel[1] - path.tunnel[0]) / 2.8);
  const tube = keep(new InstancedMesh(keep(new TorusGeometry(3.3, 0.1, 6, 40)), mats.tube, tubeCount));
  for (let i = 0; i < tubeCount; i++) {
    frameAt(path, path.tunnel[0] + i * 2.8, frame);
    basis(frame);
    m.setPosition(frame.pos.clone().addScaledVector(frame.up, EYE));
    tube.setMatrixAt(i, m);
  }
  scene.add(tube);

  const routeCount = Math.floor(path.length / 2.4);
  const route = keep(new InstancedMesh(keep(new OctahedronGeometry(0.075, 0)), mats.route, routeCount));
  for (let i = 0; i < routeCount; i++) {
    frameAt(path, i * 2.4, frame);
    basis(frame);
    m.setPosition(frame.pos.clone().addScaledVector(frame.up, EYE - 1.5));
    route.setMatrixAt(i, m);
  }
  scene.add(route);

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
    frameAt(path, rand() * path.length, frame);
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

  // ------------------------------------------------------------ theme
  const color = new Color();
  const setTheme = (theme: FlightTheme) => {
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
    mats.edges.color.set(p.edge);
    mats.outline.color.set(p.ink);
    mats.hangers.color.set(theme === "dark" ? "#0f1712" : p.ink);
    mats.tube.color.set(p.ring);
    mats.route.color.set(p.route);
    mats.particles.blending = p.additive ? AdditiveBlending : NormalBlending;
    mats.particles.opacity = p.additive ? 0.95 : 0.8;
    mats.particles.needsUpdate = true;
    const ringColors = ringsGeometry.getAttribute("color");
    for (let i = 0; i < ringColors.count; i++) {
      color.set(p.tones[FLIGHT_STOPS[Math.min(FLIGHT_STOPS.length - 1, Math.floor(i / perRing))].tone]);
      ringColors.setXYZ(i, color.r, color.g, color.b);
    }
    ringColors.needsUpdate = true;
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
    const at = Math.min(path.length - 6, Math.max(0, s));
    frameAt(path, at, frame);
    frameAt(path, at + 3, ahead);
    const rush = Math.min(1, Math.abs(speed) / 24);
    camera.position.copy(frame.pos).addScaledVector(frame.up, EYE);
    // A gentle sway, as in flight.
    right.crossVectors(frame.tan, frame.up).normalize();
    const sway = 0.4 + rush;
    camera.position.addScaledVector(frame.up, Math.sin(time / 420) * 0.07 * sway).addScaledVector(right, Math.cos(time / 610) * 0.05 * sway);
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
    path,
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
