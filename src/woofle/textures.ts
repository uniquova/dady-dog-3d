import { BH, NUTRITION_ROWS, PACK_PAD, SHEET_URL, SHEET_W, type Recipe } from './data';
import { mixHex, seededRandom } from './math';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

const RAW_SHEET_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261130_145413_b1274d7e-45d1-4518-8e49-1b8a462c65e3.png';

function loadImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

export async function loadSheetImage(): Promise<HTMLImageElement> {
  try {
    return await loadImageUrl(SHEET_URL);
  } catch {
    return await loadImageUrl(RAW_SHEET_URL);
  }
}

export async function waitForPackFonts(): Promise<void> {
  if (!('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('400 40px "Archivo Black"'),
      document.fonts.load('400 20px "DM Mono"'),
      document.fonts.load('500 20px "DM Mono"'),
      document.fonts.load('700 20px "Inter"'),
    ]);
    await document.fonts.ready;
  } catch {
    // Continue even if a font load call rejects
  }
}

export function buildFrontCanvas(img: HTMLImageElement, recipe: Recipe): HTMLCanvasElement {
  const [x, y, w, h] = recipe.box;
  const cw = Math.round((w + PACK_PAD * 2) * 1.5 * 0.75);
  const ch = Math.round(cw * BH);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const scale = img.naturalWidth / SHEET_W;
  const sx = (x - PACK_PAD) * scale;
  const sy = (y - PACK_PAD) * scale;
  const sw = (w + PACK_PAD * 2) * scale;
  const sh = (h + PACK_PAD * 2) * scale;

  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
  // Clear 2px edge guard to prevent stray border pixels from showing at steep 3D angles
  ctx.clearRect(0, 0, cw, 2);
  ctx.clearRect(0, ch - 2, cw, 2);
  ctx.clearRect(0, 0, 2, ch);
  ctx.clearRect(cw - 2, 0, 2, ch);
  return canvas;
}

export function buildBackCanvas(img: HTMLImageElement, recipe: Recipe): HTMLCanvasElement {
  const [x, y, w, h] = recipe.box;
  const W = Math.round((w + PACK_PAD * 2) * 1.5 * 0.75);
  const H = Math.round(W * BH);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const scale = img.naturalWidth / SHEET_W;
  const sx = (x - PACK_PAD) * scale;
  const sy = (y - PACK_PAD) * scale;
  const sw = (w + PACK_PAD * 2) * scale;
  const sh = (h + PACK_PAD * 2) * scale;

  // 1. Draw the crop mirrored horizontally to capture alpha silhouette and shading
  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  ctx.restore();

  // 2. Fill body and seal bands inside silhouette
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';

  const bandH = 0.075 * H;
  ctx.fillStyle = recipe.color;

  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, 0, W, bandH);
  ctx.fillRect(0, H - bandH, W, bandH);

  ctx.globalAlpha = 0.9;
  ctx.fillRect(0, bandH, W, H - 2 * bandH);

  // 3. Horizontal sheen gradient
  ctx.globalAlpha = 1;
  const sheen = ctx.createLinearGradient(0, 0, W, 0);
  sheen.addColorStop(0, 'rgba(0,0,0,0.10)');
  sheen.addColorStop(0.28, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(0.5, 'rgba(0,0,0,0)');
  sheen.addColorStop(0.8, 'rgba(0,0,0,0.04)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // 4. Typography and panels
  const ink = mixHex(recipe.color, '#1d1a22', 0.78);

  // "WOOFLE"
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `400 ${0.085 * W}px "Archivo Black", sans-serif`;
  ctx.fillText('WOOFLE', W * 0.5, H * 0.15);

  // "<NAME> · 150 G"
  const subtitle = `${recipe.name.toUpperCase()} · 150 G`;
  let subSize = 0.042 * W;
  ctx.font = `500 ${subSize}px "DM Mono", monospace`;
  const subWidth = ctx.measureText(subtitle).width;
  if (subWidth > W * 0.74) {
    subSize = (subSize * (W * 0.74)) / subWidth;
    ctx.font = `500 ${subSize}px "DM Mono", monospace`;
  }
  ctx.fillText(subtitle, W * 0.5, H * 0.185);

  // Info panel: white rounded rect at 92% opacity, x 15%..85%, y 21.5%..57.5%, radius 0.03W
  const px = W * 0.15;
  const py = H * 0.215;
  const pw = W * 0.7;
  const ph = H * 0.36;
  drawRoundedRect(ctx, px, py, pw, ph, 0.03 * W);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();

  const padX = W * 0.045;
  const innerL = px + padX;
  const innerR = px + pw - padX;
  let curY = py + H * 0.036;

  // "ANALYSIS"
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1d1a22';
  ctx.font = `400 ${0.058 * W}px "Archivo Black", sans-serif`;
  ctx.fillText('ANALYSIS', innerL, curY);

  // "Per 100 g of treats"
  curY += H * 0.025;
  ctx.fillStyle = 'rgba(29,26,34,0.68)';
  ctx.font = `400 ${0.032 * W}px "DM Mono", monospace`;
  ctx.fillText('Per 100 g of treats', innerL, curY);

  // Solid rule
  curY += H * 0.013;
  ctx.fillStyle = '#1d1a22';
  ctx.fillRect(innerL, curY, innerR - innerL, Math.max(2, W * 0.004));

  // 7 rows spaced 3.4% of H apart
  const rowStep = 0.034 * H;
  curY += rowStep * 0.92;
  for (let i = 0; i < NUTRITION_ROWS.length; i++) {
    const row = NUTRITION_ROWS[i];
    const weight = row.bold ? 500 : 400;
    ctx.font = `${weight} ${0.033 * W}px "DM Mono", monospace`;
    ctx.fillStyle = '#1d1a22';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, innerL, curY);
    ctx.textAlign = 'right';
    ctx.fillText(row.value, innerR, curY);

    // Hairline under each row
    ctx.fillStyle = 'rgba(29,26,34,0.16)';
    ctx.fillRect(innerL, curY + H * 0.0085, innerR - innerL, Math.max(1, W * 0.0018));
    curY += rowStep;
  }

  // "INGREDIENTS" at 62% height
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.font = `500 ${0.035 * W}px "DM Mono", monospace`;
  ctx.fillText('INGREDIENTS', W * 0.5, H * 0.62);

  // Ingredient list wrapped to 70% width in DM Mono 0.034W with 2.2% H line spacing
  ctx.font = `400 ${0.034 * W}px "DM Mono", monospace`;
  const maxLineW = W * 0.7;
  const words = recipe.ingredients.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxLineW && line) {
      lines.push(line);
      line = word;
    } else {
      line = testLine;
    }
  }
  if (line) lines.push(line);

  let ingY = H * 0.648;
  for (const ln of lines) {
    ctx.fillText(ln, W * 0.5, ingY);
    ingY += 0.022 * H;
  }

  // Barcode on white rounded card at 73.5% height
  const bcW = W * 0.54;
  const bcH = H * 0.115;
  const bcX = (W - bcW) * 0.5;
  const bcY = H * 0.735;
  drawRoundedRect(ctx, bcX, bcY, bcW, bcH, 0.02 * W);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();

  const rand = seededRandom(9001 + recipe.id * 7919);
  const barPadX = bcW * 0.08;
  const barTop = bcY + bcH * 0.12;
  const barBot = bcY + bcH * 0.73;
  const barAreaW = bcW - barPadX * 2;
  ctx.fillStyle = '#1d1a22';
  let bx = bcX + barPadX;
  const endX = bcX + barPadX + barAreaW;
  let isBar = true;
  while (bx < endX - 2) {
    const bw = Math.max(1.5, (isBar ? 1.5 + rand() * 5.2 : 1.5 + rand() * 3.8) * (W / 556));
    if (isBar && bx + bw <= endX) {
      ctx.fillRect(bx, barTop, bw, barBot - barTop);
    }
    bx += bw;
    isBar = !isBar;
  }

  ctx.fillStyle = '#1d1a22';
  ctx.font = `400 ${0.028 * W}px "DM Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`5 060942 8102${recipe.id}4`, W * 0.5, bcY + bcH * 0.87);

  // "BAKED SLOW" at 88.5% height
  ctx.fillStyle = ink;
  ctx.font = `500 ${0.036 * W}px "DM Mono", monospace`;
  ctx.fillText('BAKED SLOW', W * 0.5, H * 0.885);

  ctx.restore();
  ctx.clearRect(0, 0, W, 2);
  ctx.clearRect(0, H - 2, W, 2);
  ctx.clearRect(0, 0, 2, H);
  ctx.clearRect(W - 2, 0, 2, H);
  return canvas;
}

export function buildShadowCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.setTransform(1, 0, 0, 2, 0, 0);
  const grad = ctx.createRadialGradient(64, 88, 4, 64, 88, 40);
  grad.addColorStop(0, 'rgba(30,18,40,0.55)');
  grad.addColorStop(1, 'rgba(30,18,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return canvas;
}
