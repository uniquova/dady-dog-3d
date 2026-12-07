import { HS, PACK_SHAPE, SHEET_H, SHEET_W, type CropBox, type PackShape } from './data';

export interface PackScreenState {
  x: number;
  y: number;
  h: number;
  rz: number;
  ry: number;
  rx: number;
  z: number;
  op: number;
  sx: number;
  sy: number;
  shadow: number;
}

export function clamp(v: number, lo = 0, hi = 1): number {
  const res = v < lo ? lo : v > hi ? hi : v;
  return res === 0 ? 0 : res;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/** Exact CSS cubic-bezier(x1, y1, x2, y2) evaluator at progress x in [0, 1]. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;

  let t = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-6) return sampleY(t);
    const dx = sampleDX(t);
    if (Math.abs(dx) < 1e-6) break;
    t -= err / dx;
  }

  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 16; i++) {
    const cur = sampleX(t);
    if (Math.abs(cur - x) < 1e-6) break;
    if (cur < x) lo = t;
    else hi = t;
    t = 0.5 * (lo + hi);
  }
  return sampleY(t);
}

/** Glide curve fitted to the reference: cubic-bezier(.25,.75,.2,1) */
export function glideEase(t: number): number {
  return cubicBezier(0.25, 0.75, 0.2, 1, t);
}

/** Hero sweep entrance curve: cubic-bezier(.16,1,.3,1) */
export function entranceEase(t: number): number {
  return cubicBezier(0.16, 1, 0.3, 1, t);
}

/** Sine ease-in-out used for section 2 flips and traveller blending */
export function sineEaseInOut(t: number): number {
  const c = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

/** CSS sprite crop helper for a box [x, y, w, h] with padding pad */
export function spriteBgStyle(
  box: CropBox,
  pad = 0,
  sw = SHEET_W,
  sh = SHEET_H,
): { backgroundSize: string; backgroundPosition: string } {
  const x = box[0] - pad;
  const y = box[1] - pad;
  const w = box[2] + 2 * pad;
  const h = box[3] + 2 * pad;
  const sizeX = (sw / w) * 100;
  const sizeY = (sh / h) * 100;
  const posX = (x / (sw - w)) * 100;
  const posY = (y / (sh - h)) * 100;
  return {
    backgroundSize: `${sizeX.toFixed(4)}% ${sizeY.toFixed(4)}%`,
    backgroundPosition: `${posX.toFixed(4)}% ${posY.toFixed(4)}%`,
  };
}

/** Mix hex colour A toward hex colour B by weight in [0, 1] */
export function mixHex(hexA: string, hexB: string, weight: number): string {
  const parse = (h: string) => {
    const clean = h.replace('#', '');
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  };
  const [r1, g1, b1] = parse(hexA);
  const [r2, g2, b2] = parse(hexB);
  const t = clamp(weight, 0, 1);
  const r = Math.round(lerp(r1, r2, t));
  const g = Math.round(lerp(g1, g2, t));
  const b = Math.round(lerp(b1, b2, t));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

/** Deterministic Mulberry32 PRNG */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Arc slot table for |k| = 0..4 */
export const ARC_SLOTS = [
  { dx: 0, dy: 0, h: 430, rz: 0, ry: 0 },
  { dx: 245, dy: 24, h: 330, rz: 4, ry: 16 },
  { dx: 452, dy: 44, h: 312, rz: 8, ry: 26 },
  { dx: 660, dy: 80, h: 296, rz: 12, ry: 34 },
  { dx: 860, dy: 118, h: 280, rz: 15, ry: 40 },
] as const;

export function evalArcSlot(
  k: number,
  cx: number,
  cy: number,
  u: number,
  xSpread = 1,
): PackScreenState {
  const sign = k < 0 ? -1 : 1;
  const ak = Math.min(Math.abs(k), 4);
  const i0 = Math.min(Math.floor(ak), 3);
  const frac = ak - i0;
  const s0 = ARC_SLOTS[i0];
  const s1 = ARC_SLOTS[i0 + 1];

  const dx = lerp(s0.dx, s1.dx, frac) * sign * u * xSpread;
  const dy = lerp(s0.dy, s1.dy, frac) * u;
  const slotH = lerp(s0.h, s1.h, frac);
  const rz = lerp(s0.rz, s1.rz, frac) * sign;
  const ry = lerp(s0.ry, s1.ry, frac) * sign;
  const z = -ak * 34 * u;

  let op = 1;
  if (ak > 3.3) {
    op = clamp(1 - (ak - 3.3) / (3.9 - 3.3), 0, 1);
  }

  return {
    x: cx + dx,
    y: cy + dy,
    h: slotH * u * HS,
    rz,
    ry,
    rx: 0,
    z,
    op,
    sx: 1,
    sy: 1,
    shadow: 1,
  };
}

/** Vertex z displacement for the puffed doypack geometry */
export function computePackVertexZ(u: number, v: number, shape: PackShape = PACK_SHAPE): number {
  const top = 1 - v;
  const bottom = v;
  if (top < shape.crTop || bottom < shape.crBot) {
    return 0.006 + 0.006 * Math.abs(Math.sin(u * Math.PI * 34));
  }
  const ex = Math.abs(2 * u - 1);
  const ev = Math.min(top - shape.crTop, bottom - shape.crBot);
  const across = Math.pow(Math.max(0, 1 - Math.pow(ex, 2.6)), 0.62);
  const along = Math.pow(clamp(ev / 0.11, 0, 1), 0.7);
  return 0.012 + shape.puff * across * along + 0.004 * Math.sin(23 * u + 31 * v) * across;
}

/** Camera distance D and vertical FOV in degrees so 1 world unit == 1 CSS px at z=0 */
export function computeCameraParams(vw: number, vh: number): { d: number; fov: number } {
  const safeH = Math.max(vh, 1);
  const d = clamp(1500 * Math.min(vw / 1440, safeH / 900), 1000, 2200);
  const fov = (2 * Math.atan(safeH / 2 / d) * 180) / Math.PI;
  return { d, fov };
}

/** Section 2 scroll progress, step index (0..3), storm q (0..1), and sticky-equivalent pinY */
export function computeSection2Scroll(
  sectionTop: number,
  sectionHeight: number,
  vh: number,
): { p: number; step: number; q: number; pinY: number; visible: boolean } {
  const span = Math.max(sectionHeight - vh, 1);
  const p = clamp(-sectionTop / span, 0, 1);
  const step = Math.floor(Math.min(p, 0.759) / 0.19);
  const q = clamp((p - 0.76) / 0.24, 0, 1);
  const sectionBottom = sectionTop + sectionHeight;
  let pinY = 0;
  if (sectionTop > 0) {
    pinY = sectionTop;
  } else if (sectionBottom < vh) {
    pinY = sectionBottom - vh;
  }
  const visible = sectionBottom > 0 && sectionTop < vh;
  return { p, step, q, pinY, visible };
}

export function lerpPackState(a: PackScreenState, b: PackScreenState, t: number): PackScreenState {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    h: lerp(a.h, b.h, t),
    rz: lerp(a.rz, b.rz, t),
    ry: lerp(a.ry, b.ry, t),
    rx: lerp(a.rx, b.rx, t),
    z: lerp(a.z, b.z, t),
    op: lerp(a.op, b.op, t),
    sx: lerp(a.sx, b.sx, t),
    sy: lerp(a.sy, b.sy, t),
    shadow: lerp(a.shadow, b.shadow, t),
  };
}

/** Blend traveller pack state across Hero (A) -> Inside (B) -> Shop Card (C) */
export function computeTravellerState(
  a: PackScreenState,
  b: PackScreenState,
  c: PackScreenState,
  p1: number,
  p3: number,
): PackScreenState {
  let state = a;
  if (p1 > 0) {
    state = lerpPackState(state, b, sineEaseInOut(p1));
  }
  if (p3 > 0) {
    state = lerpPackState(state, c, sineEaseInOut(p3));
  }
  return state;
}

export interface StormPieceSpec {
  angle: number;
  phase: number;
  spin: number;
  sizeFactor: number;
  useActiveBit: boolean;
  fallbackBit: number;
}

export function createStormPieces(count = 20): StormPieceSpec[] {
  const rand = seededRandom(42077);
  const pieces: StormPieceSpec[] = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const phase = i / count + rand() * 0.03;
    const spin = (rand() < 0.5 ? -1 : 1) * (240 + rand() * 120);
    const sizeFactor = 0.7 + rand() * 0.7;
    const useActiveBit = i < Math.round(count * 0.7);
    const fallbackBit = Math.floor(rand() * 5);
    pieces.push({ angle, phase, spin, sizeFactor, useActiveBit, fallbackBit });
  }
  return pieces;
}

export interface StormPieceFrame {
  visible: boolean;
  x: number;
  y: number;
  size: number;
  rot: number;
  opacity: number;
}

export function computeStormPieceFrame(
  piece: StormPieceSpec,
  q: number,
  vw: number,
  vh: number,
): StormPieceFrame {
  if (q <= 0 || q >= 1) {
    return { visible: false, x: 0, y: 0, size: 0, rot: 0, opacity: 0 };
  }
  const s = clamp((q - 0.45 * piece.phase) / 0.55, 0, 1);
  if (s <= 0 || s >= 1) {
    return { visible: false, x: 0, y: 0, size: 0, rot: 0, opacity: 0 };
  }
  const R = 0.55 * Math.hypot(vw, vh);
  const baseSize = 0.085 * Math.min(vw, vh);
  const radius = (0.06 + Math.pow(s, 1.5) * 0.95) * R;
  const x = vw / 2 + Math.cos(piece.angle) * radius;
  const y = vh / 2 + Math.sin(piece.angle) * radius * 0.8;
  const size = (0.2 + 1.7 * s) * baseSize * piece.sizeFactor;
  const rot = piece.spin * s;
  const opacity = Math.sin(Math.PI * s) * clamp(5 * q, 0, 1) * clamp(6 * (1 - q), 0, 1);
  return { visible: opacity > 0.005, x, y, size, rot, opacity };
}

export function computeSnapTarget(pos: number, velocity: number): number {
  return Math.round(pos + clamp(velocity * 220, -2, 2));
}

export function computeSnapDuration(pos: number, to: number): number {
  return Math.max(380, 650 * Math.min(1, Math.abs(to - pos) + 0.35));
}

/** Split recipe name into two lines at the first space for shop cards */
export function splitCardName(name: string): [string, string] {
  const idx = name.indexOf(' ');
  if (idx === -1) return [name, ''];
  return [name.slice(0, idx), name.slice(idx + 1)];
}
