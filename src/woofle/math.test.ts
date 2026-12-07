import test from 'node:test';
import assert from 'node:assert/strict';
import { BH, HS, RECIPES } from './data';
import {
  computeCameraParams,
  computePackVertexZ,
  computeSection2Scroll,
  computeSnapDuration,
  computeSnapTarget,
  computeStormPieceFrame,
  computeTravellerState,
  createStormPieces,
  evalArcSlot,
  glideEase,
  mixHex,
  sineEaseInOut,
  splitCardName,
  spriteBgStyle,
} from './math';

test('spriteBgStyle computes exact padded crop percentages', () => {
  const style = spriteBgStyle(RECIPES[1].box, 4);
  assert.equal(style.backgroundSize, `${((2688 / 494) * 100).toFixed(4)}% ${((1520 / 762) * 100).toFixed(4)}%`);
  assert.equal(
    style.backgroundPosition,
    `${((575 / (2688 - 494)) * 100).toFixed(4)}% ${((204 / (1520 - 762)) * 100).toFixed(4)}%`,
  );
});

test('BH matches padded pack aspect ratio', () => {
  assert.ok(Math.abs(BH - 762 / 494) < 1e-6);
});

test('glideEase matches fast start and soft settle', () => {
  assert.equal(glideEase(0), 0);
  assert.equal(glideEase(1), 1);
  const mid = glideEase(0.2);
  assert.ok(mid > 0.42 && mid < 0.62, `expected ~0.5 at t=0.2, got ${mid}`);
});

test('evalArcSlot positions centre pack largest and fades beyond 3.3', () => {
  const center = evalArcSlot(0, 720, 372, 1, 1);
  const side1 = evalArcSlot(1, 720, 372, 1, 1);
  const sideNeg1 = evalArcSlot(-1, 720, 372, 1, 1);
  const far = evalArcSlot(3.9, 720, 372, 1, 1);

  assert.equal(center.x, 720);
  assert.equal(center.y, 372);
  assert.equal(center.h, 430 * HS);
  assert.equal(center.op, 1);

  assert.equal(side1.x, 720 + 245);
  assert.equal(sideNeg1.x, 720 - 245);
  assert.equal(side1.rz, 4);
  assert.equal(sideNeg1.rz, -4);
  assert.equal(side1.ry, 16);
  assert.equal(sideNeg1.ry, -16);
  assert.equal(side1.z, -34);
  assert.ok(center.h > side1.h);
  assert.equal(far.op, 0);
});

test('computePackVertexZ forms crimp seal at top and puffed pillow in body', () => {
  const sealZ = computePackVertexZ(0.5, 0.96);
  assert.ok(sealZ >= 0.006 && sealZ <= 0.0121);

  const centerZ = computePackVertexZ(0.5, 0.5);
  const edgeZ = computePackVertexZ(0.0, 0.5);
  assert.ok(centerZ > 0.1, `expected puffed center > 0.1, got ${centerZ}`);
  assert.ok(centerZ > edgeZ + 0.08);
});

test('computeSection2Scroll maps p to 4 steps and storm q', () => {
  const s0 = computeSection2Scroll(0, 4500, 900);
  assert.equal(s0.step, 0);
  assert.equal(s0.q, 0);
  assert.equal(s0.pinY, 0);

  const s1 = computeSection2Scroll(-900, 4500, 900);
  assert.equal(s1.step, 1);
  assert.equal(s1.q, 0);

  const s3 = computeSection2Scroll(-2400, 4500, 900);
  assert.equal(s3.step, 3);
  assert.equal(s3.q, 0);

  const storm = computeSection2Scroll(-3240, 4500, 900);
  assert.equal(storm.step, 3);
  assert.ok(storm.q > 0.5 && storm.q < 0.7);
});

test('computeTravellerState blends A -> B -> C seamlessly', () => {
  const a = evalArcSlot(0, 720, 372, 1, 1);
  const b = { ...a, x: 830, y: 457, rz: 14, ry: 720 };
  const c = { ...a, x: 400, y: 500, rz: 0, ry: 720, z: 30, shadow: 0.7 };

  const atHero = computeTravellerState(a, b, c, 0, 0);
  assert.equal(atHero.x, a.x);

  const atInside = computeTravellerState(a, b, c, 1, 0);
  assert.equal(atInside.x, b.x);
  assert.equal(atInside.rz, 14);

  const atCard = computeTravellerState(a, b, c, 1, 1);
  assert.equal(atCard.x, c.x);
  assert.equal(atCard.z, 30);
  assert.equal(atCard.shadow, 0.7);
});

test('computeStormPieceFrame hides outside (0,1) and flies outward inside', () => {
  const pieces = createStormPieces(20);
  assert.equal(pieces.length, 20);
  assert.equal(pieces.filter((p) => p.useActiveBit).length, 14);

  const before = computeStormPieceFrame(pieces[0], 0, 1440, 900);
  const mid = computeStormPieceFrame(pieces[0], 0.5, 1440, 900);
  const after = computeStormPieceFrame(pieces[0], 1, 1440, 900);

  assert.equal(before.visible, false);
  assert.equal(mid.visible, true);
  assert.ok(mid.opacity > 0);
  assert.equal(after.visible, false);
});

test('camera, mixHex, snap, and card name split behave as specified', () => {
  const cam = computeCameraParams(1440, 900);
  assert.equal(cam.d, 1500);
  assert.ok(Math.abs(cam.fov - (2 * Math.atan(450 / 1500) * 180) / Math.PI) < 1e-6);

  assert.equal(mixHex('#a7b4e3', '#1d1a22', 0), '#a7b4e3');
  assert.equal(mixHex('#a7b4e3', '#1d1a22', 1), '#1d1a22');

  assert.equal(computeSnapTarget(1.1, 0), 1);
  assert.equal(computeSnapTarget(1.1, 0.02), 3);
  assert.ok(computeSnapDuration(1, 1.05) >= 380);
  assert.ok(Math.abs(sineEaseInOut(0.5) - 0.5) < 1e-12);

  assert.deepEqual(splitCardName('Salmon & Sweet Potato'), ['Salmon', '& Sweet Potato']);
  assert.deepEqual(splitCardName('Blueberry Oat'), ['Blueberry', 'Oat']);
});
