import { BH, RECIPES } from './data';
import { computeCameraParams, type PackScreenState } from './math';
import { buildBackCanvas, buildFrontCanvas, buildShadowCanvas } from './textures';
import type { ThreeStageHandle } from './threeStage';

const DEG2RAD = Math.PI / 180;
const STRIPS = 16;

interface FallbackPack {
  visible: boolean;
  recipeId: number;
  slotK: number;
  inHero: boolean;
  state: PackScreenState;
}

function emptyState(): PackScreenState {
  return {
    x: 0,
    y: 0,
    h: 0,
    rz: 0,
    ry: 0,
    rx: 0,
    z: 0,
    op: 0,
    sx: 1,
    sy: 1,
    shadow: 0,
  };
}

function createEmptyPack(recipeId: number): FallbackPack {
  return {
    visible: false,
    recipeId,
    slotK: 0,
    inHero: true,
    state: emptyState(),
  };
}

/**
 * High-fidelity 2D Canvas 3D-projected fallback renderer for browsers/iframes
 * where WebGL is disabled (e.g., GL_VENDOR = Disabled / software sandbox).
 * Renders the exact same front/back procedural pouch textures with perspective
 * strip foreshortening, 180° flips, storm spin, shadows, and raycast hit-testing.
 */
export function createCanvas2DStage(
  canvas: HTMLCanvasElement,
  sheetImg: HTMLImageElement,
): ThreeStageHandle | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const frontCanvases = RECIPES.map((r) => buildFrontCanvas(sheetImg, r));
  const backCanvases = RECIPES.map((r) => buildBackCanvas(sheetImg, r));
  const shadowCanvas = buildShadowCanvas();

  const pool: FallbackPack[] = [];
  for (let i = 0; i < 11; i++) {
    pool.push(createEmptyPack(i % RECIPES.length));
  }
  const traveller = createEmptyPack(1);
  const allPacks = [...pool, traveller];

  let curVw = Math.max(window.innerWidth, 1);
  let curVh = Math.max(window.innerHeight, 1);
  let dpr = Math.min(window.devicePixelRatio || 1, curVw < 820 ? 1.75 : 2);
  let camD = computeCameraParams(curVw, curVh).d;
  let disposed = false;

  function resize(vw: number, vh: number) {
    curVw = Math.max(vw, 1);
    curVh = Math.max(vh, 1);
    dpr = Math.min(window.devicePixelRatio || 1, curVw < 820 ? 1.75 : 2);
    canvas.style.height = `${curVh}px`;
    canvas.width = Math.round(curVw * dpr);
    canvas.height = Math.round(curVh * dpr);
    camD = computeCameraParams(curVw, curVh).d;
  }

  resize(curVw, curVh);

  function setPackData(pack: FallbackPack, recipeId: number, state: PackScreenState, slotK: number, inHero: boolean) {
    pack.recipeId = recipeId;
    pack.slotK = slotK;
    pack.inHero = inHero;
    if (state.op <= 0.01 || state.h <= 1) {
      pack.visible = false;
      return;
    }
    pack.visible = true;
    pack.state = { ...state };
  }

  function drawPack(pack: FallbackPack) {
    if (!ctx || !pack.visible) return;
    const st = pack.state;
    const gx = st.x - curVw / 2;
    const gy = curVh / 2 - st.y;
    const gz = st.z;

    const pScale = camD / Math.max(20, camD - gz);
    const px = curVw / 2 + gx * pScale;
    const py = curVh / 2 - gy * pScale;

    const worldH = st.h * st.sy;
    const worldW = (st.h / BH) * st.sx;

    const ryRad = st.ry * DEG2RAD;
    const rxRad = st.rx * DEG2RAD;
    const rzRad = st.rz * DEG2RAD;

    const cosY = Math.cos(ryRad);
    const sinY = Math.sin(ryRad);
    const showFront = cosY >= 0;
    const effCos = Math.abs(cosY);
    const effSin = showFront ? sinY : -sinY;
    const tiltYScale = Math.max(0.18, Math.cos(rxRad));

    // 1. Contact shadow behind pack
    const shOp = 0.5 * st.op * st.shadow;
    if (shOp > 0.005) {
      const shGz = gz - 0.32 * st.h;
      const shScale = camD / Math.max(20, camD - shGz);
      const shX = curVw / 2 + gx * shScale;
      const shY = curVh / 2 - (gy - 0.32 * st.h) * shScale;
      const widthSquash = Math.max(0.3, effCos);
      const shW = 1.25 * (st.h / BH) * widthSquash * st.sx * shScale;
      const shH = 1.04 * st.h * st.sy * shScale;

      ctx.save();
      ctx.globalAlpha = Math.min(1, shOp);
      ctx.translate(shX, shY);
      ctx.rotate(rzRad);
      ctx.drawImage(shadowCanvas, -shW / 2, -shH / 2, shW, shH);
      ctx.restore();
    }

    // 2. Perspective-projected vertical slices for 3D angle & 180° flip
    const src = showFront ? frontCanvases[pack.recipeId] : backCanvases[pack.recipeId];
    if (!src || effCos < 0.015) return;

    const srcW = src.width;
    const srcH = src.height;
    const sliceSrcW = srcW / STRIPS;

    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, st.op));
    ctx.translate(px, py);
    ctx.rotate(rzRad);

    for (let i = 0; i < STRIPS; i++) {
      const u0 = i / STRIPS;
      const u1 = (i + 1) / STRIPS;
      const lx0 = (u0 - 0.5) * worldW;
      const lx1 = (u1 - 0.5) * worldW;

      const x0 = lx0 * effCos;
      const x1 = lx1 * effCos;
      const z0 = -lx0 * effSin;
      const z1 = -lx1 * effSin;

      const s0 = camD / Math.max(20, camD - (gz + z0));
      const s1 = camD / Math.max(20, camD - (gz + z1));
      const sMid = (s0 + s1) * 0.5;

      const dx0 = x0 * s0;
      const dx1 = x1 * s1;
      const drawW = Math.max(0.5, dx1 - dx0 + 0.75);
      const drawH = worldH * sMid * tiltYScale;

      ctx.drawImage(
        src,
        u0 * srcW,
        0,
        sliceSrcW,
        srcH,
        dx0,
        -drawH / 2,
        drawW,
        drawH,
      );
    }

    ctx.restore();
  }

  function render() {
    if (disposed || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, curVw, curVh);

    const visiblePacks = allPacks.filter((p) => p.visible);
    visiblePacks.sort((a, b) => a.state.z - b.state.z);
    for (const p of visiblePacks) {
      drawPack(p);
    }
  }

  function raycastHero(clientX: number, clientY: number): number | null {
    const heroPacks = allPacks
      .filter((p) => p.visible && p.inHero)
      .sort((a, b) => b.state.z - a.state.z);

    for (const p of heroPacks) {
      const st = p.state;
      const gx = st.x - curVw / 2;
      const gy = curVh / 2 - st.y;
      const pScale = camD / Math.max(20, camD - st.z);
      const px = curVw / 2 + gx * pScale;
      const py = curVh / 2 - gy * pScale;
      const halfW = ((st.h / BH) * st.sx * Math.max(0.35, Math.abs(Math.cos(st.ry * DEG2RAD))) * pScale) / 2;
      const halfH = (st.h * st.sy * pScale) / 2;

      const dx = clientX - px;
      const dy = clientY - py;
      const cosR = Math.cos(-st.rz * DEG2RAD);
      const sinR = Math.sin(-st.rz * DEG2RAD);
      const lx = dx * cosR - dy * sinR;
      const ly = dx * sinR + dy * cosR;

      if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfH) {
        return Math.round(p.slotK);
      }
    }
    return null;
  }

  return {
    isSoftwareGl: false,
    ready: true,
    resize,
    setPoolPack(poolIdx, recipeId, state, slotK) {
      const p = pool[poolIdx];
      if (!p) return;
      setPackData(p, recipeId, state, slotK, true);
    },
    hidePoolPack(poolIdx) {
      const p = pool[poolIdx];
      if (!p) return;
      p.visible = false;
    },
    setTraveller(recipeId, state, slotK, inHero) {
      setPackData(traveller, recipeId, state, slotK, inHero);
    },
    render,
    afterDraw(cb) {
      return requestAnimationFrame(cb);
    },
    raycastHero,
    dispose() {
      disposed = true;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
  };
}
