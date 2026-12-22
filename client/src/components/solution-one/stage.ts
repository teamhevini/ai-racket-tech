import {
  AgXToneMapping,
  BackSide,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Plane,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "./meshopt-decoder.js";
import racketUrl from "@/assets/solution-one/racket.glb?url";
import inkHevini from "@/assets/solution-one/ink_hevini.webp";
import inkMark from "@/assets/solution-one/ink_mark.webp";
import inkName from "@/assets/solution-one/ink_solution_one.webp";
import inkSpec from "@/assets/solution-one/ink_spec.webp";
import leatherColor from "@/assets/solution-one/leather_diffuse.webp";
import leatherBumps from "@/assets/solution-one/leather_normal.webp";
import whiteColor from "@/assets/solution-one/white_diffuse.webp";
import whiteBumps from "@/assets/solution-one/white_normal.webp";
import whiteUrl from "@/assets/solution-one/grip-white.glb?url";
import leatherUrl from "@/assets/solution-one/grip-leather.glb?url";
import type { Project } from "@/components/holo/callouts";
import type { Grip } from "./art";

/*
 * The real Solution 1, from the founder's Blender model (script/solution-one exports it).
 * One file holds the racket and each grip is a small file of its own, so changing grip never loads the racket twice.
 * Inside `model` one unit is a centimeter and the butt sits at y = 0.
 */
const GRIP_URL: Record<Grip, string> = { white: whiteUrl, leather: leatherUrl };
const LENGTH = 68.6;
/** Where the wipe starts and ends when the grip changes (just past the butt, and above the tape). */
const WRAP = [-0.5, 19.6] as const;

/** How the racket rests. The still pictures are taken in the same pose, so 3D takes over without a jump. */
export const REST = { yaw: 0.62, pitch: 0.06, roll: 0.34 };
/** The box the racket is fitted into (cm), leaning or upright. The still pictures have the same shape. */
export const FRAME = { w: 49, h: 72, uprightW: 30 };
const SWAY = 0.3;
const MAX_ZOOM = 3.4;

const eachMesh = (o: Object3D, fn: (m: Mesh) => void) => o.traverse((x) => (x as Mesh).isMesh && fn(x as Mesh));

/** The pictures each part wears. They are files of their own: the site's security policy blocks ones packed in a model. */
const ART: Record<string, { map: string; normalMap?: string }> = {
  print_hevini: { map: inkHevini },
  print_solution: { map: inkName },
  print_spec: { map: inkSpec },
  print_mark: { map: inkMark },
  print_cap: { map: inkMark },
  grip_white: { map: whiteColor, normalMap: whiteBumps },
  grip_leather: { map: leatherColor, normalMap: leatherBumps },
};

const pictures = new TextureLoader();
const picture = async (url: string, color: boolean) => {
  const t = await pictures.loadAsync(url);
  t.flipY = false;
  t.anisotropy = 8;
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
};
const dress = async (g: Group) => {
  const jobs: Promise<unknown>[] = [];
  eachMesh(g, (m) => {
    const art = ART[m.name];
    if (!art) return;
    const mat = (m.material as MeshStandardMaterial).clone(); // packing merges materials that look alike
    m.material = mat;
    jobs.push(picture(art.map, true).then((t: Texture) => (mat.map = t)));
    if (art.normalMap) jobs.push(picture(art.normalMap, false).then((t: Texture) => (mat.normalMap = t)));
  });
  await Promise.all(jobs);
  return g;
};

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const files = new Map<string, Promise<Group>>();
const load = (url: string) => {
  let f = files.get(url);
  if (!f) {
    f = loader.loadAsync(url).then((g) => dress(g.scene));
    f.catch(() => files.delete(url)); // a dropped connection can be tried again
    files.set(url, f);
  }
  return f;
};

/** A studio made of soft boxes. Reflections come from here, like the lights around a product photo. */
function studio() {
  const s = new Scene();
  const box = new BoxGeometry();
  const add = (color: number, power: number, [x, y, z]: number[], [w, h, d]: number[]) => {
    const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  const room = new Mesh(box, new MeshBasicMaterial({ color: new Color(0.2, 0.205, 0.215), side: BackSide }));
  room.scale.setScalar(24);
  s.add(room);
  add(0xfffaf2, 9, [-6, 6, 7], [6, 7, 0.2]); // key, front left and high
  add(0xffffff, 6, [9, 1.5, 2], [1.6, 11, 0.2]); // tall strip, right
  add(0xeef4ff, 7, [-6, 3, -8], [2.4, 10, 0.2]); // rim, behind left
  add(0xffffff, 5, [0, 11, 0], [8, 5, 0.2]); // top
  return {
    scene: s,
    dispose: () => {
      box.dispose();
      s.traverse((o) => ((o as Mesh).material as Material | undefined)?.dispose());
    },
  };
}

export interface StageOptions {
  grip: Grip;
  /** Standing straight, for side by side views and spec labels. */
  upright?: boolean;
  /** No turning on its own, no spins, instant changes. */
  still?: boolean;
  /** Called after every drawn frame: `at` turns a point on the racket (cm) into a place on the screen. */
  onFrame?: (at: Project, width: number, height: number) => void;
  onTouch?: () => void;
  onZoom?: (zoomed: boolean) => void;
}

export interface Stage {
  canvas: HTMLCanvasElement;
  ready: Promise<void>;
  setGrip: (g: Grip) => Promise<void>;
  zoom: (on: boolean) => void;
  turn: (by: number) => void;
  draw: () => void;
  dispose: () => void;
}

export function createStage(host: HTMLElement, opts: StageOptions): Stage {
  const still = !!opts.still;
  const canvas = document.createElement("canvas");
  canvas.className = "block h-full w-full";
  host.appendChild(canvas);

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.42;
  renderer.localClippingEnabled = true;
  let ratio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(ratio);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const room = studio();
  const env = pmrem.fromScene(room.scene, 0.02);
  room.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  const key = new DirectionalLight(0xfffaf2, 0.9);
  key.position.set(-70, 80, 90);
  scene.add(key);

  // A long lens from a fixed spot. Fitting and zooming only change the lens, so the shape never distorts.
  const camera = new PerspectiveCamera(0, 1, 50, 500);
  camera.position.z = 220;
  camera.fov = MathUtils.radToDeg(2 * Math.atan(FRAME.h / 2 / camera.position.z));

  const tilt = new Group(); // leans the whole racket; it then spins round its own handle
  const spin = new Group();
  const model = new Group();
  model.position.y = -LENGTH / 2;
  spin.add(model);
  tilt.add(spin);
  scene.add(tilt);
  tilt.rotation.z = opts.upright ? 0 : -REST.roll;
  const boxW = opts.upright ? FRAME.uprightW : FRAME.w;

  // ── Parts
  const own: Material[] = [];
  const take = (src: Group, each?: (mesh: Mesh, mat: MeshStandardMaterial) => void) => {
    const g = src.clone();
    g.scale.setScalar(100);
    eachMesh(g, (m) => {
      const mat = (m.material as MeshStandardMaterial).clone();
      m.material = mat;
      own.push(mat);
      // Black parts reflect less, so they stay black next to the white paint.
      if (/plastic|print|tape_leather/.test(`${mat.name} ${m.name}`)) mat.envMapIntensity = 0.45;
      // The film-like response below pales strong colors; this brings the printed green back to PMS 355 C.
      if (m.name === "print_solution") mat.color.setRGB(0.12, 0.6, 0.12);
      // The logo's red skips that response, or it turns pink instead of #C8102E.
      if (/^print_(mark|cap)$/.test(m.name)) {
        mat.toneMapped = false;
        mat.color.setScalar(1.3);
      }
      each?.(m, mat);
    });
    return g;
  };

  const pluck = { uAt: { value: new Vector2() }, uTime: { value: 9 }, uAmp: { value: 0 } };
  const grips: Partial<Record<Grip, { group: Group; plane: Plane }>> = {};
  const getGrip = async (k: Grip) => {
    const src = await load(GRIP_URL[k]);
    if (!grips[k] && !gone) {
      const plane = new Plane(new Vector3(0, 1, 0), 1e6);
      const group = take(src, (_, mat) => (mat.clippingPlanes = [plane]));
      group.visible = false;
      model.add(group);
      grips[k] = { group, plane };
    }
    return grips[k];
  };

  let grip = opts.grip;
  let wipe: { from: Grip; to: Grip; t: number } | null = null;
  let gone = false;
  let shown = false;

  const ready = Promise.all([load(racketUrl), getGrip(grip)]).then(async ([src]) => {
    if (gone) return;
    model.add(
      take(src, (mesh, mat) => {
        if (mesh.name.startsWith("print")) {
          // Printed on the paint: drawn after it and never fighting it for the same spot.
          mat.transparent = true;
          mat.depthWrite = false;
          mat.polygonOffset = true;
          mat.polygonOffsetFactor = -2;
        }
        if (mesh.name.startsWith("strings")) vibrate(mesh, mat, pluck);
      }),
    );
    grips[grip]!.group.visible = true;
    await renderer.compileAsync(scene, camera);
    if (gone) return;
    shown = true;
    resize();
    draw();
    if (!still) intro = 0;
    wake();
  });

  // ── Movement
  let yaw = REST.yaw, pitch = REST.pitch, vYaw = 0, vPitch = 0;
  let zoom = 1, zoomTo = 1;
  const look = new Vector2(), lookTo = new Vector2();
  let intro = -1; // one slow turn when it first appears, so it's clear this is not a picture
  let quiet = 0, sway = 0, spinLeft = 0;

  let W = 1, H = 1, fit = 1;
  const resize = () => {
    W = host.clientWidth || 1;
    H = host.clientHeight || 1;
    renderer.setPixelRatio(ratio);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    fit = Math.min(1, camera.aspect / (boxW / FRAME.h));
    if (shown) draw();
  };

  const p = new Vector3(), axis = new Vector3();
  const at: Project = (v) => {
    p.set(v.x, v.y, v.z).applyMatrix4(model.matrixWorld).project(camera);
    return { x: (p.x * 0.5 + 0.5) * W, y: (-p.y * 0.5 + 0.5) * H };
  };
  const cut = (plane: Plane, h: number, keepAbove: boolean) => {
    axis.set(0, 1, 0).transformDirection(model.matrixWorld);
    p.set(0, h, 0).applyMatrix4(model.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(keepAbove ? axis : axis.negate(), p);
  };

  const draw = () => {
    spin.rotation.y = yaw;
    tilt.rotation.x = pitch;
    camera.zoom = fit * zoom;
    camera.position.x = look.x;
    camera.position.y = look.y;
    camera.updateProjectionMatrix();
    scene.updateMatrixWorld();
    if (wipe) {
      const h = MathUtils.lerp(WRAP[0], WRAP[1], MathUtils.smootherstep(wipe.t, 0, 1));
      cut(grips[wipe.to]!.plane, h, false);
      cut(grips[wipe.from]!.plane, h, true);
    }
    renderer.render(scene, camera);
    opts.onFrame?.(at, W, H);
  };

  const wrapPi = (a: number) => MathUtils.euclideanModulo(a + Math.PI, Math.PI * 2) - Math.PI;
  let raf = 0, last = 0, onScreen = true, slow = 0;
  const awake = () => shown && !gone && onScreen && !document.hidden;

  const step = (now: number) => {
    raf = 0;
    if (!awake()) return;
    const ms = now - last;
    const dt = Math.min(0.05, ms / 1000);
    last = now;
    // An older phone that can't keep up gets a slightly softer picture, not a stutter.
    slow = ms > 24 && ms < 200 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 40 && ratio > 1) {
      ratio = Math.max(1, ratio - 0.5);
      slow = 0;
      resize();
    }

    let moving = false;
    if (intro >= 0 && !held.size) {
      const before = MathUtils.smootherstep(intro, 0, 1);
      intro = Math.min(1, intro + dt / 3.2);
      yaw += (MathUtils.smootherstep(intro, 0, 1) - before) * Math.PI * 2;
      if (intro === 1) intro = -1;
      moving = true;
    } else if (spinLeft && !held.size) {
      const d = spinLeft * (1 - Math.exp(-dt * 4));
      yaw += d;
      spinLeft = Math.abs(spinLeft - d) < 0.002 ? 0 : spinLeft - d;
      moving = true;
    } else if (!held.size) {
      if (Math.abs(vYaw) > 0.02 || Math.abs(vPitch) > 0.02) {
        yaw += vYaw * dt;
        pitch = MathUtils.clamp(pitch + vPitch * dt, -1.2, 1.2);
        vYaw *= Math.exp(-dt * 2.4);
        vPitch *= Math.exp(-dt * 5);
        quiet = 0;
        moving = true;
      } else {
        quiet += dt;
        if (!still && zoomTo === 1) {
          // Left alone, it drifts back to its best side and sways there.
          const ease = MathUtils.smoothstep(quiet, 1.2, 4);
          sway += dt * ease;
          const goal = REST.yaw + Math.sin(sway * 0.5) * SWAY;
          yaw += wrapPi(goal - yaw) * (1 - Math.exp(-dt * 1.4 * ease));
          pitch += (REST.pitch - pitch) * (1 - Math.exp(-dt * 1.4 * ease));
          moving = true;
        }
      }
    }

    const k = still ? 1 : 1 - Math.exp(-dt * 9);
    if (Math.abs(zoomTo - zoom) > 0.001 || look.distanceTo(lookTo) > 0.01) {
      zoom += (zoomTo - zoom) * k;
      look.lerp(lookTo, k);
      moving = true;
    }
    if (wipe) {
      wipe.t = Math.min(1, wipe.t + dt / 0.95);
      moving = true;
    }
    if (pluck.uAmp.value) {
      pluck.uTime.value += dt;
      if (pluck.uTime.value > 1.6) pluck.uAmp.value = 0;
      moving = true;
    }
    draw();
    if (wipe?.t === 1) {
      grips[wipe.from]!.group.visible = false;
      grips[wipe.to]!.plane.constant = 1e6;
      wipe = null;
    }
    if (moving || held.size) raf = requestAnimationFrame(step);
  };
  const wake = () => {
    if (raf || !awake()) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  };

  // ── Hands
  const held = new Map<number, { x: number; y: number }>();
  let moved = 0, gap = 0, lastTap = 0, lastMove = 0;
  const setZoom = (z: number, toward?: { x: number; y: number }) => {
    const was = zoomTo > 1;
    zoomTo = MathUtils.clamp(z, 1, MAX_ZOOM);
    if (zoomTo < 1.04) {
      zoomTo = 1;
      lookTo.set(0, 0);
    } else if (toward) lookTo.set(MathUtils.clamp(toward.x, -10, 10), MathUtils.clamp(toward.y, -30, 30));
    if (was !== zoomTo > 1) opts.onZoom?.(zoomTo > 1);
    wake();
  };
  /** Screen position to the flat plane the racket stands in (cm). */
  const onPlane = (x: number, y: number) => {
    const b = canvas.getBoundingClientRect();
    const k = FRAME.h / (fit * zoom) / b.height;
    return { x: look.x + (x - b.left - b.width / 2) * k, y: look.y - (y - b.top - b.height / 2) * k };
  };
  /** The throat, where the name is. */
  const throat = () => {
    p.set(0, 25, 0).applyMatrix4(model.matrixWorld);
    return { x: p.x, y: p.y };
  };
  const spread = () => {
    const [a, b] = [...held.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    moved = held.size > 1 ? 99 : 0;
    vYaw = vPitch = spinLeft = quiet = 0;
    intro = -1;
    if (held.size === 2) gap = spread().d;
    opts.onTouch?.();
    wake();
  };
  const move = (e: PointerEvent) => {
    const was = held.get(e.pointerId);
    if (!was) return;
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    was.x = e.clientX;
    was.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (held.size === 2) {
      const s = spread();
      if (gap > 0) setZoom(zoomTo * (s.d / gap), zoomTo === 1 ? onPlane(s.x, s.y) : undefined);
      gap = s.d;
      return;
    }
    const k = 0.009 / Math.sqrt(zoom);
    const now = performance.now(), dt = Math.max(0.008, (now - lastMove) / 1000);
    lastMove = now;
    yaw += dx * k;
    pitch = MathUtils.clamp(pitch + dy * k * 0.7, -1.2, 1.2);
    vYaw = MathUtils.lerp(vYaw, MathUtils.clamp((dx * k) / dt, -14, 14), 0.5);
    vPitch = MathUtils.lerp(vPitch, MathUtils.clamp((dy * k * 0.7) / dt, -6, 6), 0.5);
  };
  const up = (e: PointerEvent) => {
    if (!held.delete(e.pointerId)) return;
    const now = performance.now();
    if (now - lastMove > 80 || still) vYaw = vPitch = 0;
    if (e.type === "pointerup" && moved < 7) {
      if (now - lastTap < 320) {
        lastTap = 0;
        setZoom(zoomTo > 1 ? 1 : 2.6, onPlane(e.clientX, e.clientY));
      } else {
        lastTap = now;
        tap(e.clientX, e.clientY);
      }
    }
    wake();
  };
  const tap = (x: number, y: number) => {
    if (still) return;
    // Into the racket's own plane: near enough for a fingertip.
    const q = onPlane(x, y);
    p.set(q.x, q.y, 0);
    model.worldToLocal(p);
    const face = Math.cos(yaw) || 0.01;
    p.x = p.x / Math.max(0.35, Math.abs(face));
    if (((p.x / 12.4) ** 2 + ((p.y - 50) / 17) ** 2) > 1) return;
    pluck.uAt.value.set(p.x, p.y);
    pluck.uTime.value = 0;
    pluck.uAmp.value = 0.5;
    navigator.vibrate?.(10);
  };
  // Trackpad pinch (it arrives as ctrl + wheel). A plain scroll always moves the page.
  const wheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoomTo * Math.exp(-e.deltaY * 0.012), zoomTo === 1 ? onPlane(e.clientX, e.clientY) : undefined);
  };
  // One finger up or down scrolls the page; two fingers zoom the racket.
  const twoFingers = (e: TouchEvent) => e.touches.length > 1 && e.cancelable && e.preventDefault();
  canvas.style.touchAction = "pan-y";
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("touchstart", twoFingers, { passive: false });
  canvas.addEventListener("touchmove", twoFingers, { passive: false });

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  const io = new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    wake();
  });
  io.observe(host);
  document.addEventListener("visibilitychange", wake);
  resize();

  return {
    canvas,
    ready,
    draw,
    async setGrip(to) {
      if (to === grip) return;
      const from = grip;
      grip = to;
      await Promise.all([ready, getGrip(to)]);
      if (gone || grip !== to) return; // changed their mind while it loaded
      for (const k of ["white", "leather"] as const) {
        const g = grips[k];
        if (g) {
          g.group.visible = k === to || (!still && k === from);
          g.plane.constant = 1e6;
        }
      }
      wipe = still || !grips[from] ? null : { from, to, t: 0 };
      if (!still) {
        intro = -1;
        vYaw = vPitch = 0;
        spinLeft = Math.PI * 2;
        quiet = 0;
      }
      if (still) draw();
      wake();
    },
    zoom: (on) => setZoom(on ? 2.5 : 1, throat()),
    turn(by) {
      intro = -1;
      quiet = 0;
      if (still) yaw += by;
      else spinLeft += by;
      if (shown) draw();
      wake();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", wake);
      // The files stay in memory for the next page; what this picture put on the graphics chip goes.
      scene.traverse((o) => (o as Mesh).geometry?.dispose());
      for (const m of own) {
        (m as MeshStandardMaterial).map?.dispose();
        (m as MeshStandardMaterial).normalMap?.dispose();
        m.dispose();
      }
      env.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Lets the string bed ripple from where it was tapped. */
function vibrate(mesh: Mesh, mat: MeshStandardMaterial, u: Record<string, { value: unknown }>) {
  // Packed files store positions in their own units; this brings them to centimeters for the ripple.
  mesh.updateMatrix();
  const scale = mesh.scale.x * 100;
  const shift = mesh.position.clone().multiplyScalar(100);
  const uniforms = { ...u, uScale: { value: scale }, uShift: { value: shift } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec2 uAt; uniform float uTime; uniform float uAmp; uniform float uScale; uniform vec3 uShift;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
         float far = distance(position.xy * uScale + uShift.xy, uAt);
         transformed.z += uAmp / uScale * exp(-uTime * 3.2) * sin(uTime * 42.0 - far * 1.1) * exp(-far * 0.11);`,
      );
  };
}
