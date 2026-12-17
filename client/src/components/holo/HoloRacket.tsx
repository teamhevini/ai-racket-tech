import * as React from "react";
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PMREMGenerator,
  Raycaster,
  Scene,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { cn } from "@/lib/utils";
import type { HoloProps } from "@/components/Racket3D";
import { parsePattern, useCallouts, useSpecLabels } from "./callouts";
import { resolveFrameProfile, type FrameLivery, type FrameProfile, type HeadShape } from "@shared/frame-profiles";

/**
 * Any racket in the catalog, drawn in 3D from its published shape and colors: head shape, length, beam taper and
 * colorway come from shared/frame-profiles.ts. Everything is modelled in centimeters with the butt at y = 0.
 * Drag to spin, tap the strings to pluck them; labels follow the frame.
 *
 * Pages use components/Racket3D.tsx, which sends the Hevini Solution 1 to its real model (components/solution-one) instead.
 */

// ─── Tech pack dimensions (cm) ──────────────────────────────────────────────
const LENGTH = 68.6; // 27 in
const BEAM_WIDTH = 1.18; // in-plane hoop width
const BEAM_RADIUS = 0.46; // soft corners, not boxy
const GRIP_TOP = 17.4;
const BUTT = 0.62;

/**
 * Head outlines as superellipses: exponent 2 is an ellipse, higher squares it off
 * (Yonex isometric). `tear` widens the top and narrows the bridge (teardrop).
 */
const SHAPES: Record<HeadShape, { nTop: number; nBot: number; tear: number }> = {
  oval: { nTop: 2, nBot: 2, tear: 0 },
  round: { nTop: 2, nBot: 2, tear: 0 },
  teardrop: { nTop: 2.1, nBot: 2, tear: 0.07 },
  isometric: { nTop: 2.75, nBot: 2.3, tear: 0.02 },
};

const spow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

function outline(profile: FrameProfile) {
  const s = SHAPES[profile.head];
  const nBot = profile.bridge === "flat" ? Math.max(s.nBot, 2.5) : s.nBot;
  const pure = s.nTop === 2 && nBot === 2 && s.tear === 0;
  return (deg: number, rx: number, ry: number, cy: number) => {
    const a = (deg * Math.PI) / 180;
    const sn = Math.sin(a), c = Math.cos(a);
    if (pure) return new Vector3(sn * rx, cy + c * ry, 0);
    const e = 2 / (c >= 0 ? s.nTop : nBot);
    return new Vector3(rx * spow(sn, e) * (1 + s.tear * c), cy + ry * spow(c, e), 0);
  };
}

/**
 * Frame geometry: length, head semi-axes and centre, and the head outline as a function
 * of the angle from the crown. The head keeps the PS97's area scaled by head size, so a
 * squarer or wider outline is shorter, not bigger.
 */
function frameGeom(profile: FrameProfile, headSize: number) {
  const length = profile.lengthIn === 27 ? LENGTH : 27.5 * 2.54;
  const shape = outline(profile);
  let area = 0; // area of the unit outline, relative to a unit circle
  const N = 720;
  for (let i = 0; i < N; i++) {
    const p = shape((i / N) * 360, 1, 1, 0), q = shape(((i + 1) / N) * 360, 1, 1, 0);
    area += p.x * q.y - q.x * p.y;
  }
  const f = profile.hevini ? 1 : Math.abs(area) / 2 / Math.PI;
  const k = Math.sqrt((headSize || 97) / 97);
  const ry = Math.sqrt((13.15 * 17.35) / (f * profile.aspect)) * k;
  const rx = profile.aspect * ry;
  const cy = length - BEAM_WIDTH / 2 - ry;
  return { length, rx, ry, cy, at: (deg: number) => shape(deg, rx, ry, cy) };
}

function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

// ─── Geometry helpers ───────────────────────────────────────────────────────

type P2 = { n: number; z: number; nn: number; nz: number; t: number };

/**
 * Rounded-rectangle beam profile, sampled evenly by arc length. Starts at the
 * back centre and runs back → outer face → front → inner face, so the outer
 * face centre sits at t = .25, front .5, inner .75 (decals never cross the seam).
 */
function roundedRect(hw: number, hd: number, r: number, samples: number): { pts: P2[]; perimeter: number } {
  const segs: Array<(u: number) => { n: number; z: number; nn: number; nz: number }> = [];
  const lens: number[] = [];
  const line = (a: [number, number], b: [number, number], nrm: [number, number]) => {
    segs.push((u) => ({ n: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, nn: nrm[0], nz: nrm[1] }));
    lens.push(Math.hypot(b[0] - a[0], b[1] - a[1]));
  };
  const arc = (c: [number, number], a0: number, a1: number) => {
    segs.push((u) => {
      const a = a0 + (a1 - a0) * u;
      return { n: c[0] + Math.cos(a) * r, z: c[1] + Math.sin(a) * r, nn: Math.cos(a), nz: Math.sin(a) };
    });
    lens.push(Math.abs(a1 - a0) * r);
  };
  const a = hw - r, b = hd - r;
  line([0, -hd], [a, -hd], [0, -1]);
  arc([a, -b], -Math.PI / 2, 0);
  line([hw, -b], [hw, b], [1, 0]);
  arc([a, b], 0, Math.PI / 2);
  line([a, hd], [-a, hd], [0, 1]);
  arc([-a, b], Math.PI / 2, Math.PI);
  line([-hw, b], [-hw, -b], [-1, 0]);
  arc([-a, -b], Math.PI, Math.PI * 1.5);
  line([-a, -hd], [0, -hd], [0, -1]);
  const total = lens.reduce((x, y) => x + y, 0);
  const pts: P2[] = [];
  for (let i = 0; i <= samples; i++) {
    let d = (i / samples) * total;
    let k = 0;
    while (k < lens.length - 1 && d > lens[k]) d -= lens[k++];
    const p = segs[k](lens[k] ? Math.min(1, d / lens[k]) : 0);
    pts.push({ ...p, t: i / samples });
  }
  return { pts, perimeter: total };
}

/** Rounded octagon (grip / butt) profile, same conventions. */
function octagon(hw: number, hd: number, cut: number, samples: number): { pts: P2[]; perimeter: number } {
  // Polygon corners, starting at back centre, going towards +n (outer) first.
  const c: Array<[number, number]> = [
    [0, -hd],
    [hw - cut, -hd],
    [hw, -hd + cut],
    [hw, hd - cut],
    [hw - cut, hd],
    [-hw + cut, hd],
    [-hw, hd - cut],
    [-hw, -hd + cut],
    [-hw + cut, -hd],
    [0, -hd],
  ];
  const lens = c.slice(1).map((p, i) => Math.hypot(p[0] - c[i][0], p[1] - c[i][1]));
  const total = lens.reduce((x, y) => x + y, 0);
  const pts: P2[] = [];
  for (let i = 0; i <= samples; i++) {
    let d = (i / samples) * total;
    let k = 0;
    while (k < lens.length - 1 && d > lens[k]) d -= lens[k++];
    const u = lens[k] ? Math.min(1, d / lens[k]) : 0;
    const p0 = c[k], p1 = c[k + 1];
    const n = p0[0] + (p1[0] - p0[0]) * u, z = p0[1] + (p1[1] - p0[1]) * u;
    // Smooth normals (radial blend) keep the facets soft like a real handle.
    const l = Math.hypot(n / hw, z / hd) || 1;
    pts.push({ n, z, nn: n / hw / l, nz: z / hd / l, t: i / samples });
  }
  return { pts, perimeter: total };
}

/**
 * Sweep a profile along a curve lying in the XY plane. `outward(p)` gives the
 * in-plane direction the profile's +n should face. UV: u = arc length (cm),
 * v = profile position 0..1.
 */
function sweep(
  curve: CatmullRomCurve3,
  profileAt: (f: number) => P2[],
  rings: number,
  outward: (p: Vector3) => Vector2,
): { geo: BufferGeometry; length: number } {
  const length = curve.getLength();
  const first = profileAt(0);
  const K = first.length;
  const pos = new Float32Array((rings + 1) * K * 3);
  const nor = new Float32Array((rings + 1) * K * 3);
  const uv = new Float32Array((rings + 1) * K * 2);
  const P = new Vector3();
  const T = new Vector3();
  for (let i = 0; i <= rings; i++) {
    const f = i / rings;
    curve.getPointAt(f, P);
    curve.getTangentAt(f, T);
    let nx = T.y, ny = -T.x;
    const o = outward(P);
    if (nx * o.x + ny * o.y < 0) {
      nx = -nx;
      ny = -ny;
    }
    const prof = i === 0 ? first : profileAt(f);
    for (let k = 0; k < K; k++) {
      const p = prof[k];
      const j = i * K + k;
      pos[j * 3] = P.x + nx * p.n;
      pos[j * 3 + 1] = P.y + ny * p.n;
      pos[j * 3 + 2] = p.z;
      nor[j * 3] = nx * p.nn;
      nor[j * 3 + 1] = ny * p.nn;
      nor[j * 3 + 2] = p.nz;
      uv[j * 2] = f * length;
      uv[j * 2 + 1] = p.t;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < K - 1; k++) {
      const a = i * K + k, b = (i + 1) * K + k;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setAttribute("normal", new BufferAttribute(nor, 3));
  geo.setAttribute("uv", new BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return { geo, length };
}

/** Normalise sweep UVs (cm) into 0..1 for a texture `lengthCm` long. */
function normaliseU(geo: BufferGeometry, lengthCm: number) {
  const uv = geo.getAttribute("uv") as BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / lengthCm);
  uv.needsUpdate = true;
}

// ─── Artwork (canvas textures) ──────────────────────────────────────────────

function toTexture(c: HTMLCanvasElement) {
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  tex.minFilter = LinearMipmapLinearFilter;
  return tex;
}

/** Black grip with the diagonal overgrip wrap (period ~2.6 cm). */
function gripTexture(lengthCm: number, perimeter: number, color = "#1c1c1c") {
  const W = 1024, H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.setTransform(W / lengthCm, 0, 0, H / perimeter, 0, 0);
  const period = 2.6;
  const slope = 0.55; // wrap angle
  const n = parseInt(color.slice(1), 16);
  const light = ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255) > 450;
  for (let s = -perimeter * 2; s < lengthCm + perimeter * 2; s += period) {
    // Overlap edge: a dark seam with a slightly lighter ridge beside it (softer on a white grip).
    ctx.strokeStyle = light ? "rgba(0,0,0,0.16)" : "#000000";
    ctx.lineWidth = 0.16;
    ctx.beginPath();
    ctx.moveTo(s, 0);
    ctx.lineTo(s + perimeter * slope, perimeter);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.16)";
    ctx.lineWidth = 0.16;
    ctx.beginPath();
    ctx.moveTo(s + 0.16, 0);
    ctx.lineTo(s + 0.16 + perimeter * slope, perimeter);
    ctx.stroke();
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.flipY = false;
  tex.anisotropy = 8;
  return tex;
}

// ─── Colorway painted from the frame profile ────────────────────────────────

type Face = "back" | "outer" | "front" | "inner";

const rgb = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
function mix(a: string, b: string, t: number) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const x = rgb(a), y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * t));
}
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Body colour at height h (0 butt … 1 tip), from the base paint and the bands. */
function bandAt(L: FrameLivery, h: number) {
  let c = L.base;
  const fade = Math.max(0.002, L.fade ?? 0.004);
  for (const [a, b, col] of L.bands ?? []) {
    const w = clamp01((h - a) / fade + 0.5) * clamp01((b - h) / fade + 0.5);
    c = mix(c, col, w);
  }
  return c;
}

/** Paint colour at height h on one face of the beam: face overrides win in the head and throat. */
function liveryAt(L: FrameLivery, h: number, face: Face) {
  const c = bandAt(L, h);
  if (h < 0.3) return c;
  if (face === "outer" && L.edge && h >= (L.edgeFrom ?? 0.3)) return L.edge;
  if (face === "inner" && L.inner) return L.inner;
  if (face === "front" && L.front) return L.front;
  if (face === "back" && L.back) return L.back;
  return c;
}

/** Where each face starts and ends around a rounded-rect beam profile (v, 0..1 from the back centre). */
function faceBounds(hw: number, hd: number, r: number) {
  const a = hw - r, b = hd - r, arc = (Math.PI * r) / 2;
  const P = 4 * a + 4 * b + 4 * arc;
  const q1 = (a + arc / 2) / P;
  const q2 = (a + arc + 2 * b + arc / 2) / P;
  return [
    [0, q1, "back"],
    [q1, q2, "outer"],
    [q2, 1 - q2, "front"],
    [1 - q2, 1 - q1, "inner"],
    [1 - q1, 1, "back"],
  ] as Array<[number, number, Face]>;
}

/** Deterministic camo blotches (Solinco Blackout v2), in cm. */
function camo(ctx: CanvasRenderingContext2D, lengthCm: number, perimeter: number, color: string) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = color;
  for (let x = 0; x < lengthCm; x += 1.4) {
    ctx.beginPath();
    ctx.ellipse(x + rnd() * 1.4, rnd() * perimeter, 0.5 + rnd() * 1.1, 0.25 + rnd() * 0.5, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * A beam's paint: each column is coloured by its height on the racket, each row by the
 * face of the beam it wraps. The hoop also gets the bumper, grommet strip and holes, and
 * a plain brand-name label on both sides (no logos).
 */
function liveryTexture(
  curve: CatmullRomCurve3,
  lengthCm: number,
  perimeter: number,
  racketLength: number,
  L: FrameLivery,
  faces: Array<[number, number, Face]>,
  hoop: { depth: number; label: string | null } | null,
) {
  const pxU = Math.min(18, 2048 / lengthCm);
  const W = Math.ceil(lengthCm * pxU), H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const COLS = Math.min(W, 480);
  const P = new Vector3();
  for (let i = 0; i < COLS; i++) {
    curve.getPointAt((i + 0.5) / COLS, P);
    const h = P.y / racketLength;
    const x0 = Math.floor((i / COLS) * W), x1 = Math.ceil(((i + 1) / COLS) * W);
    for (const [v0, v1, face] of faces) {
      ctx.fillStyle = liveryAt(L, h, face);
      ctx.fillRect(x0, Math.floor(v0 * H), x1 - x0, Math.ceil((v1 - v0) * H) + 1);
    }
  }
  ctx.setTransform(pxU, 0, 0, H / perimeter, 0, 0);
  if (L.camo) camo(ctx, lengthCm, perimeter, L.camo);
  if (hoop) {
    const outer = perimeter * 0.25, inner = perimeter * 0.75;
    const faceH = hoop.depth - BEAM_RADIUS * 2 + 0.5;
    const top = lengthCm / 2; // the hoop starts at the bottom of the bridge
    const bumperHalf = 14;
    ctx.fillStyle = L.bumper;
    ctx.fillRect(top - bumperHalf, outer - faceH * 0.7, bumperHalf * 2, faceH * 1.4);
    const step = 1.42;
    for (let k = -Math.floor(top / step); k <= Math.floor(top / step); k++) {
      const sPos = top + k * step;
      ctx.fillStyle = "#050505";
      ctx.beginPath();
      ctx.ellipse(sPos, outer, 0.18, 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath();
      ctx.ellipse(sPos, inner, 0.1, 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (hoop.label) {
      // 3 and 9 o'clock on the outer face, reading along the beam, between the holes.
      ctx.font = `600 0.5px "Helvetica Neue", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = L.text;
      const spaced = hoop.label.split("").join(" ");
      for (const at of [lengthCm * 0.27, lengthCm * 0.73]) ctx.fillText(spaced, at, outer - faceH * 0.32);
    }
  }
  return toTexture(c);
}

/** Paint finishes, as physical material settings. */
function finishParams(L: FrameLivery) {
  switch (L.finish) {
    case "matte":
      return { roughness: 0.62, metalness: 0, clearcoat: 0.08, clearcoatRoughness: 0.6 };
    case "metallic":
      return { roughness: 0.34, metalness: 0.45, clearcoat: 0.7, clearcoatRoughness: 0.18 };
    case "pearl":
      return { roughness: 0.36, metalness: 0.05, clearcoat: 0.8, clearcoatRoughness: 0.15, sheen: 0.6, sheenRoughness: 0.4, sheenColor: "#dfe8ff" };
    case "shift":
      return { roughness: 0.4, metalness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.2, sheen: 0.4, sheenRoughness: 0.3, sheenColor: L.shift ?? "#ffffff" };
    default:
      return { roughness: 0.3, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.12 };
  }
}

/** Where a straight line crosses a closed polygon: [min, max] along the other axis. */
function span(poly: Vector2[], axis: "x" | "y", v: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  const o = axis === "x" ? "y" : "x";
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    if ((p[axis] - v) * (q[axis] - v) > 0 || p[axis] === q[axis]) continue;
    const t = (v - p[axis]) / (q[axis] - p[axis]);
    const w = p[o] + (q[o] - p[o]) * t;
    lo = Math.min(lo, w);
    hi = Math.max(hi, w);
  }
  return [lo, hi];
}

// ─── Component ──────────────────────────────────────────────────────────────

export default function HoloRacket({ specs, className, compact, racket, showLabels = true, showHint = true }: HoloProps) {
  const brand = racket?.brand ?? "", model = racket?.model ?? "", beamWidth = racket?.beamWidth ?? null;
  const name = `${brand} ${model}`.trim() || "tennis";
  const profile = React.useMemo(() => resolveFrameProfile({ brand, model, beamWidth }), [brand, model, beamWidth]);
  const geom = React.useMemo(() => frameGeom(profile, specs.headSize ?? 97), [profile, specs.headSize]);
  const labels = useSpecLabels(specs, geom, showLabels, compact);
  const wrap = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [ok, setOk] = React.useState(true);
  const [hint, setHint] = React.useState(true);
  const { place, layer } = useCallouts(labels);
  const pat = parsePattern(specs.pattern);
  const { rx, ry, cy } = geom;

  React.useEffect(() => {
    if (!webglOK()) {
      setOk(false);
      return;
    }
    const el = wrap.current!;
    const canvas = canvasRef.current!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isLight = () => document.documentElement.dataset.theme !== "dark";

    const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // Neutral tone mapping keeps paint colours true (ACES washes out yellows and reds).
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = isLight() ? 1.0 : 1.08;
    renderer.outputColorSpace = SRGBColorSpace;

    const scene = new Scene();
    const pmrem = new PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.75;
    // Symmetric studio lighting: a soft frontal key from above, matched side fills, a rim from behind.
    const key = new DirectionalLight(0xffffff, 1.7);
    key.position.set(0, 120, 140);
    const fillL = new DirectionalLight(0xffffff, 0.75);
    fillL.position.set(-130, 40, 70);
    const fillR = new DirectionalLight(0xffffff, 0.75);
    fillR.position.set(130, 40, 70);
    const rim = new DirectionalLight(0xdfe8ff, 0.8);
    rim.position.set(0, 60, -140);
    scene.add(key, fillL, fillR, rim);
    scene.add(new AmbientLight(0xffffff, 0.08));

    const camera = new PerspectiveCamera(26, 1, 10, 600);
    camera.position.set(0, 0, 168);

    // Pivot at the racket's middle; geometry is built with the butt at y = 0.
    const racket = new Group();
    const body = new Group();
    body.position.y = -geom.length / 2;
    racket.add(body);
    scene.add(racket);
    const disposables: Array<{ dispose: () => void }> = [envTex, pmrem];

    // Beam depth (cm): thickest at the shoulders on tapered frames, constant on box beams.
    const tipD = profile.beamMm.tip / 10, shD = profile.beamMm.shoulder / 10, thD = profile.beamMm.throat / 10;
    const hoopDepth = (fromCrownDeg: number) => {
      const t = clamp01(fromCrownDeg / 105);
      return tipD + (shD - tipD) * t * t * (3 - 2 * t);
    };

    // ── Frame, built like the real thing: one closed hoop (its bottom is the bridge),
    // and two straight throat arms that curve into the hoop at the shoulders and run inside it.
    const hoop = geom.at;
    const hoopPts: Vector3[] = [];
    for (let d = 180; d < 540; d += 3) hoopPts.push(hoop(d)); // starts at the bottom of the bridge
    const hoopCurve = new CatmullRomCurve3(hoopPts, true, "centripetal");
    const hoopProfile = (f: number) => roundedRect(BEAM_WIDTH / 2, hoopDepth(Math.abs(1 - 2 * f) * 180) / 2, BEAM_RADIUS, 36).pts;
    const hoopGeo = sweep(hoopCurve, hoopProfile, 360, (p) => new Vector2(p.x / rx, (p.y - cy) / ry).normalize());
    normaliseU(hoopGeo.geo, hoopGeo.length);

    const SHOULDER = 152; // where an arm reaches the hoop (deg from the crown)
    const armCurve = (side: -1 | 1) => {
      const b = new Vector3(side * 0.85, GRIP_TOP + 0.2, 0);
      const sh = hoop(side * SHOULDER);
      const lerp = (f: number) => new Vector3(b.x + (sh.x - b.x) * f, b.y + (sh.y - b.y) * f, 0);
      // Straight from the collar to just short of the shoulder, then along the hoop for a few cm.
      const pts = [b, lerp(0.3), lerp(0.6), lerp(0.86), sh, hoop(side * (SHOULDER - 7)), hoop(side * (SHOULDER - 14)), hoop(side * (SHOULDER - 21))];
      // The left arm runs grip → head and the right arm head → grip, like one beam drawn round the
      // racket. Mirrored arms built the same way would have their surfaces facing inwards.
      return new CatmullRomCurve3(side < 0 ? pts : pts.reverse(), false, "centripetal");
    };
    const leftCurve = armCurve(-1);
    const armVisible = new CatmullRomCurve3(leftCurve.points.slice(0, 5), false, "centripetal").getLength();
    // Inside the hoop the arm is a touch slimmer, so the two surfaces never fight.
    const armProfile = (f: number, len: number, hoopAtStart: boolean) => {
      const sPos = hoopAtStart ? (1 - f) * len : f * len;
      const t = Math.min(1, Math.max(0, (sPos - (armVisible - 0.6)) / 2.4));
      const k = 1 - 0.07 * t * t * (3 - 2 * t);
      // Tapered frames: throat depth at the collar, growing to the shoulder depth at the hoop.
      const u = clamp01(sPos / armVisible);
      const depth = thD + (hoopDepth(SHOULDER) - thD) * u * u * (3 - 2 * u);
      return roundedRect((BEAM_WIDTH / 2) * k, (depth / 2) * k, BEAM_RADIUS * k, 36).pts;
    };
    const outwardArm = (p: Vector3) => new Vector2(p.x, p.y - 30).normalize();
    const makeArm = (curve: CatmullRomCurve3, hoopAtStart: boolean) => {
      const len = curve.getLength();
      const g = sweep(curve, (f) => armProfile(f, len, hoopAtStart), 140, outwardArm);
      normaliseU(g.geo, g.length);
      return g;
    };
    const leftArm = makeArm(leftCurve, false);
    const rightArm = makeArm(armCurve(1), true);

    const L = profile.livery;
    // The colourway from the profile, painted by height and beam face.
    const fin = finishParams(L);
    const midDepth = (tipD + shD) / 2;
    const faces = faceBounds(BEAM_WIDTH / 2, midDepth / 2, BEAM_RADIUS);
    const per = roundedRect(BEAM_WIDTH / 2, midDepth / 2, BEAM_RADIUS, 8).perimeter;
    const paint = (curve: CatmullRomCurve3, len: number, isHoop: boolean) =>
      new MeshPhysicalMaterial({
        ...fin,
        color: "#ffffff",
        map: liveryTexture(curve, len, per, geom.length, L, faces, isHoop ? { depth: tipD, label: profile.label } : null),
      });
    const hoopMat = paint(hoopCurve, hoopGeo.length, true);
    const leftMat = paint(leftCurve, leftArm.length, false);
    const rightMat = paint(armCurve(1), rightArm.length, false);
    const bridgeMat = new MeshPhysicalMaterial({ ...fin, color: bandAt(L, (GRIP_TOP + 6) / geom.length) });
    body.add(new Mesh(hoopGeo.geo, hoopMat), new Mesh(leftArm.geo, leftMat), new Mesh(rightArm.geo, rightMat));

    // Shaft collar: the white neck where the arms meet the handle.
    const collarTop = GRIP_TOP + 3.4;
    const collarCurve = new CatmullRomCurve3([new Vector3(0, GRIP_TOP - 0.2, 0), new Vector3(0, collarTop, 0)]);
    const collar = sweep(
      collarCurve,
      (f) => {
        const e = f * f * (3 - 2 * f);
        return roundedRect(1.6 - 0.42 * e, 1.48 - 0.36 * e, 0.62 - 0.1 * e, 32).pts;
      },
      24,
      () => new Vector2(1, 0),
    );
    body.add(new Mesh(collar.geo, bridgeMat));

    // Throat web: the arms close into a solid, rounded V above the collar (tech pack front view).
    // Its edges run along the arms' inner faces (overlapping slightly), so it merges with no seam.
    const armInner: Vector3[] = [];
    for (let i = 0; i <= 120; i++) {
      const p = leftCurve.getPointAt(i / 120);
      if (p.y <= 25.6) armInner.push(p);
    }
    const yBottom = collarTop - 0.8;
    const yTop = 25.2; // where the web meets the arms
    const yVertex = 22.4; // bottom of the throat opening
    const innerX = (y: number) => {
      // Arm centreline |x| at height y (left arm sampled; symmetric), minus most of the beam width.
      let best = armInner[0];
      for (const p of armInner) if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p;
      return Math.abs(best.x) - BEAM_WIDTH / 2 + 0.22;
    };
    const web = new Shape();
    web.moveTo(-innerX(yBottom) - 0.3, yBottom);
    web.lineTo(innerX(yBottom) + 0.3, yBottom);
    for (let y = yBottom + 0.4; y <= yTop; y += 0.4) web.lineTo(innerX(y), y);
    web.quadraticCurveTo(innerX(yTop) * 0.35, yVertex + 0.15, 0, yVertex);
    web.quadraticCurveTo(-innerX(yTop) * 0.35, yVertex + 0.15, -innerX(yTop), yTop);
    for (let y = yTop - 0.4; y >= yBottom + 0.4; y -= 0.4) web.lineTo(-innerX(y), y);
    web.closePath();
    const bev = 0.42;
    const webDepth = thD;
    const webGeo = new ExtrudeGeometry(web, { depth: webDepth - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: 0.05, bevelSegments: 4, curveSegments: 20 });
    webGeo.translate(0, 0, -(webDepth - bev * 2) / 2);
    body.add(new Mesh(webGeo, bridgeMat));

    // Grip with the diagonal overgrip.
    const gripCurve = new CatmullRomCurve3([new Vector3(0, BUTT, 0), new Vector3(0, GRIP_TOP, 0)]);
    const gripProf = octagon(1.62, 1.5, 0.52, 48);
    const grip = sweep(gripCurve, () => gripProf.pts, 40, () => new Vector2(1, 0));
    normaliseU(grip.geo, grip.length);
    const gripTex = gripTexture(grip.length, gripProf.perimeter, L.grip);
    const gripMat = new MeshStandardMaterial({ color: "#ffffff", map: gripTex, bumpMap: gripTex, bumpScale: 1.2, roughness: 0.86 });
    body.add(new Mesh(grip.geo, gripMat));
    // Finishing tape at the top of the grip.
    const tapeCurve = new CatmullRomCurve3([new Vector3(0, GRIP_TOP - 1.1, 0), new Vector3(0, GRIP_TOP + 0.05, 0)]);
    const tape = sweep(tapeCurve, () => octagon(1.66, 1.54, 0.54, 48).pts, 4, () => new Vector2(1, 0));
    const tapeMat = new MeshStandardMaterial({ color: "#101010", roughness: 0.35 });
    body.add(new Mesh(tape.geo, tapeMat));

    // Octagonal butt cap with the mark on its end.
    const capMat = new MeshStandardMaterial({ color: L.cap, roughness: 0.85, envMapIntensity: 0.25 }); // no grazing glare on the end
    const cap = new Mesh(new CylinderGeometry(1.9, 1.84, BUTT, 8, 1), capMat);
    cap.rotation.y = Math.PI / 8;
    cap.position.y = BUTT / 2;
    body.add(cap);

    // Strings: 16x19 (or the player's pattern), woven over/under.
    const R = 0.072; // 1.30 mm gauge (drawn a hair thick so it reads at hero size)
    const weave = 0.075;
    // The string bed's edge: the hoop's inner face, traced.
    const inner: Vector2[] = [];
    const k = BEAM_WIDTH / 2 - 0.05;
    for (let d = 0; d < 360; d += 2) {
      const p = hoop(d), a = hoop(d - 1), b = hoop(d + 1);
      const tx = b.x - a.x, ty = b.y - a.y, tl = Math.hypot(tx, ty) || 1;
      inner.push(new Vector2(p.x + (ty / tl) * k, p.y - (tx / tl) * k)); // clockwise from the crown: inward is the right-hand normal
    }
    const spanY = (x: number) => span(inner, "x", x);
    const spanX = (y: number) => span(inner, "y", y);
    const bedW = Math.max(...inner.map((p) => p.x));
    const bedLo = Math.min(...inner.map((p) => p.y));
    const bedHi = Math.max(...inner.map((p) => p.y));
    const bedC = (bedLo + bedHi) / 2, bedH = (bedHi - bedLo) / 2;
    const mainsX = Array.from({ length: pat.mains }, (_, i) => -bedW * 0.87 + (i / (pat.mains - 1)) * bedW * 1.74);
    const crossY = Array.from({ length: pat.crosses }, (_, j) => bedC - bedH * 0.89 + (j / (pat.crosses - 1)) * bedH * 1.8);
    const stringGeos: BufferGeometry[] = [];
    mainsX.forEach((x, i) => {
      const [lo, hi] = spanY(x);
      const pts = [new Vector3(x, lo - 0.3, 0)];
      crossY.forEach((y, j) => {
        if (y > lo + 0.1 && y < hi - 0.1) pts.push(new Vector3(x, y, (i + j) % 2 ? weave : -weave));
      });
      pts.push(new Vector3(x, hi + 0.3, 0));
      stringGeos.push(new TubeGeometry(new CatmullRomCurve3(pts), pts.length * 3, R, 5, false));
    });
    crossY.forEach((y, j) => {
      const [lo, hi] = spanX(y);
      const pts = [new Vector3(lo - 0.3, y, 0)];
      mainsX.forEach((x, i) => {
        if (x > lo + 0.1 && x < hi - 0.1) pts.push(new Vector3(x, y, (i + j) % 2 ? -weave : weave));
      });
      pts.push(new Vector3(hi + 0.3, y, 0));
      stringGeos.push(new TubeGeometry(new CatmullRomCurve3(pts), pts.length * 3, R, 5, false));
    });
    const stringGeo = mergeGeometries(stringGeos)!;
    stringGeos.forEach((g) => g.dispose());
    const pluckU = { uP: { value: new Vector2(0, cy) }, uT: { value: 0 }, uA: { value: 0 } };
    const stringMat = new MeshStandardMaterial({ color: "#d9d6cb", roughness: 0.32, metalness: 0 });
    stringMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, pluckU);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform vec2 uP; uniform float uT; uniform float uA;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
           float dd = distance(position.xy, uP);
           transformed.z += uA * exp(-uT * 3.2) * sin(uT * 42.0 - dd * 1.1) * exp(-dd * 0.11);`,
        );
    };
    body.add(new Mesh(stringGeo, stringMat));

    // Invisible string bed for tap detection.
    const bedShape = new Shape(inner);
    const bed = new Mesh(new ShapeGeometry(bedShape, 48), new MeshBasicMaterial({ visible: false, side: DoubleSide }));
    body.add(bed);

    // The end of the handle. Other brands' marks are not reproduced.
    const plainButtMat = new MeshStandardMaterial({ color: L.cap, roughness: 0.85, envMapIntensity: 0.25 });
    const plainButt = new Mesh(new CircleGeometry(1.72, 8), plainButtMat);
    plainButt.rotation.set(Math.PI / 2, 0, Math.PI / 8);
    plainButt.position.y = -0.005;
    body.add(plainButt);

    for (const m of [hoopMat, leftMat, rightMat]) disposables.push(m.map!, m);
    disposables.push(bridgeMat, gripMat, gripTex, tapeMat, capMat, stringMat, plainButtMat);

    // ── Interaction
    // ?racketView=front|left|right|back|top pins a tech-pack angle (used to check the model against the artwork).
    const VIEWS: Record<string, [number, number]> = { hero: [-0.38, 0.08], front: [0, 0], left: [Math.PI / 2, 0], right: [-Math.PI / 2, 0], back: [Math.PI, 0], top: [0, Math.PI / 2] };
    const pinned = VIEWS[new URLSearchParams(window.location.search).get("racketView") ?? ""];
    let yaw = pinned ? pinned[0] : -0.42, pitch = pinned ? pinned[1] : 0.1, vYaw = reduce || pinned ? 0 : 0.004, vPitch = 0;
    let dragging = false, moved = 0, lx = 0, ly = 0, idle = 0, time = 0;
    let plucking = false;
    const ray = new Raycaster();
    const ndc = new Vector2();

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Fit the whole racket (68.6 cm tall, ~28 cm wide) with a little air, and room for the callouts.
      const air = labels.length ? 1.12 : 1.1;
      const fitH = (geom.length * air) / 2 / Math.tan((camera.fov * Math.PI) / 360);
      const fitW = ((labels.length ? 34 : 24) / camera.aspect) / Math.tan((camera.fov * Math.PI) / 360);
      camera.position.z = Math.max(fitH, fitW);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const down = (e: PointerEvent) => {
      dragging = true;
      moved = 0;
      lx = e.clientX;
      ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      setHint(false);
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      vYaw = dx * 0.007;
      vPitch = dy * 0.004;
      yaw += vYaw;
      pitch = Math.max(-0.6, Math.min(0.6, pitch + vPitch));
      idle = 0;
    };
    const up = (e: PointerEvent) => {
      dragging = false;
      if (moved < 6) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const hit = ray.intersectObject(bed)[0];
        if (hit) {
          const p = body.worldToLocal(hit.point.clone());
          pluckU.uP.value.set(p.x, p.y);
          pluckU.uT.value = 0;
          pluckU.uA.value = 0.55;
          plucking = true;
          navigator.vibrate?.(12);
        }
      }
    };
    const cancel = () => (dragging = false);
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", cancel);

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);
    const themeObs = new MutationObserver(() => {
      renderer.toneMappingExposure = isLight() ? 1.0 : 1.08;
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    const v = new Vector3();
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!visible || document.hidden) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      if (pinned && !dragging && moved === 0) {
        racket.rotation.set(pitch, yaw, 0);
      } else if (!dragging) {
        idle += dt;
        yaw += vYaw;
        vYaw *= 0.95;
        vPitch *= 0.9;
        if (!reduce && Math.abs(vYaw) < 0.003 && idle > 1.2) yaw += 0.003; // slow showroom turn
        if (!reduce) pitch += (0.1 + Math.sin(time * 0.6) * 0.04 - pitch) * 0.02;
      }
      if (!pinned || moved > 0) {
        racket.rotation.set(pitch, yaw, Math.sin(time * 0.5) * (reduce ? 0 : 0.03));
        racket.position.y = reduce ? 0 : Math.sin(time * 1.1) * 0.9;
      }

      if (plucking) {
        pluckU.uT.value += dt;
        if (pluckU.uT.value > 1.8) {
          pluckU.uA.value = 0;
          plucking = false;
        }
      }

      renderer.render(scene, camera);

      body.updateMatrixWorld();
      const W = el.clientWidth, H = el.clientHeight;
      place((p) => {
        v.copy(p as Vector3).applyMatrix4(body.matrixWorld).project(camera);
        return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H };
      }, W, H);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      themeObs.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      scene.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose?.();
      });
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [labels, place, profile, geom, rx, ry, cy, pat.mains, pat.crosses]);

  if (!ok) {
    if (!labels.length) return null;
    return (
      <div className={cn("grid place-items-center rounded-3xl bg-surface-2/50 p-6 text-center", className)}>
        <dl className="grid grid-cols-2 gap-3 text-left">
          {labels.map((l) => (
            <div key={l.id}>
              <dt className="text-xs text-muted">{l.title}</dt>
              <dd className="font-semibold">{l.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  return (
    <div ref={wrap} className={cn("relative select-none", className)}>
      {/* Soft studio backdrop and a contact shadow, so the white frame reads on light and dark pages. */}
      <div aria-hidden className="pointer-events-none absolute inset-[10%] rounded-full bg-[radial-gradient(closest-side,rgb(var(--ink)/0.07),transparent)] blur-2xl" />
      <div aria-hidden className="pointer-events-none absolute bottom-[3%] left-1/2 h-5 w-1/4 -translate-x-1/2 rounded-full bg-black/25 blur-xl" />
      <canvas ref={canvasRef} className="relative h-full w-full cursor-grab touch-pan-y active:cursor-grabbing" aria-label={`3D ${name} racket. Drag to spin, tap the strings.`} role="img" />
      {layer}
      {hint && showHint && (
        <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink/80 px-3 py-1 text-[0.6875rem] font-medium text-bg">
          Drag to spin · tap the strings
        </p>
      )}
    </div>
  );
}

