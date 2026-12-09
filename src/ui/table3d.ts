// The game table as a real 3D scene (three.js / WebGL): felt with a printed design, wooden rim,
// lamp light with soft shadows, two-layer tiles, a wall, props and small ambient effects.
// The DOM overlay (badges, labels, bubbles) is positioned from projected 3D points.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { TeapotGeometry } from 'three/addons/geometries/TeapotGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Game } from '../engine/game';
import { glyphSVG } from '../render/tileArt';
import {
  ATLAS_COLS, ATLAS_ROWS, backTexture, consoleTexture, feltTexture, glowSprite, glyphAtlas, petalSprite, softDot, weaveNormal, woodTexture,
} from '../render/tableTex';
import { t, type Key } from './i18n';
import type { Theme } from './theme';
import { ownHand, timerBadge, type Layout, type UIState } from './table';

export const STRIP_H = 40;

// tile size in world units (1 = tile width)
const TW = 1, TL = 1.34, TT = 0.8;
const BOX = 2.75; // half size of the centre console
const WALL_R = 8.9;
const HAND_R = 12.9;
const MELD_R = 11.0;
const FELT = 13.6; // half size of the felt
const RIM = 1.25;
let safeEl: HTMLDivElement | null = null;
/** env(safe-area-inset-bottom) in px (home bar on phones), 0 elsewhere. */
function safeBottom() {
  if (!safeEl) {
    safeEl = document.createElement('div');
    safeEl.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
    document.body.appendChild(safeEl);
  }
  return safeEl.offsetHeight;
}

type Quality = 'high' | 'low';

interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: number; rig: boolean }
interface Anim { fp: THREE.Vector3; fq: THREE.Quaternion; fs: number; t0: number; dur: number; lift: number; bounce: boolean; out?: boolean }
interface TileObj {
  id: number; k: number; idx: number;
  g: THREE.Group;
  face: THREE.Mesh; back: THREE.Mesh;
  halo: THREE.Mesh | null;
  pose: Pose | null; // target
  anim: Anim | null;
  shown: boolean;
  slot: number;
  sw: { fp: THREE.Vector3; fq: THREE.Quaternion; fs: number; mp: THREE.Vector3; q1: THREE.Quaternion; pre: boolean; to: THREE.Vector3; t0: number; d: number } | null; // sweep into the hole
  mine: boolean;
  can: boolean;
  tap: boolean; // pickable although not in my hand (the wall tile to draw, a claimable discard)
  glow: string | null;
  label: HTMLElement | null;
  delay: number;
}

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const qYaw = (s: number) => new THREE.Quaternion().setFromAxisAngle(Y, (s * Math.PI) / 2);
const qx = (deg: number) => new THREE.Quaternion().setFromAxisAngle(X, (deg * Math.PI) / 180);
const easeIO = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
// ease out: hand tiles sliding aside start at speed, so a retarget mid-slide never stalls
const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);
// ease out with a small overshoot: the settle bump when a wall locks into place
const easeBack = (u: number) => { const c = 1.6; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); };
// auto-table timeline (seconds from the start of the rise)
const RISE = { open: 0.25, first: 0.55, gap: 0.14, dur: 0.55, close: 0.2 };
const HUB_R = 2.6; // the round centre hub (lifts like a real auto table)
const HUB_LIFT = 0.95;
const SWEEP = { up: 0.3, wave: 0.16, side: 0.04, drop: 0.2, down: 0.2 }; // hub up, tiles slide into the hole in waves, hub down
const RISE_END = RISE.first + RISE.gap * 3 + RISE.dur + RISE.close;
// dice dome in the middle of the hub
const DOME_R = 1.35, DIE = 0.72;
const DICE_REST: [number, number][] = [[-0.43, 0.06], [0.43, -0.05]];
/** value -> face normal (opposite faces add up to 7) */
const DIE_FACES: [number, THREE.Vector3][] = [
  [1, new THREE.Vector3(0, 1, 0)], [6, new THREE.Vector3(0, -1, 0)], [2, new THREE.Vector3(1, 0, 0)],
  [5, new THREE.Vector3(-1, 0, 0)], [3, new THREE.Vector3(0, 0, 1)], [4, new THREE.Vector3(0, 0, -1)],
];
/** orientation that puts face `v` on top, turned `yaw` radians */
function diceFaceUp(v: number, yaw: number) {
  const n = DIE_FACES.find(([k]) => k === v)![1];
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(new THREE.Quaternion().setFromUnitVectors(n, new THREE.Vector3(0, 1, 0)));
}
const DROP = 1.9; // how far below the felt the walls start

/** Seat-local (lateral, height, radial) to world. Lateral grows to the owner's right; radial grows away from the centre. */
function seatPos(s: number, lx: number, y: number, lr: number) {
  const a = (s * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a);
  return new THREE.Vector3(lx * c + lr * sn, y, -lx * sn + lr * c);
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

/** Seated friends behind the far hands in Seat view (seat 1 right, 2 across, 3 left). */
// seated friends: chibi size, just behind the table edge (lx: along their side, toward the far end for the side seats).
// The art is full body on a cushion; `paw`: height of the front paws' lower edge, as a fraction of the sprite height.
const CAST: Record<number, { name: string; h: number; lx: number; paw: number }> = {
  1: { name: 'ollie', h: 5.6, lx: 6.5, paw: 0.35 }, 2: { name: 'suzu', h: 4.0, lx: 0, paw: 0.23 }, 3: { name: 'pon', h: 4.9, lx: -6.5, paw: 0.28 },
};
const CAST_R = FELT + RIM + 0.45; // radial distance: behind the rim, so the table edge hides the lower body
const RIM_TOP = 0.48;
/** Foot of a seated friend's sprite: below the rim, so the paws sit at the table edge and the table hides the lap and cushion. */
const castBase = (s: number, y = 0) => seatPos(s, CAST[s].lx, RIM_TOP - CAST[s].h * CAST[s].paw + castLift[s] + y, CAST_R);
/** Per seat: how far a friend sits up so the paws clear the tiles in front of them from the current camera (Seat view). */
const castLift = [0, 0, 0, 0];
type CastObj = { sp: THREE.Sprite; idle: THREE.Texture; happy: THREE.Texture; shadow: THREE.Mesh; h: number; ar: number; react: number; cheer: number };
export type View = 'seat' | 'top';

export class Table3D {
  root: HTMLElement;
  /** camera: low behind my hand looking across ('seat') or high over the table ('top') */
  view: View = 'top';
  private cast = new Map<number, CastObj>();
  private castFade = 0;
  private fovWant = 32;
  L!: Layout;
  onTileClick: (id: number) => void = () => {};
  onTileHover: (id: number | null) => void = () => {};
  /** a hand tile was dragged to a new place (index in the hand, left to right) */
  onReorder: (id: number, to: number) => void = () => {};
  /** a hand tile was flicked or dragged up toward the table */
  onFlick: (id: number) => void = () => {};
  /** hand tile being dragged sideways: rig x of the pointer */
  private drag: { id: number; x: number; y: number; to: number; off: number } | null = null;
  /** the dragged tile's pose (set by render, applied every frame so it tracks the pointer 1:1) and where it was grabbed */
  private dragPose: Pose | null = null;
  private dragFrom: { p: THREE.Vector3; s: number } | null = null;
  private dragDirty = false;
  private dragStartReal = 0;
  private press: { id: number; x0: number; y0: number; t0: number; mode: '' | 'move' | 'up' | 'pull'; pid: number } | null = null;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.5, 200);
  private rig = new THREE.Group();
  private tiles = new Map<number, TileObj>();
  private order: TileObj[] = [];
  private ivoryIM: THREE.InstancedMesh;
  private backIM: THREE.InstancedMesh;
  // tiles held in the hand rig near the camera: same look, but they cast no shadow on the table
  private ivoryRig: THREE.InstancedMesh;
  private backRig: THREE.InstancedMesh;
  private ivoryMat: THREE.MeshPhysicalMaterial;
  private backMat: THREE.MeshPhysicalMaterial;
  private faceMat: THREE.MeshStandardMaterial;
  private backDecalMat: THREE.MeshStandardMaterial;
  private faceGeo: THREE.PlaneGeometry[] = [];
  private backGeo: THREE.PlaneGeometry;
  private haloGeo = new THREE.PlaneGeometry(1.55, 1.95);
  private haloTex: THREE.Texture;
  /** soft light behind the wall tile to draw by hand */
  private drawGlow!: THREE.Sprite;
  private ivoryOff = new THREE.Matrix4().makeTranslation(0, 0.14, 0);
  private backOff = new THREE.Matrix4().makeTranslation(0, -0.25, 0);
  private feltMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshPhysicalMaterial;
  private consoleCanvas = document.createElement('canvas');
  private consoleTex: THREE.CanvasTexture;
  private consoleKey = '';
  private spot: THREE.SpotLight;
  private flare: THREE.PointLight;
  private lanternLight: THREE.PointLight;
  private marker: THREE.Mesh;
  private dust: THREE.Points;
  private steam: THREE.Sprite[] = [];
  private petals: THREE.InstancedMesh;
  private petalState: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; life: number }[] = [];
  private badges: HTMLElement[] = [];
  private labelLayer: HTMLElement;
  private ray = new THREE.Raycaster();
  private hoverId: number | null = null;
  private camBase = { pos: new THREE.Vector3(0, 30, 20), look: new THREE.Vector3() };
  private camCur = { pos: new THREE.Vector3(0, 30, 20), look: new THREE.Vector3() };
  private rigInfo = { D: 10, vh: 1, vw: 1, sH: 1, bottom: 0, land: true };
  private quality: Quality = 'high';
  private theme: Theme | null = null;
  private themeJob = 0;
  private lastDiscardId: number | null = null;
  private winAt = -1;
  // auto-table: the console sinks, slots open, the walls rise out of the felt
  private hub = new THREE.Group();
  private hubGlow!: THREE.Mesh;
  private hubY = 0; // current lift
  private hubUp = false;
  private sweepAt = -1;
  private sweepEnd = -1;
  private slots: THREE.Mesh[] = [];
  private riseAt = -1;
  // animation clock in seconds; timeScale < 1 gives slow motion (preview capture)
  private clock = 0;
  private lastReal = -1;
  timeScale = 1;
  private winSeat = 0;
  private game: Game | null = null;
  private uiState: UIState | null = null;
  private tmpM = new THREE.Matrix4();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(root: HTMLElement) {
    this.root = root;
    root.innerHTML = '';
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.domElement.className = 'gl';
    root.appendChild(r.domElement);
    // GPU reset (Android Chrome reclaiming the GPU process, a backgrounded tab): three.js re-uploads textures from their
    // source canvases, but those can come back blank (black felt, empty tile faces). Redraw them from scratch.
    r.domElement.addEventListener('webglcontextrestored', () => {
      const n = this.feltMat.normalMap;
      if (n) { n.image = weaveNormal(); n.needsUpdate = true; }
      if (this.theme) this.applyTheme(this.theme);
    });
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'lbls';
    root.appendChild(this.labelLayer);
    for (let s = 0; s < 4; s++) {
      const b = document.createElement('div');
      b.className = `badge seat${s}`;
      root.appendChild(b);
      this.badges.push(b);
    }
    document.body.classList.add('gl3d');

    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    this.scene.add(this.camera);
    this.camera.add(this.rig);

    // ---- lights
    this.scene.add(new THREE.HemisphereLight(0xfff0dc, 0x2a1d18, 0.55));
    const spot = new THREE.SpotLight(0xffe2b8, 2.6, 0, 0.62, 0.75, 0);
    spot.position.set(1.5, 24, 6);
    spot.target.position.set(0, 0, 0.5);
    spot.castShadow = true;
    spot.shadow.bias = -0.0006;
    spot.shadow.normalBias = 0.02;
    spot.shadow.camera.near = 8; spot.shadow.camera.far = 40;
    this.scene.add(spot, spot.target);
    this.spot = spot;
    const rimL = new THREE.DirectionalLight(0xbfd4ff, 0.35);
    rimL.position.set(-6, 8, -16);
    this.scene.add(rimL);
    const key2 = new THREE.DirectionalLight(0xffe7c4, 0.5);
    key2.position.set(4, 10, 14);
    this.scene.add(key2);
    this.flare = new THREE.PointLight(0xffc870, 0, 16, 1.6);
    this.flare.position.set(0, 4, 0);
    this.scene.add(this.flare);

    // ---- table
    this.feltMat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0 });
    const nTex = new THREE.CanvasTexture(weaveNormal());
    nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping;
    nTex.repeat.set(60, 60);
    this.feltMat.normalMap = nTex;
    this.feltMat.normalScale.set(0.45, 0.45);
    const felt = new THREE.Mesh(new THREE.PlaneGeometry(FELT * 2, FELT * 2), this.feltMat);
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.scene.add(felt);

    this.woodMat = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.28 });
    const rimGeoA = new RoundedBoxGeometry(FELT * 2 + RIM * 2, 0.6, RIM, 3, 0.18);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(rimGeoA, this.woodMat);
      const p = seatPos(i, 0, 0.18, FELT + RIM / 2 - 0.02);
      m.position.copy(p);
      m.quaternion.copy(qYaw(i));
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m);
    }
    // darker inner bevel where the felt meets the wood
    const lipMat = new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.8 });
    const lipGeo = new THREE.BoxGeometry(FELT * 2, 0.16, 0.22);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(lipGeo, lipMat);
      m.position.copy(seatPos(i, 0, 0.05, FELT - 0.06));
      m.quaternion.copy(qYaw(i));
      this.scene.add(m);
    }
    const brass = new THREE.MeshPhysicalMaterial({ color: 0xd9ae55, metalness: 1, roughness: 0.32, clearcoat: 0.3 });
    const capGeo = new RoundedBoxGeometry(RIM + 0.35, 0.7, RIM + 0.35, 3, 0.16);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const m = new THREE.Mesh(capGeo, brass);
      m.position.set(sx * (FELT + RIM / 2), 0.25, sz * (FELT + RIM / 2));
      m.castShadow = true;
      this.scene.add(m);
    }
    const body = new THREE.Mesh(new THREE.BoxGeometry(FELT * 2 + RIM * 2 - 0.3, 3, FELT * 2 + RIM * 2 - 0.3), new THREE.MeshStandardMaterial({ color: 0x2e1c13, roughness: 0.8 }));
    body.position.y = -1.55;
    this.scene.add(body);

    // centre console
    this.consoleCanvas.width = this.consoleCanvas.height = 512;
    this.consoleTex = new THREE.CanvasTexture(this.consoleCanvas);
    this.consoleTex.colorSpace = THREE.SRGBColorSpace;
    this.consoleTex.anisotropy = 8;
    // round hub: a wooden disc with the console face on top, on a dark column, over a dark hole
    const hole = new THREE.Mesh(new THREE.CircleGeometry(HUB_R + 0.14, 64), new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 0.9 }));
    hole.rotation.x = -Math.PI / 2;
    hole.position.y = 0.008;
    hole.receiveShadow = true;
    this.scene.add(hole);
    const glowC = document.createElement('canvas');
    glowC.width = glowC.height = 128;
    const gx = glowC.getContext('2d')!;
    const gg = gx.createRadialGradient(64, 64, 40, 64, 64, 64);
    gg.addColorStop(0, 'rgba(255,200,120,0)'); gg.addColorStop(0.55, 'rgba(255,200,120,.9)'); gg.addColorStop(1, 'rgba(255,200,120,0)');
    gx.fillStyle = gg; gx.fillRect(0, 0, 128, 128);
    this.hubGlow = new THREE.Mesh(new THREE.PlaneGeometry((HUB_R + 1.1) * 2, (HUB_R + 1.1) * 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(glowC), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.hubGlow.rotation.x = -Math.PI / 2;
    this.hubGlow.position.y = 0.014;
    this.scene.add(this.hubGlow);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.05, 2.4, 32), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.5, metalness: 0.4 }));
    column.position.y = -1.2;
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(HUB_R, HUB_R, 0.4, 72), this.woodMat);
    disc.position.y = 0.2;
    disc.castShadow = true; disc.receiveShadow = true;
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(HUB_R - 0.02, 0.05, 8, 72), new THREE.MeshPhysicalMaterial({ color: 0xd9ae55, metalness: 1, roughness: 0.3 }));
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.4;
    const top = new THREE.Mesh(new THREE.CircleGeometry(HUB_R - 0.08, 72), new THREE.MeshStandardMaterial({ map: this.consoleTex, roughness: 0.35, metalness: 0.1, transparent: true }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.405;
    this.hub.add(column, disc, rimRing, top);
    this.buildDice();
    this.scene.add(this.hub);
    // the slots the walls rise out of: a dark recessed slit along each wall line, hidden until a shuffle
    const sc = document.createElement('canvas');
    sc.width = 8; sc.height = 64;
    const sx = sc.getContext('2d')!;
    const sg = sx.createLinearGradient(0, 0, 0, 64);
    sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(0.18, 'rgba(0,0,0,.75)'); sg.addColorStop(0.5, 'rgba(0,0,0,.95)');
    sg.addColorStop(0.82, 'rgba(0,0,0,.75)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    sx.fillStyle = sg; sx.fillRect(0, 0, 8, 64);
    const slotGeo = new THREE.PlaneGeometry(18 * 1.02 + 0.3, TL + 0.3);
    slotGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(slotGeo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), color: 0x140c08, transparent: true, opacity: 0, depthWrite: false }));
      m.position.copy(seatPos(i, -0.9, 0.012, WALL_R));
      m.quaternion.copy(qYaw(i));
      m.visible = false;
      this.slots.push(m);
      this.scene.add(m);
    }

    // ---- tiles (bodies instanced, decals per tile)
    this.ivoryMat = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoat: 0.55, clearcoatRoughness: 0.22, sheen: 0.2 });
    this.backMat = new THREE.MeshPhysicalMaterial({ roughness: 0.28, clearcoat: 0.85, clearcoatRoughness: 0.15 });
    this.ivoryIM = new THREE.InstancedMesh(new RoundedBoxGeometry(TW, 0.52, TL, 4, 0.11), this.ivoryMat, 144);
    this.backIM = new THREE.InstancedMesh(new RoundedBoxGeometry(TW, 0.3, TL, 4, 0.11), this.backMat, 144);
    this.ivoryRig = new THREE.InstancedMesh(this.ivoryIM.geometry, this.ivoryMat, 144);
    this.backRig = new THREE.InstancedMesh(this.backIM.geometry, this.backMat, 144);
    for (const im of [this.ivoryIM, this.backIM, this.ivoryRig, this.backRig]) {
      im.castShadow = im === this.ivoryIM || im === this.backIM; im.receiveShadow = true;
      im.frustumCulled = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < 144; i++) im.setMatrixAt(i, this.zero);
      this.scene.add(im);
    }
    this.faceMat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.backDecalMat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const fw = 0.9, fh = fw * 74 / 60;
    for (let k = 0; k < 42; k++) {
      const geo = new THREE.PlaneGeometry(fw, fh);
      const c = k % ATLAS_COLS, rr = Math.floor(k / ATLAS_COLS);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (c + uv.getX(i)) / ATLAS_COLS, 1 - (rr + 1 - uv.getY(i)) / ATLAS_ROWS);
      }
      this.faceGeo.push(geo);
    }
    this.backGeo = new THREE.PlaneGeometry(0.94, 1.26);
    this.haloTex = new THREE.CanvasTexture(glowSprite());
    this.drawGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.haloTex, color: 0xffd76a, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
    this.drawGlow.renderOrder = 2;
    this.drawGlow.visible = false;
    this.scene.add(this.drawGlow);

    // last-discard marker
    this.marker = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 4), new THREE.MeshStandardMaterial({ color: 0xf1c24c, emissive: 0x8a5a10, roughness: 0.3, metalness: 0.4 }));
    this.marker.rotation.x = Math.PI;
    this.marker.visible = false;
    this.scene.add(this.marker);

    // ---- props, ambience
    this.lanternLight = new THREE.PointLight(0xffa850, 0, 9, 1.4);
    this.buildProps();
    this.buildCast();
    const dotTex = new THREE.CanvasTexture(softDot());
    const n = 140, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 26; pos[i * 3 + 1] = Math.random() * 9 + 0.5; pos[i * 3 + 2] = (Math.random() - 0.5) * 26; }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.09, map: dotTex, color: 0xffe0a8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.dust);
    const stMat = new THREE.SpriteMaterial({ map: dotTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    for (let i = 0; i < 10; i++) { const sp = new THREE.Sprite(stMat.clone()); this.steam.push(sp); this.scene.add(sp); }
    const petalMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(petalSprite()), transparent: true, side: THREE.DoubleSide, depthWrite: false });
    this.petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.32, 0.32), petalMat, 90);
    this.petals.frustumCulled = false;
    const pc = [0xffb7c5, 0xffd36e, 0xfff3e0, 0xff8fa8];
    for (let i = 0; i < 90; i++) { this.petals.setMatrixAt(i, this.zero); this.petals.setColorAt(i, new THREE.Color(pc[i % 4])); }
    this.scene.add(this.petals);

    // ---- input
    const cv = r.domElement;
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.press) return;
      const id = this.pick(e);
      cv.style.cursor = id !== null && this.tiles.get(id)?.can ? 'pointer' : '';
      if (id !== this.hoverId) { this.hoverId = id; this.onTileHover(id); }
    });
    cv.addEventListener('pointerleave', () => { this.hoverId = null; this.onTileHover(null); });
    // tap = click; drag a hand tile sideways to move it, up to discard; drag the glowing wall tile to draw it
    cv.addEventListener('pointerdown', (e) => {
      if (this.press || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const id = this.pick(e);
      if (id === null) return;
      this.press = { id, x0: e.clientX, y0: e.clientY, t0: performance.now(), mode: '', pid: e.pointerId };
      try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    });
    cv.addEventListener('pointermove', (e) => {
      const pr = this.press;
      if (!pr || e.pointerId !== pr.pid) return;
      const dx = e.clientX - pr.x0, dy = e.clientY - pr.y0;
      const o = this.tiles.get(pr.id);
      if (!o) return;
      if (!pr.mode && Math.hypot(dx, dy) > 10) {
        if (o.tap) pr.mode = 'pull';
        else if (o.mine && o.pose?.rig) pr.mode = -dy > Math.abs(dx) * 1.2 && o.can ? 'up' : 'move';
      }
      if (pr.mode === 'move' || pr.mode === 'up') {
        const R = this.rigInfo, rect = cv.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width - 0.5) * R.vw / this.rig.scale.x;
        const y = (-dy / rect.height) * R.vh / this.rig.scale.y;
        if (!this.drag) {
          // keep the grab point under the finger: the tile centre stays at the same offset from the pointer
          const tx = o.g.parent === this.rig ? o.g.position.x : x;
          this.drag = { id: pr.id, x, y: 0, to: -1, off: tx - x };
          this.dragStartReal = performance.now() / 1000;
          this.dragFrom = { p: o.g.position.clone(), s: o.g.scale.x };
        }
        this.drag.x = x;
        this.drag.y = pr.mode === 'up' ? Math.max(0, y) : Math.max(0, Math.min(y, TL * R.sH * 0.4));
        // re-layout once per frame, not per pointer event
        this.dragDirty = true;
      }
    });
    const release = (e: PointerEvent, cancel = false) => {
      const pr = this.press;
      if (!pr || e.pointerId !== pr.pid) return;
      this.press = null;
      const drag = this.drag;
      this.drag = null; this.dragPose = null; this.dragFrom = null; this.dragDirty = false;
      const dy = e.clientY - pr.y0, dt = performance.now() - pr.t0;
      const o = this.tiles.get(pr.id);
      if (cancel) { if (drag && this.game && this.uiState) this.render(this.game, this.uiState); return; }
      if (!pr.mode) { this.onTileClick(pr.id); return; }
      if (pr.mode === 'pull') { if (dy > 24 || Math.abs(e.clientX - pr.x0) > 24) this.onTileClick(pr.id); return; }
      // flick: a quick or long pull upward over the table
      const H = this.L.H;
      if (o?.can && (dy < -H * 0.16 || (dy < -H * 0.06 && dt < 260)) && pr.mode === 'up') { this.onFlick(pr.id); return; }
      if (drag && drag.to >= 0) this.onReorder(pr.id, drag.to);
      else if (this.game && this.uiState) this.render(this.game, this.uiState);
    };
    cv.addEventListener('pointerup', (e) => release(e));
    cv.addEventListener('pointercancel', (e) => release(e, true));

    this.setQuality('high');
    const loop = (now: number) => { this.frame(now / 1000); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ props
  // ------------------------------------------------------------ dice dome (centre hub, like an auto table)
  private dice: THREE.Group[] = [];
  private diceRoll: { t0: number; dur: number; from: { a: number; w: number; axis: THREE.Vector3 }[]; q: THREE.Quaternion[] } | null = null;
  private diceQ: THREE.Quaternion[] = [];

  private buildDice() {
    const y0 = 0.405;
    // a low clear glass dome on a brass ring
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(DOME_R, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    );
    dome.scale.y = 0.8;
    dome.position.y = y0;
    dome.renderOrder = 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(DOME_R, 0.045, 8, 64), new THREE.MeshPhysicalMaterial({ color: 0xd9ae55, metalness: 1, roughness: 0.3 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y0 + 0.02;
    const bed = new THREE.Mesh(new THREE.CircleGeometry(DOME_R - 0.02, 48), new THREE.MeshStandardMaterial({ color: 0x1a2a26, roughness: 0.85 }));
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = y0 + 0.004;
    bed.receiveShadow = true;
    this.hub.add(bed, ring, dome);
    // two dice, one red, one blue, with ivory pips (geometry, so nothing to redraw after a GPU reset)
    const pipGeo = new THREE.CircleGeometry(DIE * 0.1, 16);
    const pipMat = new THREE.MeshStandardMaterial({ color: 0xfff6e6, roughness: 0.5 });
    const P = DIE * 0.25;
    const layouts: Record<number, [number, number][]> = {
      1: [[0, 0]], 2: [[-P, -P], [P, P]], 3: [[-P, -P], [0, 0], [P, P]], 4: [[-P, -P], [P, -P], [-P, P], [P, P]],
      5: [[-P, -P], [P, -P], [0, 0], [-P, P], [P, P]], 6: [[-P, -P], [-P, 0], [-P, P], [P, -P], [P, 0], [P, P]],
    };
    [0xc8442f, 0x2f5fa8].forEach((col, i) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new RoundedBoxGeometry(DIE, DIE, DIE, 3, DIE * 0.16), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.32, clearcoat: 0.6 }));
      body.castShadow = true;
      g.add(body);
      for (const [v, n] of DIE_FACES) {
        // face frame: normal n, two in-plane axes
        const a = Math.abs(n.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const b = new THREE.Vector3().crossVectors(n, a);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        for (const [u, w] of layouts[v]) {
          const m = new THREE.Mesh(pipGeo, pipMat);
          m.position.copy(n).multiplyScalar(DIE / 2 + 0.002).addScaledVector(a, u).addScaledVector(b, w);
          m.quaternion.copy(q);
          g.add(m);
        }
      }
      g.position.set(DICE_REST[i][0], y0 + DIE / 2, DICE_REST[i][1]);
      const q0 = diceFaceUp(i ? 2 : 5, i * 0.6);
      g.quaternion.copy(q0);
      this.diceQ.push(q0);
      this.dice.push(g);
      this.hub.add(g);
    });
  }

  /** Roll the two dice inside the dome; they settle showing `vals`. Returns the length in ms. */
  rollDice(vals: [number, number]) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dur = calm ? 0.01 : 1.5;
    this.diceQ = vals.map((v, i) => diceFaceUp(v, (Math.random() - 0.5) * 0.5 + i * 0.15));
    this.diceRoll = {
      t0: this.clock, dur,
      from: [0, 1].map((i) => ({ a: Math.random() * Math.PI * 2 + i * Math.PI, w: (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 2), axis: new THREE.Vector3(Math.random() - 0.5, 0.4, Math.random() - 0.5).normalize() })),
      q: this.diceQ.map((q) => q.clone()),
    };
    return Math.round(dur * 1000 / this.timeScale) + 250;
  }

  private frameDice(now: number) {
    const r = this.diceRoll;
    if (!r) return;
    const u = Math.min(1, (now - r.t0) / r.dur);
    const e = easeOut(u);
    const y0 = 0.405 + DIE / 2;
    this.dice.forEach((g, i) => {
      const f = r.from[i];
      // swirl in toward the rest spot, a few shrinking hops, and a tumble that slows to the final face
      const rad = 0.22 * (1 - e);
      const ang = f.a + f.w * e;
      g.position.set(DICE_REST[i][0] + Math.cos(ang) * rad, y0 + Math.abs(Math.sin(e * Math.PI * 3)) * 0.13 * (1 - e), DICE_REST[i][1] + Math.sin(ang) * rad);
      g.quaternion.copy(r.q[i]).premultiply(new THREE.Quaternion().setFromAxisAngle(f.axis, (1 - e) * Math.PI * 5));
    });
    if (u >= 1) this.diceRoll = null;
  }

  private buildCast() {
    const loader = new THREE.TextureLoader();
    const shadowTex = new THREE.CanvasTexture(softDot());
    for (const [seat, c] of Object.entries(CAST)) {
      const s = Number(seat);
      const load = (k: string) => { const tx = loader.load(`art/seat_${c.name}_${k}.webp`, () => this.sizeCast()); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx; };
      const idle = load('idle'), happy = load('happy');
      // drawn only where no part of the table is (stencil 1, see markOccluders): the friends always sit behind the
      // rail, walls and hands, even where the far corner of the table lies deeper than the sprite
      const mat = new THREE.SpriteMaterial({
        map: idle, color: 0xf4ebe0, transparent: true, depthWrite: false, opacity: 0,
        stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
      });
      const sp = new THREE.Sprite(mat);
      sp.center.set(0.5, 0);
      sp.renderOrder = 1;
      sp.visible = false;
      this.scene.add(sp);
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.rotation.z = (s * Math.PI) / 2;
      // contact shadow on the rim, under the paws
      shadow.scale.set(c.h * 0.75, 1.0, 1);
      shadow.position.copy(seatPos(s, c.lx, RIM_TOP + 0.01, FELT + RIM * 0.6));
      this.scene.add(shadow);
      this.cast.set(s, { sp, idle, happy, shadow, h: c.h, ar: 0.5, react: -9, cheer: 0 });
    }
  }

  private sizeCast() {
    let refit = false;
    for (const c of this.cast.values()) {
      const arOf = (t: THREE.Texture) => { const img = t.image as HTMLImageElement | undefined; return img && img.width ? img.width / img.height : 0; };
      const ar = arOf(c.sp.material.map!) || 1;
      c.sp.scale.set(c.h * ar, c.h, 1);
      // widest pose: counts for the HUD-button keep-out, so refit when it changes
      const wide = Math.max(arOf(c.idle), arOf(c.happy), 0.5);
      if (wide !== c.ar) { c.ar = wide; refit = true; }
    }
    if (refit && this.L) this.resize(this.L.W, this.L.H);
  }

  /** A seated friend reacts: a quick bounce, and the happy face for a moment (or for good on a win). */
  react(seat: number, happy = false) {
    const c = this.cast.get(seat);
    if (!c) return;
    c.react = this.clock;
    if (happy) c.cheer = this.clock + 1.4;
  }

  /** Switch camera; the move is tweened by the per-frame camera lerp. */
  setView(v: View) {
    if (v === this.view) return;
    this.view = v;
    this.resize(this.L.W, this.L.H, true);
  }

  private buildProps() {
    const s = this.scene;
    const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xe9efe6, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
    const celadon = new THREE.MeshPhysicalMaterial({ color: 0x8fb8a3, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 });
    const shadowed = (m: THREE.Object3D) => { m.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return m; };
    // teapot + cups, far right corner
    const pot = new THREE.Mesh(new TeapotGeometry(0.62, 8), celadon);
    pot.position.set(11.6, 0.62 * 0.78, -11.9);
    pot.rotation.y = -2.4;
    s.add(shadowed(pot));
    const cupGeo = new THREE.LatheGeometry([[0, 0], [0.32, 0], [0.36, 0.06], [0.44, 0.5], [0.47, 0.62], [0.43, 0.62], [0.4, 0.5], [0.3, 0.1], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
    for (const [x, z] of [[10.2, -12.6], [12.4, -10.4]]) {
      const cup = new THREE.Mesh(cupGeo, ceramic);
      cup.position.set(x, 0, z);
      s.add(shadowed(cup));
      const tea = new THREE.Mesh(new THREE.CircleGeometry(0.41, 24), new THREE.MeshStandardMaterial({ color: 0x9a6a1f, roughness: 0.15 }));
      tea.rotation.x = -Math.PI / 2; tea.position.set(x, 0.5, z);
      s.add(tea);
    }
    // snack plate with mochi, near right corner
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.8, 0.12, 40), ceramic);
    plate.position.set(11.9, 0.06, 11.4);
    s.add(shadowed(plate));
    const mochiCols = [0xf6c9d3, 0xf7f2e6, 0xb7d59b];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), new THREE.MeshPhysicalMaterial({ color: mochiCols[i], roughness: 0.55, sheen: 0.6 }));
      m.scale.y = 0.72;
      const a = i * 2.1;
      m.position.set(11.9 + Math.cos(a) * 0.42, 0.33, 11.4 + Math.sin(a) * 0.42);
      s.add(shadowed(m));
    }
    // small plant, near left corner
    const potM = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.45, 0.9, 28), new THREE.MeshPhysicalMaterial({ color: 0xc4673f, roughness: 0.6 }));
    potM.position.set(-11.9, 0.45, 11.5);
    s.add(shadowed(potM));
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4f8a4a, roughness: 0.55 });
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), leafMat);
      const a = i * 0.7;
      leaf.scale.set(0.55, 1.6, 0.28);
      leaf.position.set(-11.9 + Math.cos(a) * 0.32, 1.25 + (i % 3) * 0.2, 11.5 + Math.sin(a) * 0.32);
      leaf.rotation.set(Math.sin(a) * 0.6, a, Math.cos(a) * 0.6);
      s.add(shadowed(leaf));
    }
    // lantern, far left corner
    const lan = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.SphereGeometry(0.75, 28, 18), new THREE.MeshStandardMaterial({ color: 0xe0603a, emissive: 0xff7a38, emissiveIntensity: 0.9, roughness: 0.7 }));
    paper.scale.y = 1.15;
    paper.position.y = 1.3;
    const capMat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.5 });
    const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.18, 20), capMat); cap1.position.y = 2.18;
    const cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.36, 0.18, 20), capMat); cap2.position.y = 0.42;
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.55, 0.34, 24), capMat); stand.position.y = 0.17;
    lan.add(paper, cap1, cap2, stand);
    lan.position.set(-11.8, 0, -11.8);
    s.add(shadowed(lan));
    this.lanternLight.position.set(-11.8, 1.4, -11.8);
    s.add(this.lanternLight);
  }

  // ------------------------------------------------------------ theme / quality
  setQuality(q: Quality) {
    this.quality = q;
    const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : 1.25);
    this.renderer.setPixelRatio(dpr);
    this.renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    const sz = q === 'high' ? 2048 : 1024;
    this.spot.shadow.mapSize.set(sz, sz);
    this.spot.shadow.map?.dispose();
    this.spot.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    this.dust.visible = q === 'high';
    if (this.theme) this.applyTheme(this.theme);
  }

  applyTheme(th: Theme) {
    this.theme = th;
    const job = ++this.themeJob;
    this.ivoryMat.color.set(th.face);
    this.backMat.color.set(th.back);
    const fs = this.quality === 'high' ? 2048 : 1024;
    const ft = new THREE.CanvasTexture(feltTexture(th, fs));
    ft.colorSpace = THREE.SRGBColorSpace;
    ft.anisotropy = 8;
    this.feltMat.map?.dispose();
    this.feltMat.map = ft;
    this.feltMat.needsUpdate = true;
    const wt = new THREE.CanvasTexture(woodTexture(th.wood));
    wt.colorSpace = THREE.SRGBColorSpace;
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
    this.woodMat.map?.dispose();
    this.woodMat.map = wt;
    this.woodMat.color.set(0xffffff);
    this.woodMat.needsUpdate = true;
    this.consoleKey = '';
    void Promise.all([glyphAtlas(th, this.quality === 'high' ? 1 : 0.5), backTexture(th)]).then(([a, b]) => {
      if (job !== this.themeJob) return;
      const at = new THREE.CanvasTexture(a);
      at.colorSpace = THREE.SRGBColorSpace; at.anisotropy = 8;
      this.faceMat.map?.dispose(); this.faceMat.map = at; this.faceMat.needsUpdate = true;
      const bt = new THREE.CanvasTexture(b);
      bt.colorSpace = THREE.SRGBColorSpace;
      this.backDecalMat.map?.dispose(); this.backDecalMat.map = bt; this.backDecalMat.needsUpdate = true;
    });
  }

  /** Felt as an image (customizer preview). */
  feltPreview(th: Theme, size = 512) {
    return feltTexture(th, size).toDataURL('image/jpeg', 0.85);
  }

  // ------------------------------------------------------------ tiles
  reset(ids: { id: number; k: number }[]) {
    for (const o of this.tiles.values()) { o.g.removeFromParent(); o.label?.remove(); }
    this.tiles.clear();
    this.order = [];
    this.marker.visible = false;
    this.winAt = -1;
    this.labelLayer.style.visibility = '';
    ids.forEach(({ id, k }, i) => {
      const g = new THREE.Group();
      const face = new THREE.Mesh(this.faceGeo[k], this.faceMat);
      face.rotation.x = -Math.PI / 2;
      face.position.y = TT / 2 + 0.004;
      const back = new THREE.Mesh(this.backGeo, this.backDecalMat);
      back.rotation.x = Math.PI / 2;
      back.position.y = -TT / 2 - 0.004;
      g.add(face, back);
      this.scene.add(g);
      const o: TileObj = { id, k, idx: i, g, face, back, halo: null, pose: null, anim: null, sw: null, shown: true, slot: i, mine: false, can: false, tap: false, glow: null, label: null, delay: 0 };
      const p = this.wallPose(i);
      g.position.copy(p.p); g.quaternion.copy(p.q);
      o.pose = p;
      this.tiles.set(id, o);
      this.order.push(o);
    });
    for (let i = ids.length; i < 144; i++) for (const im of [this.ivoryIM, this.backIM, this.ivoryRig, this.backRig]) im.setMatrixAt(i, this.zero);
  }

  /** Online guests: a tile that was sent face down is now known. */
  setKind(id: number, k: number) {
    const o = this.tiles.get(id);
    if (!o || o.k === k) return;
    o.k = k;
    o.face.geometry = this.faceGeo[k];
  }

  /**
   * End of a hand: the console sinks and every tile on the table slides into the centre hole.
   * Returns how long it takes (ms).
   */
  sweep(): number {
    this.marker.visible = false;
    this.hubUp = true;
    this.sweepAt = this.clock;
    // calm, like a real table: hands lie down first, then the tiles slide over the felt into the hole in
    // waves from the inside out (discards, wall, hands and melds), side by side, so nothing crosses a stack
    const dirs = [0, 1, 2, 3].map((i) => seatPos(i, 0, 0, 1));
    let end = this.clock;
    // own hand, left to right, so it can be laid out on the felt in order
    const rig = this.order.filter((o) => o.g.parent !== this.scene).sort((p, q) => p.g.getWorldPosition(new THREE.Vector3()).x - q.g.getWorldPosition(new THREE.Vector3()).x);
    const rnd = (n: number) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
    for (const o of this.order) {
      const ri = rig.indexOf(o);
      if (ri >= 0) this.scene.attach(o.g);
      const fp = o.g.position.clone();
      let side = 0, best = -Infinity;
      dirs.forEach((d, i) => { const v = d.x * fp.x + d.z * fp.z; if (v > best) { best = v; side = i; } });
      const inWall = o.pose !== null && !o.pose.rig && Math.abs(best - WALL_R) < 0.6 && o.pose.q.equals(this.wallPose(o.slot).q);
      const group = ri >= 0 || best > WALL_R + 0.8 ? 2 : inWall ? 1 : 0;
      // hands tip over face down where they are; the own hand lies down in a row on the felt at the seat edge
      const pre = group === 2;
      if (ri >= 0) side = 0;
      const mp = ri >= 0 ? seatPos(0, (ri - (rig.length - 1) / 2) * 1.03, TT / 2, HAND_R - 1.6) : fp.clone();
      if (pre) mp.y = TT / 2;
      const q1 = pre ? qYaw(side).multiply(qx(180)) : o.g.quaternion.clone();
      // a wall stack (both layers) moves as one piece; tiles keep their height and slide flat into the hole
      const key = inWall ? Math.floor(o.slot / 2) + 1 : o.id + 500;
      const a = Math.atan2(mp.z, mp.x) + (rnd(key) - 0.5) * 0.25, r = 0.5 + rnd(key + 0.37) * 1.3;
      const to = new THREE.Vector3(Math.cos(a) * r, -1.6, Math.sin(a) * r);
      const dist = Math.hypot(mp.x - to.x, mp.z - to.z);
      const t0 = this.clock + SWEEP.up + group * SWEEP.wave + side * SWEEP.side + rnd(key + 0.71) * 0.06;
      const d = 0.35 + dist * 0.02;
      o.sw = { fp, fq: o.g.quaternion.clone(), fs: o.g.scale.x, mp, q1, pre, to, t0, d };
      o.anim = null;
      end = Math.max(end, t0 + d + SWEEP.drop);
    }
    this.sweepEnd = end;
    this.labelLayer.style.visibility = 'hidden';
    return Math.round(((end - this.clock + SWEEP.down) * 1000) / this.timeScale);
  }

  /**
   * Start of a hand (call right after reset): the slots open and the four walls rise out of the felt,
   * one side after another, then the slots close and the console comes back. Returns how long it takes (ms).
   */
  rise(): number {
    this.hubUp = false;
    this.sweepAt = -1;
    this.riseAt = this.clock;
    this.slots.forEach((m) => (m.visible = true));
    // the badges must keep clear of the walls that are about to come up
    if (this.game && this.uiState) { this.updateConsole(this.game, this.uiState); this.renderBadges(this.game, this.uiState); }
    return Math.round((RISE_END * 1000) / this.timeScale);
  }

  /** Delay the next move of these tiles (deal). */
  stagger(ids: number[], ms: number) {
    ids.forEach((id, i) => { const o = this.tiles.get(id); if (o) o.delay = (i * ms) / 1000; });
  }

  labelEl(id: number): HTMLElement | null {
    const o = this.tiles.get(id);
    if (!o) return null;
    if (!o.label) {
      o.label = document.createElement('span');
      o.label.className = 'tl';
      this.labelLayer.appendChild(o.label);
    }
    return o.label;
  }

  /**
   * A wall stack empties from the top. Draws from the back end of the wall (flowers, kongs) take the last tile of the
   * engine's wall, which sits in a lower slot: when a lower tile leaves the wall (or is the tile to draw) while the
   * tile above it is still there, the two trade places. Face down they look the same, so the drawn tile comes off
   * the top and the other one stays on the felt instead of floating with nothing under it.
   */
  private topFirst(g: Game, ui: UIState) {
    const inWall = new Set(g.wall.map((t) => t.id));
    const bySlot = new Map<number, TileObj>();
    for (const o of this.order) bySlot.set(o.slot, o);
    for (const lo of this.order) {
      if (lo.slot % 2 === 0 || (inWall.has(lo.id) && lo.id !== ui.drawId)) continue;
      const up = bySlot.get(lo.slot - 1);
      if (!up || !inWall.has(up.id) || up.id === ui.drawId) continue;
      const loPose = this.wallPose(lo.slot), upPose = this.wallPose(up.slot);
      // the lower tile is still where the wall put it: swap the two on screen too, so nothing jumps
      const atWall = lo.g.parent === this.scene && !lo.anim && lo.g.position.distanceToSquared(loPose.p) < 1e-4;
      [lo.slot, up.slot] = [up.slot, lo.slot];
      bySlot.set(lo.slot, lo); bySlot.set(up.slot, up);
      if (atWall) {
        lo.g.position.copy(upPose.p); lo.g.quaternion.copy(upPose.q); lo.pose = upPose;
        up.g.position.copy(loPose.p); up.g.quaternion.copy(loPose.q); up.pose = loPose; up.anim = null;
      }
    }
  }

  private wallPose(slot: number): Pose {
    const stack = Math.floor(slot / 2), layer = slot % 2 === 0 ? 1 : 0;
    const side = Math.floor(stack / 18) % 4, j = stack % 18;
    const lx = (j - 8.5) * 1.02 - 0.9;
    // face down, long side across the wall
    const q = qYaw(side).multiply(qx(180));
    return { p: seatPos(side, lx, TT / 2 + layer * TT, WALL_R), q, s: 1, rig: false };
  }

  private flat(s: number, lx: number, lr: number, up: boolean, scale = 1, y = 0): Pose {
    const q = qYaw(s);
    if (!up) q.multiply(qx(180));
    return { p: seatPos(s, lx, (TT / 2) * scale + y, lr), q, s: scale, rig: false };
  }

  private standing(s: number, lx: number, lr: number): Pose {
    return { p: seatPos(s, lx, TL / 2, lr), q: qYaw(s).multiply(qx(90)), s: 1, rig: false };
  }

  resize(W: number, H: number, tween = false) {
    this.renderer.setSize(W, H, false);
    this.renderer.domElement.style.width = `${W}px`;
    this.renderer.domElement.style.height = `${H}px`;
    const land = W / H > 1.12;
    const cam = this.camera;
    cam.aspect = W / H;
    const seatV = this.view === 'seat';
    const fovPrev = cam.fov;
    cam.fov = seatV ? (land ? 50 : 54) : land ? 32 : 40;
    this.fovWant = cam.fov;
    cam.clearViewOffset();
    cam.updateProjectionMatrix();
    // hand rig: a strip of standing tiles in front of the camera
    // (Seat view: closer, so the low camera never sinks the hand into the table)
    const D = this.view === 'seat' ? 4 : 10;
    const vh = 2 * D * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), vw = vh * cam.aspect;
    const units = land ? 14 * 1.04 + 0.45 + 0.8 + 6 * 0.84 : 14 * 1.04 + 0.45;
    const sH = Math.min((vw * (land ? 0.94 : 0.97)) / units, (vh * (land ? 0.17 : 0.085)) / TL);
    const pad = Math.max(8, Math.round(Math.min(W, H) * 0.018));
    const pxPerUnit = H / vh;
    const labelSpace = sH * TL * 0.3;
    // phone home bar / rounded corners: keep the hand inside the safe area
    const safeB = safeBottom();
    let bottom = -vh / 2 + ((pad + safeB) / pxPerUnit) + labelSpace;
    this.rigInfo = { D, vh, vw, sH, bottom, land };
    this.rig.position.set(0, 0, -D);
    // hand top (portrait: meld row on top of it)
    let handTop = bottom + sH * TL * (land ? 1.08 : 2.05);
    const rigTopNdc = handTop / (vh / 2);
    // fit the table into the space above the hand
    // Seat view: 35° at 16:9, a little steeper on taller screens so the table fills them
    let elev = THREE.MathUtils.degToRad(seatV ? (land ? Math.max(30, Math.min(44, 35 + (16 / 9 - W / H) * 30)) : 50) : land ? 44 : 74);
    // portrait: the near edge of the table may run under the hand; only far/side hands and my pond must show
    const mkPts = () => seatV ? [
      // Seat view: the three standing hands, the friends' heads behind them, and my pond in front of my hand
      new THREE.Vector3(-7.4, TL, -HAND_R), new THREE.Vector3(7.4, TL, -HAND_R),
      new THREE.Vector3(HAND_R + 0.3, TL, -7.4), new THREE.Vector3(HAND_R + 0.3, 0, -4), new THREE.Vector3(-HAND_R - 0.3, TL, -7.4), new THREE.Vector3(-HAND_R - 0.3, 0, -4),
      castBase(2, CAST[2].h), castBase(1, CAST[1].h), castBase(3, CAST[3].h),
      // the friends' sides too, so nobody is cut by the screen edge
      castBase(1, CAST[1].h * 0.75).add(new THREE.Vector3(0.95, 0, 0)), castBase(3, CAST[3].h * 0.75).add(new THREE.Vector3(-0.95, 0, 0)),
      new THREE.Vector3(-3.2, 0, BOX + 4.0), new THREE.Vector3(3.2, 0, BOX + 4.0),
    ] : !land ? [
      new THREE.Vector3(-7.5, TL, -HAND_R - 0.5), new THREE.Vector3(7.5, TL, -HAND_R - 0.5), new THREE.Vector3(0, 0, -HAND_R - 0.6),
      new THREE.Vector3(HAND_R + 0.4, TL, -7.5), new THREE.Vector3(HAND_R + 0.4, 0, 3), new THREE.Vector3(-HAND_R - 0.4, TL, -7.5), new THREE.Vector3(-HAND_R - 0.4, 0, 3),
      new THREE.Vector3(-3, 0, BOX + 5.6), new THREE.Vector3(3, 0, BOX + 5.6),
    ] : [
      new THREE.Vector3(-8, TL, -HAND_R - 0.5), new THREE.Vector3(8, TL, -HAND_R - 0.5), new THREE.Vector3(0, 0, -HAND_R - 0.6),
      new THREE.Vector3(HAND_R + 0.5, TL, -8), new THREE.Vector3(HAND_R + 0.5, TL, 8), new THREE.Vector3(-HAND_R - 0.5, TL, -8), new THREE.Vector3(-HAND_R - 0.5, TL, 8),
      new THREE.Vector3(-WALL_R, 0, WALL_R + 0.9), new THREE.Vector3(WALL_R, 0, WALL_R + 0.9),
    ];
    let pts = mkPts();
    const topLim = seatV ? (land ? 0.93 : 0.8) : land ? 0.9 : 0.84;
    // corner HUD buttons (style.css .hb-menu / .hb-right: up to 3 buttons, 8px gap) plus a small gap
    const hb = land ? { pad: 20, size: 44 } : { pad: 12, size: 38 };
    const hudB = hb.pad + hb.size + 6, hudL = hb.pad + hb.size + 6, hudR = hb.pad + hb.size * 3 + 16 + 6;
    const fits = (tz: number, d: number) => {
      const look = new THREE.Vector3(0, 0, tz);
      cam.position.set(0, Math.sin(elev) * d, tz + Math.cos(elev) * d);
      cam.lookAt(look);
      cam.updateMatrixWorld(true);
      for (const p of pts) {
        const v = p.clone().project(cam);
        if (Math.abs(v.x) > 0.97 || v.y > topLim || v.y < rigTopNdc + 0.03) return false;
      }
      // Seat view: no friend may sit under the corner HUD buttons
      if (seatV) {
        const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
        for (const [s, c] of this.cast) {
          const base = castBase(s), w = c.h * c.ar * 0.8, h = c.h * 0.96;
          let x0 = W, x1 = 0, y0 = H;
          for (const [a, b] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
            const v = base.clone().addScaledVector(right, (a * w) / 2).addScaledVector(up, b * h).project(cam);
            const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H;
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y);
          }
          if (y0 < hudB && (x0 < hudL || x1 > W - hudR)) return false;
        }
      }
      return true;
    };
    let best = { tz: 0, d: 200 };
    const closest = () => {
      let b = { tz: 0, d: 200 };
      for (let tz = -2; tz <= 8; tz += 0.25) {
        let lo = 4, hi = 200;
        if (!fits(tz, hi)) continue;
        for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (fits(tz, m)) hi = m; else lo = m; }
        if (hi < b.d) b = { tz, d: hi };
      }
      return b;
    };
    const fitAll = () => {
    best = closest();
    // with that distance, centre the table between the top bar and the hand
    {
      const d = best.d * 1.02;
      let bestM = -1;
      for (let tz = -4; tz <= 8; tz += 0.05) {
        if (!fits(tz, d)) continue;
        let top = -9, bot = 9;
        for (const p of pts) { const v = p.clone().project(cam); top = Math.max(top, v.y); bot = Math.min(bot, v.y); }
        const m = Math.min(topLim - top, bot - rigTopNdc);
        if (m > bestM) { bestM = m; best = { tz, d }; }
      }
    }
    };
    castLift.fill(0);
    if (seatV) pts = mkPts();
    fitAll();
    if (seatV) {
      // friends sit up until their paws show over the standing hands and walls in front of them, then refit
      const C = new THREE.Vector3(0, Math.sin(elev) * best.d, best.tz + Math.cos(elev) * best.d);
      for (const s of [1, 2, 3]) castLift[s] = this.castClear(C, s);
      pts = mkPts();
      fitAll();
      const C2 = new THREE.Vector3(0, Math.sin(elev) * best.d, best.tz + Math.cos(elev) * best.d);
      for (const s of [1, 2, 3]) castLift[s] = Math.max(castLift[s], this.castClear(C2, s));
    }
    this.camBase.look.set(0, 0, best.tz);
    this.camBase.pos.set(0, Math.sin(elev) * best.d, best.tz + Math.cos(elev) * best.d);
    if (!tween) {
      this.camCur.pos.copy(this.camBase.pos); this.camCur.look.copy(this.camBase.look);
    }
    cam.position.copy(this.camBase.pos); cam.lookAt(this.camBase.look); cam.updateMatrixWorld(true);
    this.spot.shadow.camera.far = best.d + 30;

    // portrait: the table is width-bound, so lift the hand up under the near rim (helper strip in between) and
    // split the spare height above and below the whole block, instead of a wide empty band over the hand
    let shift = 0;
    if (!land) {
      const near = [new THREE.Vector3(-FELT - RIM, 0, FELT + RIM), new THREE.Vector3(FELT + RIM, 0, FELT + RIM)];
      const rimPx = Math.max(...near.map((v) => (1 - v.clone().project(cam).y) / 2 * H));
      const want = (H / 2 - rimPx - (pad + STRIP_H + pad * 0.7)) / pxPerUnit;
      if (want > handTop) {
        const lift = want - handTop;
        bottom += lift; handTop = want;
        shift = Math.round((lift * pxPerUnit) / 2);
        cam.setViewOffset(W, H, 0, -shift, W, H);
        cam.updateMatrixWorld(true);
      }
      this.rigInfo.bottom = bottom;
    }

    // overlay layout for the HUD
    const proj = (v: THREE.Vector3) => { const p = v.clone().project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H] as const; };
    const c = [proj(new THREE.Vector3(-WALL_R, 0, -WALL_R)), proj(new THREE.Vector3(WALL_R, 0, -WALL_R)), proj(new THREE.Vector3(-WALL_R, 0, WALL_R)), proj(new THREE.Vector3(WALL_R, 0, WALL_R))];
    const stripY = H / 2 - handTop * pxPerUnit - pad * 0.7 + shift;
    const center = { l: Math.min(...c.map((p) => p[0])), r: Math.max(...c.map((p) => p[0])), t: Math.min(...c.map((p) => p[1])), b: Math.min(Math.max(...c.map((p) => p[1])), stripY - STRIP_H - pad) };
    const HW = sH * TW * pxPerUnit;
    this.L = {
      W, H, land, pad, HW, OW: HW * 0.5, DW: HW * 0.5, MW: HW * 0.8, cx: W / 2, cy: (center.t + center.b) / 2, box: 0,
      center, handY: H / 2 - (bottom + sH * TL / 2) * pxPerUnit + shift, meldRowY: 0, stripY, sideX: 0, topY: 0, sideMid: 0, sideCols: 6, sideRows: 4, vCols: 6, vRows: 4,
    };
    this.root.style.setProperty('--hw', `${HW}px`);
    document.body.classList.toggle('land', land);
    document.body.classList.toggle('port', !land);
    document.body.classList.toggle('short', land && H < 500);
    if (tween) {
      // keep showing the old framing; the frame loop eases position, look and fov to the new one
      cam.fov = fovPrev;
      cam.updateProjectionMatrix();
      this.tweenCam = true;
    }
    if (this.game && this.uiState) this.render(this.game, this.uiState);
  }

  private tweenCam = false;

  /** Lift for seated friend s so the line from the camera C to the paws passes over every standing hand and wall. */
  private castClear(C: THREE.Vector3, s: number) {
    const B = seatPos(s, CAST[s].lx, 0, CAST_R);
    const base = RIM_TOP;
    let need = base;
    // (radial distance, top height, half length) of the far hands (seats 1-3) and of every wall (two tiles high)
    const occ: [number, number, number, number][] = [];
    for (let k = 0; k < 4; k++) {
      if (k) occ.push([k, HAND_R, TL, 7.6]);
      occ.push([k, WALL_R, TT * 2, 9.4]);
    }
    for (const [k, r, hgt, half] of occ) {
      const a = (k * Math.PI) / 2, rx = Math.sin(a), rz = Math.cos(a);
      const rc = C.x * rx + C.z * rz, rb = B.x * rx + B.z * rz;
      if (Math.abs(rb - rc) < 1e-6) continue;
      const t = (r - rc) / (rb - rc);
      if (t <= 0.02 || t >= 1) continue;
      const px = C.x + (B.x - C.x) * t, pz = C.z + (B.z - C.z) * t;
      if (Math.abs(px * Math.cos(a) - pz * Math.sin(a)) > half) continue;
      need = Math.max(need, C.y + (hgt + 0.3 - C.y) / t);
    }
    return Math.min(CAST[s].h * 0.3, Math.max(0, need - base));
  }

  render(g: Game, ui: UIState) {
    this.game = g; this.uiState = ui;
    this.topFirst(g, ui);
    const seen = new Set<number>();
    const set = (id: number, pose: Pose, o2: Partial<Pick<TileObj, 'mine' | 'can' | 'glow'>> = {}) => {
      const o = this.tiles.get(id);
      if (!o) return;
      seen.add(id);
      o.mine = !!o2.mine; o.can = !!o2.can; o.glow = o2.glow ?? null;
      o.tap = id === ui.claimId;
      if (o.tap) o.glow = 'glow';
      this.target(o, pose);
    };
    const R = this.rigInfo;
    const rigQ = qx(76);
    const rigPose = (x: number, yBottom: number, sc: number): Pose => ({ p: new THREE.Vector3(x, yBottom + (TL / 2) * sc, 0), q: rigQ.clone(), s: sc, rig: true });
    const glowOf = (id: number) => (ui.winTileId === id ? 'win' : ui.hintId === id ? 'hint' : ui.glow.has(id) ? 'glow' : null);

    for (let s = 0; s < 4; s++) {
      const pl = g.players[s];
      const human = s === 0;
      const drawn0 = pl.lastDraw && pl.hand.length % 3 === 2 ? pl.lastDraw.id : null;
      const own = human ? ownHand(pl.hand, drawn0, ui.order) : null;
      const drawn = own ? (own.gapAt >= 0 ? drawn0 : null) : drawn0;
      const hand = pl.hand.filter((x) => x.id !== drawn0);
      let order = own ? own.tiles : drawn !== null ? [...hand, pl.lastDraw!] : hand;
      if (human) {
        const sc = R.sH, step = 1.04 * sc, gap = 0.45 * sc;
        const ms = sc * 0.8, mstep = 1.0 * ms;
        const meldN = pl.melds.reduce((a, m) => a + m.tiles.length, 0);
        const meldW = meldN * mstep + pl.melds.length * 0.2 * ms;
        const dr = this.drag && order.some((tl) => tl.id === this.drag!.id) ? this.drag : null;
        const handW = order.length * step + (drawn !== null && !dr ? gap : 0);
        const total = R.land && meldN ? handW + 0.8 * sc + meldW : handW;
        let x = -total / 2;
        // a tile being dragged follows the pointer; the others slide apart where it would land
        if (dr) {
          const rest = order.filter((tl) => tl.id !== dr.id);
          // slot under the tile centre, with a little hysteresis so the gap never flickers between two slots
          const f = (dr.x + dr.off - (-total / 2 + step / 2)) / step;
          let to = Math.round(f);
          if (dr.to >= 0 && Math.abs(f - dr.to) < 0.62) to = dr.to;
          to = Math.max(0, Math.min(rest.length, to));
          dr.to = to;
          const moving = order.find((tl) => tl.id === dr.id)!;
          rest.splice(to, 0, moving);
          order = rest;
        }
        const gapHere = dr ? -1 : drawn !== null ? order.length - 1 : -1;
        order.forEach((tl, i) => {
          if (i === gapHere) x += gap;
          let yb = R.bottom;
          if (ui.selected === tl.id) yb += TL * sc * 0.2;
          if (ui.winner === 0 && ui.reveal) yb += TL * sc * 0.08;
          if (dr && dr.id === tl.id) {
            this.dragPose = rigPose(dr.x + dr.off, R.bottom + dr.y + TL * sc * 0.12, sc * 1.06);
            set(tl.id, this.dragPose, { mine: true, can: ui.canDiscard, glow: glowOf(tl.id) });
          } else set(tl.id, rigPose(x + step / 2, yb, sc), { mine: true, can: ui.canDiscard, glow: glowOf(tl.id) });
          x += step;
        });
        // own melds: same row on the right (landscape) or a row above, right aligned (portrait)
        let mx = R.land ? -total / 2 + handW + 0.8 * sc : R.vw * 0.47 - meldW;
        const my = R.land ? R.bottom : R.bottom + TL * sc * 1.12;
        for (const m of pl.melds) {
          m.tiles.forEach((tl, i) => {
            const down = m.concealed && (i === 0 || i === 3);
            const p = rigPose(mx + mstep / 2, my, ms);
            if (down) p.q = qx(-104); // back towards the camera
            set(tl.id, p, { glow: ui.glow.has(tl.id) ? 'glow' : null });
            mx += mstep;
          });
          mx += 0.2 * ms;
        }
        pl.flowers.forEach((f, i) => set(f.id, this.flat(0, -9.6 + i * 0.8, MELD_R, true, 0.75)));
      } else {
        const step = 1.03;
        let x = -((order.length - 1) * step) / 2 - (drawn !== null ? 0.2 : 0);
        order.forEach((tl, i) => {
          if (drawn !== null && i === order.length - 1) x += 0.4;
          const pose = ui.reveal ? this.flat(s, x, HAND_R, true, 1, ui.winner === s ? 0.05 : 0) : this.standing(s, x, HAND_R);
          set(tl.id, pose, { glow: glowOf(tl.id) });
          x += step;
        });
        let mx = 9.6;
        for (let mi = pl.melds.length - 1; mi >= 0; mi--) {
          const m = pl.melds[mi];
          for (let i = m.tiles.length - 1; i >= 0; i--) {
            const tl = m.tiles[i];
            const down = m.concealed && (i === 0 || i === 3);
            set(tl.id, this.flat(s, mx - 0.5, MELD_R, !down), { glow: ui.glow.has(tl.id) ? 'glow' : null });
            mx -= 1.0;
          }
          mx -= 0.25;
        }
        pl.flowers.forEach((f, i) => set(f.id, this.flat(s, -9.6 + i * 0.8, MELD_R, true, 0.75)));
      }
      // pond
      const ps = 0.9, cols = 6;
      pl.discards.forEach((tl, i) => {
        const r = Math.floor(i / cols), c = i % cols;
        const over = r > 3;
        const row = over ? r - 4 : r;
        const lx = (c - (cols - 1) / 2) * 0.94 + (over ? 0.25 : 0);
        const lr = BOX + 0.15 + (TL * ps) / 2 + row * 1.25 + (over ? 0.2 : 0);
        set(tl.id, this.flat(s, lx, lr, true, ps, over ? TT * ps : 0), { glow: glowOf(tl.id) });
      });
    }
    // everything else stays in the wall
    for (const o of this.order) {
      if (seen.has(o.id)) continue;
      o.mine = o.can = false;
      o.tap = o.id === ui.drawId;
      o.glow = o.tap ? 'glow' : null;
      const p = this.wallPose(o.slot);
      // the tile to draw by hand lifts out of the wall a little
      if (o.tap) p.p.y += TT * 1.5;
      this.target(o, p);
    }
    // hide wall tiles already drawn: any tile with no place is in g.wall, so nothing to hide
    this.lastDiscardId = g.lastDiscard?.tile.id ?? null;
    if (ui.winner !== null && ui.reveal && this.winAt < 0) this.celebrate(ui.winner);
    if (!ui.reveal) this.winAt = -1;
    this.updateConsole(g, ui);
    // badges do not move while a hand tile is dragged: skip the DOM work on those per-frame re-layouts
    if (!this.drag) this.renderBadges(g, ui);
  }

  private target(o: TileObj, pose: Pose) {
    const cur = o.pose;
    if (this.drag && this.drag.id === o.id && pose === this.dragPose) {
      if (o.g.parent !== this.rig) this.rig.attach(o.g);
      o.pose = pose; o.anim = null;
      return;
    }
    if (cur && cur.rig === pose.rig && cur.p.distanceToSquared(pose.p) < 1e-6 && cur.q.angleTo(pose.q) < 1e-3 && Math.abs(cur.s - pose.s) < 1e-4) return;
    // reparent between the world and the camera rig, keeping the world transform
    const parent = pose.rig ? this.rig : this.scene;
    if (o.g.parent !== parent) parent.attach(o.g);
    const dist = cur ? o.g.position.distanceTo(pose.p) : 0;
    const far = !cur || cur.rig !== pose.rig || dist > 1.5;
    o.anim = {
      fp: o.g.position.clone(), fq: o.g.quaternion.clone(), fs: o.g.scale.x,
      t0: this.clock + o.delay,
      dur: far ? 0.42 : pose.rig ? 0.22 : 0.16,
      lift: far ? Math.min(2.4, 0.5 + dist * 0.08) * (pose.rig ? 0.1 : 1) : 0,
      bounce: far && !pose.rig,
      out: !far && !!pose.rig,
    };
    o.delay = 0;
    o.pose = pose;
  }

  // ------------------------------------------------------------ console + badges
  private updateConsole(g: Game, ui: UIState) {
    const windKey = (['windE', 'windS', 'windW', 'windN'] as Key[]);
    const o = {
      round: '', roundLabel: t('roundOf', { w: t(windKey[g.roundWind]) }), left: g.wall.length, leftLabel: t('wallLeft', { n: '' }).trim(),
      seatWinds: [0, 1, 2, 3].map((s) => g.seatWind(s)), turn: ui.turn, dealer: g.dealer, wood: this.theme?.wood ?? '#000',
    };
    const key = JSON.stringify(o);
    if (key === this.consoleKey) return;
    this.consoleKey = key;
    consoleTexture(this.consoleCanvas, o);
    this.consoleTex.needsUpdate = true;
  }

  private anchor(s: number): [number, number] {
    const c = this.cast.get(s);
    if (this.view === 'seat' && c) {
      // beside the seated friend at shoulder height, on the side toward the middle of the screen
      const [x0, y0, x1, y1] = this.castBox(s)!;
      const off = this.L.W < 1200 ? 66 : 96;
      // portrait: little room at the sides, so above the head
      if (!this.L.land) return [(x0 + x1) / 2, y0 - 34];
      return [s === 1 ? x0 - off : x1 + off, y0 + (y1 - y0) * 0.2];
    }
    // far seats sit just beyond the far rim so they never cover the far hands or the props
    const v = (s === 2 || s === 3 ? seatPos(s, -11.6, 0.5, 12.6).setZ(-FELT - RIM - 2.2) : seatPos(s, -11.6, 0.5, 12.6)).project(this.camera);
    return [(v.x + 1) / 2 * this.L.W, (1 - v.y) / 2 * this.L.H];
  }

  /** Screen box of a seated friend (badges keep off faces). */
  private castBox(s: number): number[] | null {
    const c = this.cast.get(s);
    if (!c) return null;
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    // the part above the table edge (the lap and cushion below it are hidden by the table)
    const vis = CAST[s].h * CAST[s].paw - 0.4;
    const base = castBase(s, vis), w = c.sp.scale.x * 0.8, h = c.sp.scale.y * 0.96 - vis;
    const pts = [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([a, b]) => base.clone().addScaledVector(right, (a * w) / 2).addScaledVector(up, b * h))
      .map((p) => p.project(this.camera)).map((v) => [(v.x + 1) / 2 * this.L.W, (1 - v.y) / 2 * this.L.H]);
    return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  }

  private clampBadge(x: number, y: number, mini?: number[], low = false): [number, number] {
    const L = this.L;
    const short = L.land && L.H < 500;
    const [mw, mh] = mini ?? [L.land && !short ? 92 : 30, L.land && !short ? 34 : 40];
    x = Math.max(L.pad + mw, Math.min(L.W - L.pad - mw, x));
    // `low`: my badge beside my hand, below the helper strip
    y = Math.max(L.pad + mh + (L.land ? 0 : 52), Math.min(low ? L.H - L.pad - mh : L.stripY - STRIP_H - L.pad - mh, y));
    return [x, y];
  }

  /** Seat view, landscape: my badge goes in the free space left of my hand when it fits there (the near-left
   *  corner of the table is all wall from that camera). Returns the anchor or null. */
  private handSideAnchor(halfW: number): [number, number] | null {
    if (this.view !== 'seat' || !this.L.land) return null;
    let left = Infinity;
    for (const o of this.order) if (o.pose?.rig && o.mine) left = Math.min(left, this.screenOf(o.id)?.[0] ?? Infinity);
    if (!Number.isFinite(left)) return null;
    const room = left - this.L.W * 0.035 - this.L.pad; // tile half width, roughly
    if (room < halfW * 2 + 8) return null;
    return [this.L.pad + room / 2, this.L.handY];
  }

  /** Screen boxes of every tile at its target pose, so badges can keep clear of them. */
  private tileBoxes(): number[][] {
    const L = this.L;
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const out: number[][] = [];
    const c = new THREE.Vector3(), e = new THREE.Vector3();
    for (const o of this.order) {
      if (!o.pose) continue;
      c.copy(o.pose.p);
      if (o.pose.rig) this.rig.localToWorld(c);
      e.copy(c).addScaledVector(right, TL * 0.55 * o.pose.s * (o.pose.rig ? this.rig.scale.x : 1));
      c.project(this.camera); e.project(this.camera);
      const x = (c.x + 1) / 2 * L.W, y = (1 - c.y) / 2 * L.H;
      const r = Math.abs((e.x - c.x) / 2 * L.W);
      out.push([x - r, y - r, x + r, y + r]);
    }
    return out;
  }

  /** Screen box of the centre hub (dice dome, counter). */
  private hubBox(): number[] {
    const pts: [number, number][] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      for (const y of [0, this.hubY + 0.4 + DOME_R * 0.8]) {
        const v = new THREE.Vector3(Math.cos(a) * (HUB_R + 0.15), y, Math.sin(a) * (HUB_R + 0.15)).project(this.camera);
        pts.push([(v.x + 1) / 2 * this.L.W, (1 - v.y) / 2 * this.L.H]);
      }
    }
    return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  }

  private renderBadges(g: Game, ui: UIState) {
    const winds = '東南西北';
    // [box, weight]: tiles, the hub and the HUD are off limits; a friend's face is avoided, their body less so
    const avoid: [number[], number][] = this.tileBoxes().map((b) => [b, 30]);
    avoid.push([this.hubBox(), 60]);
    if (this.view === 'seat') for (const s of [1, 2, 3]) {
      const b = this.castBox(s);
      if (b) { avoid.push([[b[0], b[1], b[2], b[1] + (b[3] - b[1]) * 0.5], 25]); avoid.push([b, 1]); }
    }
    for (const sel of ['.helper-strip', '.actionbar > *', '#hud .ib']) {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        const r = el.getBoundingClientRect(), t0 = this.root.getBoundingClientRect();
        if (r.width) avoid.push([[r.left - t0.left, r.top - t0.top, r.right - t0.left, r.bottom - t0.top], 30]);
      });
    }
    // the friend across (top centre, least room) picks a spot first
    const placed: Record<number, [number, number]> = {};
    for (const s of [0, 2, 1, 3]) {
      const b = this.badges[s];
      const pl = g.players[s];
      b.classList.toggle('turn', ui.turn === s);
      b.classList.toggle('won', ui.winner === s);
      b.classList.toggle('mic', (ui.talk?.[s] ?? 0) > 0);
      b.classList.toggle('speaking', ui.talk?.[s] === 2);
      // Seat view on smaller screens: compact badges so they fit beside the seated friends
      b.classList.toggle('mini', this.view === 'seat' && s > 0 && this.L.land && this.L.W < 1200);
      const clock = timerBadge(b, s, ui);
      b.innerHTML = `<div class="av" style="background-image:url(${ui.avatars[s]})"></div>` +
        `<div class="bd"><div class="nm">${ui.names[s]}</div><div class="sc">${pl.score.toLocaleString()}</div></div>` +
        `<div class="wd${g.dealer === s ? ' dealer' : ''}" title="${g.dealer === s ? t('dealer') : ''}">${glyphSVG(winds[g.seatWind(s)])}</div>` + clock;
      const hw = b.offsetWidth / 2 + 6, hh = b.offsetHeight / 2 + 6;
      const side = s === 0 ? this.handSideAnchor(hw) : null;
      const [ax, ay] = side ?? this.anchor(s);
      // the spot near the seat anchor with the least weighted overlap; distance costs too, so a badge stays by its
      // own friend rather than wandering into the middle of the table
      const m = b.classList.contains('mini') ? [hw - 6, hh - 6] : undefined;
      // the timer chip sits above my badge: keep that clear too
      let top = b.querySelector('.tclock') && !side ? 34 : 0;
      // Seat view: a friend's badge must be nearer to them than to anyone else
      const centres = this.view === 'seat' ? [1, 2, 3].map((k) => { const c = this.castBox(k)!; return [k, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2] as const; }) : [];
      const own = centres.find((c) => c[0] === s);
      let best: [number, number] = this.clampBadge(ax, ay, m, !!side), bestCost = Infinity;
      for (const [dx, dy] of this.badgeSteps) {
        const [x, y] = this.clampBadge(ax + dx, ay + dy, m, !!side);
        let cost = ((x - ax) ** 2 + (y - ay) ** 2) * 0.6;
        if (own) {
          const d = Math.hypot(x - own[1], y - own[2]);
          if (centres.some((c) => c[0] !== s && Math.hypot(x - c[1], y - c[2]) < d)) cost += 1e7;
          // and each friend's own badge stays the nearest badge to them (badges placed so far)
          for (const c of centres) {
            const pk = placed[c[0]];
            if (!pk) continue;
            const dk = Math.hypot(pk[0] - c[1], pk[1] - c[2]);
            if (c[0] === s ? false : Math.hypot(x - c[1], y - c[2]) < dk) cost += 1e7;
            if (c[0] !== s && Math.hypot(pk[0] - own[1], pk[1] - own[2]) < d) cost += 1e7;
          }
        }
        if (cost >= bestCost) continue;
        for (const [a, wgt] of avoid) {
          const ox = Math.min(x + hw, a[2]) - Math.max(x - hw, a[0]), oy = Math.min(y + hh, a[3]) - Math.max(y - hh - top, a[1]);
          if (ox > 0 && oy > 0) cost += ox * oy * wgt;
        }
        if (cost < bestCost) { bestCost = cost; best = [x, y]; }
      }
      // my badge beside my hand: fully below the helper strip (phone landscape has little height to spare)
      if (side) best[1] = Math.min(this.L.H - 4 - b.offsetHeight / 2, Math.max(best[1], this.L.stripY + 4 + b.offsetHeight / 2));
      b.style.left = `${best[0]}px`;
      b.style.top = `${best[1]}px`;
      placed[s] = best;
      // my badge beside my hand: the timer number sits to its left when there is room (clear of the helper strip above)
      const tside = !!side && b.querySelector('.tclock') !== null && best[0] - b.offsetWidth / 2 >= 46;
      b.classList.toggle('tside', tside);
      if (side && b.querySelector('.tclock') && !tside) top = 34;
      avoid.push([[best[0] - hw, best[1] - hh - top, best[0] + hw, best[1] + hh], 60]);
    }
  }

  private badgeSteps: [number, number][] = (() => {
    const out: [number, number][] = [];
    for (let dx = -260; dx <= 260; dx += 13) for (let dy = -200; dy <= 200; dy += 10) out.push([dx, dy]);
    return out.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  })();

  /** Screen centre of a tile (tests). */
  screenOf(id: number): [number, number] | null {
    const o = this.tiles.get(id);
    if (!o) return null;
    // where the tile is going (a discard may still be in the air)
    const v = (o.pose && !o.pose.rig ? o.pose.p.clone() : new THREE.Vector3().setFromMatrixPosition(o.g.matrixWorld)).project(this.camera);
    return [(v.x + 1) / 2 * this.L.W, (1 - v.y) / 2 * this.L.H];
  }

  /** Screen point of a seat (for call bubbles). */
  seatPoint(s: number): [number, number] {
    const L = this.L;
    if (s === 0) return [L.W / 2, L.stripY - STRIP_H - 30];
    const v = seatPos(s, 0, 2.6, HAND_R - 1.5).project(this.camera);
    return [Math.max(80, Math.min(L.W - 80, (v.x + 1) / 2 * L.W)), Math.max(60, (1 - v.y) / 2 * L.H)];
  }

  /** Screen centre of the table, over the console (win banner): no hand is ever there. */
  centerPoint(): [number, number] {
    const v = new THREE.Vector3(0, 1.5, 0).project(this.camera);
    return [(v.x + 1) / 2 * this.L.W, (1 - v.y) / 2 * this.L.H];
  }

  // ------------------------------------------------------------ effects
  private celebrate(seat: number) {
    this.winAt = this.clock;
    this.winSeat = seat;
    const c = seat === 0 ? new THREE.Vector3(0, 2, 8) : seatPos(seat, 0, 1.5, HAND_R - 1);
    this.flare.position.copy(c).setY(4);
    // half burst up from the winner, half drifting down over the whole table
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4;
      const rain = i % 2 === 1;
      this.petalState[i] = {
        p: rain ? new THREE.Vector3((Math.random() - 0.5) * 20, 7 + Math.random() * 5, (Math.random() - 0.5) * 18 + 2)
          : c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3)),
        v: rain ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(Math.cos(a) * sp * 0.6, 4 + Math.random() * 3, Math.sin(a) * sp * 0.6),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        w: new THREE.Vector3(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3),
        life: 3 + Math.random() * 1.5,
      };
    }
  }

  private pick(e: PointerEvent | MouseEvent): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const ims = [this.ivoryIM, this.backIM, this.ivoryRig, this.backRig];
    ims.forEach((im) => im.computeBoundingSphere());
    const hits = this.ray.intersectObjects(ims, false);
    for (const h of hits) {
      const o = this.order[h.instanceId ?? -1];
      if (o && (o.mine || o.tap)) return o.id;
    }
    // small tiles far away (the wall tile to draw, a claimable discard): a finger-sized hit area
    const px = e.clientX - rect.left, py = e.clientY - rect.top;
    for (const o of this.order) {
      if (!o.tap) continue;
      const at = this.screenOf(o.id);
      if (at && Math.hypot(at[0] - px, at[1] - py) < 34) return o.id;
    }
    return null;
  }

  // ------------------------------------------------------------ per frame
  /** Seated friends: fade in Seat view, breathe, bounce on a call, cheer on a win. */
  private frameCast(now: number) {
    const want = this.view === 'seat' ? 1 : 0;
    this.castFade += (want - this.castFade) * 0.08;
    const ui = this.uiState;
    for (const [s, c] of this.cast) {
      const m = c.sp.material;
      c.sp.visible = this.castFade > 0.01;
      (c.shadow.material as THREE.MeshBasicMaterial).opacity = 0.32 * this.castFade;
      c.shadow.visible = c.sp.visible;
      if (!c.sp.visible) continue;
      m.opacity = Math.min(1, this.castFade * 1.2);
      const won = !!ui && ui.reveal && ui.winner === s;
      const happy = won || now < c.cheer;
      const tex = happy ? c.happy : c.idle;
      if (m.map !== tex) { m.map = tex; m.needsUpdate = true; this.sizeCast(); }
      // breathing bob + a hop after a call (reduced motion: still)
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const u = (now - c.react) / 0.55;
      const hop = !calm && u >= 0 && u < 1 ? Math.sin(u * Math.PI) * 0.4 * (1 - u * 0.3) : 0;
      const bob = calm ? 0 : Math.sin(now * 1.9 + s * 1.7) * 0.06;
      const sink = (1 - this.castFade) * 1.6;
      c.sp.position.copy(castBase(s, bob + hop - sink + (won && !calm ? Math.abs(Math.sin(now * 5)) * 0.18 : 0)));
      const br = calm ? 1 : 1 + Math.sin(now * 1.9 + s * 1.7) * 0.012;
      const img = m.map?.image as HTMLImageElement | undefined;
      const ar = img && img.width ? img.width / img.height : 1;
      c.sp.scale.set(c.h * ar * (2 - br), c.h * br, 1);
    }
  }

  private frame(real: number) {
    const dtReal = this.lastReal >= 0 ? Math.min(0.1, real - this.lastReal) : 0;
    this.clock += dtReal * this.timeScale;
    this.lastReal = real;
    const now = this.clock;
    if (!document.body.classList.contains('ingame')) return;
    const cam = this.camera;
    // gentle camera sway, and a small lean toward the winner
    const sway = Math.sin(now * 0.23) * 0.18;
    const wt = this.winAt > 0 ? Math.min(1, (now - this.winAt) / 1.2) : 0;
    const toward = this.winAt > 0 ? (this.winSeat === 0 ? new THREE.Vector3(0, 0, 2) : seatPos(this.winSeat, 0, 0, 3)) : new THREE.Vector3();
    const wantPos = this.camBase.pos.clone().add(new THREE.Vector3(sway, Math.sin(now * 0.17) * 0.08, 0)).addScaledVector(toward, 0.35 * wt);
    const wantLook = this.camBase.look.clone().addScaledVector(toward, 0.25 * wt);
    // frame-rate independent ease (same feel as 0.075 / 0.06 per frame at 60 fps)
    const k = 1 - Math.exp(-dtReal * (this.tweenCam ? 4.7 : 3.7));
    this.camCur.pos.lerp(wantPos, k);
    this.camCur.look.lerp(wantLook, k);
    cam.position.copy(this.camCur.pos);
    cam.lookAt(this.camCur.look);
    if (Math.abs(cam.fov - this.fovWant) > 0.01) { cam.fov += (this.fovWant - cam.fov) * k; cam.updateProjectionMatrix(); }
    if (this.tweenCam && this.camCur.pos.distanceTo(wantPos) < 0.05 && Math.abs(cam.fov - this.fovWant) < 0.05) {
      this.tweenCam = false;
      if (this.game && this.uiState) this.renderBadges(this.game, this.uiState);
    }
    this.frameCast(now);
    this.frameDice(now);
    {
      const o = this.uiState?.drawId != null ? this.tiles.get(this.uiState.drawId) : undefined;
      this.drawGlow.visible = !!o && !o.anim;
      if (o && !o.anim) {
        this.drawGlow.position.copy(o.g.position);
        // steady glow (no pulsing)
        this.drawGlow.scale.setScalar(2.85);
        this.drawGlow.material.opacity = 0.75;
      }
    }

    // dragging a hand tile: one re-layout per frame, and the dragged tile sits exactly at the pointer
    if (this.dragDirty && this.game && this.uiState) { this.dragDirty = false; this.render(this.game, this.uiState); }
    if (this.drag && this.dragPose && this.dragFrom) {
      const o = this.tiles.get(this.drag.id);
      if (o && o.g.parent === this.rig) {
        // lift out of the row over 0.12 s; sideways it follows the pointer from the first frame
        const k = easeOut(Math.min(1, (real - this.dragStartReal) / 0.12));
        const P = this.dragPose.p;
        o.g.position.set(P.x, this.dragFrom.p.y + (P.y - this.dragFrom.p.y) * k, P.z);
        o.g.quaternion.copy(this.dragPose.q);
        o.g.scale.setScalar(this.dragFrom.s + (this.dragPose.s - this.dragFrom.s) * k);
      }
    }
    // tile animation
    for (const o of this.order) {
      if (this.drag && o.id === this.drag.id && this.dragPose) continue;
      if (o.sw) {
        const w = o.sw;
        if (w.pre && now < w.t0) {
          // hands tip over in place, face down on the felt
          const k = easeIO(Math.min(1, (now - this.sweepAt) / 0.32));
          o.g.position.lerpVectors(w.fp, w.mp, k);
          o.g.quaternion.slerpQuaternions(w.fq, w.q1, k);
          o.g.scale.setScalar(w.fs + (1 - w.fs) * k);
          continue;
        }
        const e = easeIO(Math.max(0, Math.min(1, (now - w.t0) / w.d)));
        // slide flat on the felt (no hop), then drop into the hole
        const dd = Math.max(0, Math.min(1, (now - w.t0 - w.d) / SWEEP.drop));
        // the top layer of a wall stack eases down onto the felt before it reaches the raised hub
        const y = w.mp.y + (TT / 2 - w.mp.y) * easeIO(Math.max(0, (e - 0.45) / 0.4));
        o.g.position.set(w.mp.x + (w.to.x - w.mp.x) * e, y + (w.to.y - y) * dd * dd, w.mp.z + (w.to.z - w.mp.z) * e);
        o.g.quaternion.copy(w.pre ? w.q1 : w.fq);
        o.g.scale.setScalar(w.pre ? 1 : w.fs);
        continue;
      }
      const a = o.anim, p = o.pose;
      if (!p) continue;
      if (a) {
        const u = Math.max(0, Math.min(1, (now - a.t0) / a.dur));
        const e = a.out ? easeOut(u) : easeIO(u);
        o.g.position.lerpVectors(a.fp, p.p, e);
        o.g.position.y += Math.sin(Math.PI * u) * a.lift;
        o.g.quaternion.slerpQuaternions(a.fq, p.q, e);
        o.g.scale.setScalar(a.fs + (p.s - a.fs) * e);
        if (u >= 1) {
          if (a.bounce && now - a.t0 - a.dur < 0.2) {
            const v = (now - a.t0 - a.dur) / 0.2;
            o.g.position.y = p.p.y + Math.sin(Math.PI * v) * 0.09 * (1 - v);
          } else o.anim = null;
        }
      }
      // highlight halo
      if (o.glow) {
        if (!o.halo) {
          o.halo = new THREE.Mesh(this.haloGeo, new THREE.MeshBasicMaterial({ map: this.haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
          o.halo.rotation.x = Math.PI / 2;
          o.halo.position.y = -TT / 2 - 0.03;
          o.g.add(o.halo);
        }
        o.halo.visible = true;
        const m = o.halo.material as THREE.MeshBasicMaterial;
        m.color.set(o.glow === 'hint' ? 0x7fe0b0 : o.glow === 'win' ? 0xffc23a : 0xffd76a);
        m.opacity = 0.8;
      } else if (o.halo) o.halo.visible = false;
    }
    // auto-table
    if (this.riseAt > 0) {
      const t = now - this.riseAt;
      if (t >= RISE_END) {
        this.riseAt = -1;
        this.slots.forEach((m) => (m.visible = false));
      } else {
        const op = t < 0 ? 0 : t < RISE.open ? t / RISE.open : t > RISE_END - RISE.close ? (RISE_END - t) / RISE.close : 1;
        this.slots.forEach((m) => ((m.material as THREE.MeshBasicMaterial).opacity = 0.75 * Math.max(0, op)));
        for (const o of this.order) {
          if (o.anim) continue;
          const side = Math.floor(Math.floor(o.slot / 2) / 18) % 4;
          const u = Math.max(0, Math.min(1, (t - RISE.first - side * RISE.gap) / RISE.dur));
          o.g.position.y = o.pose!.p.y - DROP * (1 - easeBack(u));
        }
      }
    }
    if (this.sweepAt > 0 && now > this.sweepEnd) this.hubUp = false;
    // Light graphics (phones): the moving tiles cast no shadows during the cycle, to keep the frame rate up
    const castTiles = this.quality === 'high' || (this.sweepAt < 0 && this.riseAt < 0);
    this.ivoryIM.castShadow = this.backIM.castShadow = castTiles;
    this.hubY += ((this.hubUp ? HUB_LIFT : 0) - this.hubY) * 0.2;
    if (Math.abs(this.hubY) < 1e-3) this.hubY = 0;
    // shuffle inside the table: the hub hums (tiny shake) and a warm glow breathes around it
    const st = this.riseAt > 0 ? now - this.riseAt : -1;
    const hum = st >= 0 && st < RISE.first + RISE.gap * 3 ? Math.sin(Math.min(1, st / (RISE.first + RISE.gap * 3)) * Math.PI) : 0;
    this.hub.position.set(Math.sin(now * 61) * 0.012 * hum, this.hubY + Math.sin(now * 47) * 0.01 * hum, Math.cos(now * 53) * 0.012 * hum);
    this.hub.rotation.y = Math.sin(now * 37) * 0.006 * hum;
    (this.hubGlow.material as THREE.MeshBasicMaterial).opacity = 0.3 * hum;
    this.scene.updateMatrixWorld();
    // copy into the instanced bodies
    for (const o of this.order) {
      const mw = o.g.matrixWorld;
      const inRig = o.g.parent === this.rig;
      const [iv, bk, ivOff, bkOff] = inRig ? [this.ivoryRig, this.backRig, this.ivoryIM, this.backIM] : [this.ivoryIM, this.backIM, this.ivoryRig, this.backRig];
      iv.setMatrixAt(o.idx, this.tmpM.multiplyMatrices(mw, this.ivoryOff));
      bk.setMatrixAt(o.idx, this.tmpM.multiplyMatrices(mw, this.backOff));
      ivOff.setMatrixAt(o.idx, this.zero);
      bkOff.setMatrixAt(o.idx, this.zero);
    }
    for (const im of [this.ivoryIM, this.backIM, this.ivoryRig, this.backRig]) im.instanceMatrix.needsUpdate = true;

    // last discard marker
    const ld = this.lastDiscardId !== null ? this.tiles.get(this.lastDiscardId) : null;
    this.marker.visible = !!ld && !ld.anim && !this.uiState?.reveal;
    if (ld) {
      this.marker.position.copy(ld.g.position).setY(ld.g.position.y + 0.95 + Math.sin(now * 3.2) * 0.12);
      this.marker.rotation.y = now * 1.5;
    }

    // win: flare + petals
    if (this.winAt > 0) {
      const t2 = now - this.winAt;
      this.flare.intensity = t2 < 1.8 ? Math.sin((t2 / 1.8) * Math.PI) * 26 : 0;
      this.spot.intensity = 2.6 + (t2 < 1.8 ? Math.sin((t2 / 1.8) * Math.PI) * 0.8 : 0);
    } else { this.flare.intensity = 0; this.spot.intensity = 2.6; }
    const dt = 1 / 60;
    let anyPetal = false;
    for (let i = 0; i < 90; i++) {
      const ps = this.petalState[i];
      if (!ps || ps.life <= 0) { this.petals.setMatrixAt(i, this.zero); continue; }
      anyPetal = true;
      ps.life -= dt;
      ps.v.y -= 6 * dt; ps.v.multiplyScalar(0.985);
      if (ps.v.y < -1.6) ps.v.y = -1.6;
      ps.p.addScaledVector(ps.v, dt);
      ps.p.x += Math.sin(now * 3 + i) * 0.01;
      ps.r.x += ps.w.x * dt; ps.r.y += ps.w.y * dt; ps.r.z += ps.w.z * dt;
      if (ps.p.y < 0.05) { ps.p.y = 0.05; ps.v.set(0, 0, 0); ps.w.multiplyScalar(0.9); }
      const sc = Math.min(1, ps.life * 2);
      this.tmpM.compose(ps.p, new THREE.Quaternion().setFromEuler(ps.r), new THREE.Vector3(sc, sc, sc));
      this.petals.setMatrixAt(i, this.tmpM);
    }
    if (anyPetal || this.petals.visible) this.petals.instanceMatrix.needsUpdate = true;
    this.petals.visible = anyPetal;

    // ambience: lantern flicker, dust, steam
    this.lanternLight.intensity = 5;
    if (this.dust.visible) {
      const pos = this.dust.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + 0.004;
        if (y > 10) y = 0.5;
        pos.setXYZ(i, pos.getX(i) + Math.sin(now * 0.3 + i) * 0.003, y, pos.getZ(i) + Math.cos(now * 0.27 + i) * 0.003);
      }
      pos.needsUpdate = true;
    }
    this.steam.forEach((sp, i) => {
      const src = i < 5 ? [10.2, 0.6, -12.6] : [12.4, 0.6, -10.4];
      const u = ((now * 0.22 + i * 0.2) % 1);
      sp.position.set(src[0] + Math.sin(now + i) * 0.15 * u, src[1] + u * 2.2, src[2] + Math.cos(now * 0.8 + i) * 0.15 * u);
      sp.scale.setScalar(0.3 + u * 0.9);
      (sp.material as THREE.SpriteMaterial).opacity = Math.sin(u * Math.PI) * 0.22;
    });

    // labels under my tiles
    if (this.labelLayer.childElementCount) {
      const L = this.L;
      for (const o of this.order) {
        if (!o.label) continue;
        const show = o.mine && o.pose?.rig && !o.anim && document.body.classList.contains('labels') && this.uiState?.selected !== o.id;
        o.label.style.display = show ? '' : 'none';
        if (!show) continue;
        const v = new THREE.Vector3(0, 0, TL / 2).applyMatrix4(o.g.matrixWorld).project(cam);
        o.label.style.transform = `translate(${((v.x + 1) / 2 * L.W).toFixed(1)}px, ${((1 - v.y) / 2 * L.H + 4).toFixed(1)}px) translateX(-50%)`;
      }
    }
    this.markOccluders();
    this.renderer.render(this.scene, cam);
  }

  /** Every opaque part of the table (rail, felt, tiles, hub, props) writes stencil 1, so the seated friends are never drawn over it. */
  private markOccluders() {
    this.scene.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const mats = (o as THREE.Mesh).material;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        if (m.userData.occ || m.transparent) continue;
        m.userData.occ = true;
        m.stencilWrite = true;
        m.stencilRef = 1;
        m.stencilFunc = THREE.AlwaysStencilFunc;
        m.stencilZPass = THREE.ReplaceStencilOp;
      }
    });
  }
}

