import { BH, PACK_SHAPE, RECIPES } from './data';
import { computeCameraParams, computePackVertexZ, type PackScreenState } from './math';
import {
  buildBackCanvas,
  buildFrontCanvas,
  buildShadowCanvas,
  loadSheetImage,
  waitForPackFonts,
} from './textures';
import { createCanvas2DStage } from './canvasFallback';

/* eslint-disable @typescript-eslint/no-explicit-any */
interface PackInstance {
  group: any;
  frontMesh: any;
  backMesh: any;
  frontMat: any;
  backMat: any;
  shadowMesh: any;
  shadowMat: any;
  recipeId: number;
  slotK: number;
  inHero: boolean;
}

export interface ThreeStageHandle {
  isSoftwareGl: boolean;
  ready: boolean;
  resize: (vw: number, vh: number) => void;
  setPoolPack: (poolIdx: number, recipeId: number, state: PackScreenState, slotK: number) => void;
  hidePoolPack: (poolIdx: number) => void;
  setTraveller: (recipeId: number, state: PackScreenState, slotK: number, inHero: boolean) => void;
  render: () => void;
  afterDraw: (cb: () => void) => number;
  raycastHero: (clientX: number, clientY: number) => number | null;
  dispose: () => void;
}

const DEG2RAD = Math.PI / 180;

function probeWebGL(): { available: boolean; isSoftwareGl: boolean } {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('nogl') === '1') {
    return { available: false, isSoftwareGl: false };
  }
  try {
    const probe = document.createElement('canvas');
    const gl =
      (probe.getContext('webgl2', { alpha: true }) as WebGL2RenderingContext | null) ||
      (probe.getContext('webgl', { alpha: true }) as WebGLRenderingContext | null);
    if (!gl) {
      return { available: false, isSoftwareGl: false };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { available: true, isSoftwareGl };
  } catch {
    return { available: false, isSoftwareGl: false };
  }
}

const THREE_CDN_URL = 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js';
const ROOM_ENV_SPEC = 'three/addons/environments/RoomEnvironment.js';

function createFallbackRoomEnvironment(THREE: any): any {
  const envScene = new THREE.Scene();
  const boxGeo = new THREE.BoxGeometry();
  boxGeo.deleteAttribute('uv');

  const roomMat = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
  const room = new THREE.Mesh(boxGeo, roomMat);
  room.position.set(-0.757, 13.219, 0.717);
  room.scale.set(31.713, 28.305, 28.591);
  envScene.add(room);

  const mainLight = new THREE.PointLight(0xffffff, 900, 28, 2);
  mainLight.position.set(0.418, 16.199, 0.3);
  envScene.add(mainLight);

  const makeAreaLight = (
    intensity: number,
    pos: [number, number, number],
    rotY: number,
    scale: [number, number, number],
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setScalar(intensity),
    });
    const mesh = new THREE.Mesh(boxGeo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.y = rotY;
    mesh.scale.set(scale[0], scale[1], scale[2]);
    envScene.add(mesh);
  };

  makeAreaLight(50, [-10.906, 2.009, 1.846], 0, [0.1, 1, 1]);
  makeAreaLight(17, [-16.116, 14.37, 8.208], 0, [0.1, 2.428, 2.739]);
  makeAreaLight(17, [-16.109, 18.021, -8.207], 0, [0.1, 2.425, 2.751]);
  makeAreaLight(17, [14.904, 12.198, -1.832], 0, [0.15, 4.265, 6.331]);
  makeAreaLight(43, [-0.462, 8.89, 14.52], 0, [4.38, 5.441, 0.088]);
  makeAreaLight(20, [3.235, 11.486, -12.541], 0, [2.5, 2, 0.1]);
  makeAreaLight(100, [0.952, 20, 0.628], 0, [2, 0.1, 2]);

  return envScene;
}

async function loadRoomEnvScene(THREE: any): Promise<any> {
  try {
    const mod = await import(/* @vite-ignore */ ROOM_ENV_SPEC);
    if (mod && typeof mod.RoomEnvironment === 'function') {
      return new mod.RoomEnvironment();
    }
  } catch {
    // Preview iframe may inject a module script before importmap; use matching studio scene
  }
  return createFallbackRoomEnvironment(THREE);
}

export async function createThreeStage(canvas: HTMLCanvasElement): Promise<ThreeStageHandle | null> {
  const glProbe = probeWebGL();
  const [sheetImg] = await Promise.all([loadSheetImage(), waitForPackFonts()]);

  if (!glProbe.available) {
    return createCanvas2DStage(canvas, sheetImg);
  }

  let THREE: any;
  try {
    THREE = await import(/* @vite-ignore */ THREE_CDN_URL);
  } catch {
    return createCanvas2DStage(canvas, sheetImg);
  }

  const isSoftwareGl = glProbe.isSoftwareGl;
  const ctx =
    (canvas.getContext('webgl2', {
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'default',
    }) as WebGL2RenderingContext | null) ||
    (canvas.getContext('webgl', {
      alpha: true,
      antialias: !isSoftwareGl,
      powerPreference: 'default',
    }) as WebGLRenderingContext | null);

  if (!ctx) {
    return createCanvas2DStage(canvas, sheetImg);
  }

  let renderer: any;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      context: ctx,
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'default',
    });
  } catch {
    return createCanvas2DStage(canvas, sheetImg);
  }

  const envScene = await loadRoomEnvScene(THREE);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  // Soft studio environment reflections via RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(envScene, 0.04);
  scene.environment = envTarget.texture;
  pmrem.dispose();
  if (typeof envScene.dispose === 'function') {
    envScene.dispose();
  }

  // Lights: Ambient 0.55 + Directional key 1.1 from (-0.6, 0.9, 1.4)
  const ambient = new THREE.AmbientLight(0xffffff, 0.55);
  scene.add(ambient);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
  keyLight.position.set(-0.6, 0.9, 1.4);
  scene.add(keyLight);

  // Camera
  let curVw = window.innerWidth;
  let curVh = window.innerHeight;
  const initialCam = computeCameraParams(curVw, curVh);
  const camera = new THREE.PerspectiveCamera(
    initialCam.fov,
    curVw / Math.max(curVh, 1),
    10,
    4 * initialCam.d,
  );
  camera.position.set(0, 0, initialCam.d);

  // Shared Geometry: front & back PlaneGeometry(1, BH, 30, 64)
  const frontGeo = new THREE.PlaneGeometry(1, BH, 30, 64);
  const fPos = frontGeo.attributes.position;
  const fUv = frontGeo.attributes.uv;
  for (let i = 0; i < fPos.count; i++) {
    const u = fUv.getX(i);
    const v = fUv.getY(i);
    fPos.setZ(i, computePackVertexZ(u, v, PACK_SHAPE));
  }
  fPos.needsUpdate = true;
  frontGeo.computeVertexNormals();

  const backGeo = new THREE.PlaneGeometry(1, BH, 30, 64);
  const bPos = backGeo.attributes.position;
  const bUv = backGeo.attributes.uv;
  for (let i = 0; i < bPos.count; i++) {
    const u = bUv.getX(i);
    const v = bUv.getY(i);
    bPos.setZ(i, -computePackVertexZ(u, v, PACK_SHAPE));
    bUv.setX(i, 1 - u);
  }
  bPos.needsUpdate = true;
  bUv.needsUpdate = true;
  const bIdx = backGeo.index;
  if (bIdx) {
    for (let i = 0; i < bIdx.count; i += 3) {
      const i1 = bIdx.getX(i + 1);
      const i2 = bIdx.getX(i + 2);
      bIdx.setX(i + 1, i2);
      bIdx.setX(i + 2, i1);
    }
    bIdx.needsUpdate = true;
  }
  backGeo.computeVertexNormals();

  const shadowGeo = new THREE.PlaneGeometry(1.25, 1.04 * BH);

  // Textures per recipe
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const frontTextures: any[] = [];
  const backTextures: any[] = [];

  for (const recipe of RECIPES) {
    const fTex = new THREE.CanvasTexture(buildFrontCanvas(sheetImg, recipe));
    fTex.colorSpace = THREE.SRGBColorSpace;
    fTex.wrapS = THREE.ClampToEdgeWrapping;
    fTex.wrapT = THREE.ClampToEdgeWrapping;
    fTex.anisotropy = maxAniso;
    fTex.needsUpdate = true;
    frontTextures.push(fTex);

    const bTex = new THREE.CanvasTexture(buildBackCanvas(sheetImg, recipe));
    bTex.colorSpace = THREE.SRGBColorSpace;
    bTex.wrapS = THREE.ClampToEdgeWrapping;
    bTex.wrapT = THREE.ClampToEdgeWrapping;
    bTex.anisotropy = maxAniso;
    bTex.needsUpdate = true;
    backTextures.push(bTex);
  }

  const shadowTexture = new THREE.CanvasTexture(buildShadowCanvas());
  shadowTexture.colorSpace = THREE.SRGBColorSpace;
  shadowTexture.needsUpdate = true;

  function makePackInstance(initialRecipe: number): PackInstance {
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: frontTextures[initialRecipe],
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.45,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.42,
    });
    const backMat = new THREE.MeshPhysicalMaterial({
      map: backTextures[initialRecipe],
      transparent: true,
      alphaTest: 0.15,
      roughness: 0.45,
      metalness: 0,
      clearcoat: 0.5,
      clearcoatRoughness: 0.32,
      envMapIntensity: 0.42,
    });

    const frontMesh = new THREE.Mesh(frontGeo, frontMat);
    const backMesh = new THREE.Mesh(backGeo, backMat);
    const group = new THREE.Group();
    group.rotation.order = 'ZYX';
    group.add(frontMesh, backMesh);
    group.visible = false;
    scene.add(group);

    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.renderOrder = -1;
    shadowMesh.visible = false;
    scene.add(shadowMesh);

    const inst: PackInstance = {
      group,
      frontMesh,
      backMesh,
      frontMat,
      backMat,
      shadowMesh,
      shadowMat,
      recipeId: initialRecipe,
      slotK: 0,
      inHero: true,
    };
    frontMesh.userData.pack = inst;
    backMesh.userData.pack = inst;
    return inst;
  }

  // Pool of 11 hero packs + 1 dedicated traveller pack
  const pool: PackInstance[] = [];
  for (let i = 0; i < 11; i++) {
    pool.push(makePackInstance(i % RECIPES.length));
  }
  const traveller = makePackInstance(1);
  const allPacks = [...pool, traveller];

  function applyPackState(pack: PackInstance, recipeId: number, state: PackScreenState) {
    if (pack.recipeId !== recipeId) {
      pack.recipeId = recipeId;
      pack.frontMat.map = frontTextures[recipeId];
      pack.backMat.map = backTextures[recipeId];
      pack.frontMat.needsUpdate = true;
      pack.backMat.needsUpdate = true;
    }

    if (state.op <= 0.01 || state.h <= 1) {
      pack.group.visible = false;
      pack.shadowMesh.visible = false;
      return;
    }

    pack.group.visible = true;
    const gx = state.x - curVw / 2;
    const gy = curVh / 2 - state.y;
    const gz = state.z;
    const baseScale = state.h / BH;

    pack.group.position.set(gx, gy, gz);
    pack.group.scale.set(baseScale * state.sx, baseScale * state.sy, baseScale);
    pack.group.rotation.set(state.rx * DEG2RAD, state.ry * DEG2RAD, -state.rz * DEG2RAD);

    pack.frontMat.opacity = state.op;
    pack.backMat.opacity = state.op;
    const dynAlphaTest = 0.15 * state.op;
    pack.frontMat.alphaTest = dynAlphaTest;
    pack.backMat.alphaTest = dynAlphaTest;

    const shOp = 0.5 * state.op * state.shadow;
    if (shOp > 0.005) {
      pack.shadowMesh.visible = true;
      pack.shadowMesh.position.set(gx, gy - 0.32 * state.h, gz - 0.32 * state.h);
      pack.shadowMesh.rotation.set(0, 0, -state.rz * DEG2RAD);
      const widthSquash = Math.max(0.3, Math.abs(Math.cos(state.ry * DEG2RAD)));
      pack.shadowMesh.scale.set(baseScale * widthSquash * state.sx, baseScale * state.sy, 1);
      pack.shadowMat.opacity = shOp;
    } else {
      pack.shadowMesh.visible = false;
    }
  }

  function resize(vw: number, vh: number) {
    curVw = Math.max(vw, 1);
    curVh = Math.max(vh, 1);
    canvas.style.height = `${curVh}px`;

    const dprCap = curVw < 820 ? 1.75 : 2;
    const pr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap);
    renderer.setPixelRatio(pr);
    renderer.setSize(curVw, curVh, false);

    const cam = computeCameraParams(curVw, curVh);
    camera.fov = cam.fov;
    camera.aspect = curVw / curVh;
    camera.near = 10;
    camera.far = 4 * cam.d;
    camera.position.set(0, 0, cam.d);
    camera.updateProjectionMatrix();
  }

  resize(curVw, curVh);

  // Reusable raycaster & NDC vector (zero GC)
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitTargets: any[] = [];

  function raycastHero(clientX: number, clientY: number): number | null {
    ndc.set((clientX / curVw) * 2 - 1, -(clientY / curVh) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    hitTargets.length = 0;
    for (const p of allPacks) {
      if (p.group.visible && p.inHero) {
        hitTargets.push(p.frontMesh, p.backMesh);
      }
    }
    if (hitTargets.length === 0) return null;
    const hits = raycaster.intersectObjects(hitTargets, false);
    if (hits.length === 0) return null;
    const hitPack = hits[0].object.userData.pack as PackInstance | undefined;
    return hitPack ? Math.round(hitPack.slotK) : null;
  }

  let disposed = false;

  function afterDraw(cb: () => void): number {
    if (disposed) return 0;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          window.setTimeout(cb, 80);
        }
      };
      return window.setTimeout(poll, 5);
    }
    return window.setTimeout(cb, 80);
  }

  return {
    isSoftwareGl,
    ready: true,
    resize,
    setPoolPack(poolIdx, recipeId, state, slotK) {
      const p = pool[poolIdx];
      if (!p) return;
      p.slotK = slotK;
      p.inHero = true;
      applyPackState(p, recipeId, state);
    },
    hidePoolPack(poolIdx) {
      const p = pool[poolIdx];
      if (!p) return;
      p.group.visible = false;
      p.shadowMesh.visible = false;
    },
    setTraveller(recipeId, state, slotK, inHero) {
      traveller.slotK = slotK;
      traveller.inHero = inHero;
      applyPackState(traveller, recipeId, state);
    },
    render() {
      if (!disposed) {
        renderer.render(scene, camera);
      }
    },
    afterDraw,
    raycastHero,
    dispose() {
      disposed = true;
      frontGeo.dispose();
      backGeo.dispose();
      shadowGeo.dispose();
      shadowTexture.dispose();
      envTarget.dispose();
      for (const t of frontTextures) t.dispose();
      for (const t of backTextures) t.dispose();
      for (const p of allPacks) {
        p.frontMat.dispose();
        p.backMat.dispose();
        p.shadowMat.dispose();
      }
      renderer.dispose();
    },
  };
}
