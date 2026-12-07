import { HERO_BITS } from './data';
import { clamp } from './math';

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (!measureCtx && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    measureCtx = c.getContext('2d');
  }
  return measureCtx;
}

export function computeHeroTitleFontSize(name: string, vw: number, vh: number): number {
  const upper = name.toUpperCase();
  const ctx = getMeasureCtx();
  if (ctx) {
    ctx.font = '400 100px "Archivo Black", sans-serif';
  }

  if (vw >= 820) {
    const u = Math.min(vw / 1440, vh / 900);
    const isPortraitTablet = vw <= 1040 && vh > vw * 1.1;
    const base = isPortraitTablet ? clamp(vw * 0.088, 56, 78) : 96 * u;
    if (!ctx) return base;
    const w = ctx.measureText(upper).width || 1;
    const maxW = isPortraitTablet ? vw - 64 : 760 * u;
    return Math.min(base, (maxW * 100) / w);
  }

  // Phone layout (< 820px)
  const isLandscape = vh <= 480 && vw > vh;
  const words = upper.split(/\s+/);
  const isShortPhone = vh < 700;
  const multiLineCap =
    words.length >= 3
      ? isShortPhone
        ? clamp(vw * 0.094, 28, 38)
        : clamp(vw * 0.105, 32, 46)
      : isShortPhone
        ? clamp(vw * 0.114, 34, 48)
        : clamp(vw * 0.125, 38, 56);
  const base = isLandscape ? clamp(vh * 0.095, 28, 36) : multiLineCap;
  if (!ctx) return base;
  let longest = 1;
  for (const word of words) {
    const w = ctx.measureText(word).width;
    if (w > longest) longest = w;
  }
  return Math.min(base, ((vw - 36) * 100) / longest);
}

function buildTitleLayer(text: string): HTMLSpanElement {
  const layer = document.createElement('span');
  layer.className = 'title-layer';
  const words = text.toUpperCase().split(' ');
  for (const word of words) {
    const wordEl = document.createElement('span');
    wordEl.className = 'title-word';
    for (const ch of word) {
      const wrap = document.createElement('span');
      wrap.className = 'title-char-wrap';
      const charEl = document.createElement('span');
      charEl.className = 'title-char';
      charEl.textContent = ch;
      wrap.appendChild(charEl);
      wordEl.appendChild(wrap);
    }
    layer.appendChild(wordEl);
  }
  return layer;
}

export function setHeroTitleText(
  titleEl: HTMLElement,
  nextName: string,
  animate: boolean,
  direction: 1 | -1,
  reducedMotion: boolean,
): void {
  const nextLayer = buildTitleLayer(nextName);

  if (!animate || reducedMotion) {
    titleEl.replaceChildren(nextLayer);
    return;
  }

  const prevLayers = Array.from(titleEl.querySelectorAll<HTMLElement>('.title-layer'));
  const exitY = direction > 0 ? '-110%' : '110%';
  const enterY = direction > 0 ? '110%' : '-110%';

  for (const prev of prevLayers) {
    const chars = Array.from(prev.querySelectorAll<HTMLElement>('.title-char'));
    if (chars.length === 0) {
      prev.remove();
      continue;
    }
    let pending = chars.length;
    chars.forEach((ch, i) => {
      const anim = ch.animate(
        [
          { transform: 'translateY(0%)', opacity: 1 },
          { transform: `translateY(${exitY})`, opacity: 0 },
        ],
        {
          duration: 300,
          delay: i * 11,
          easing: 'cubic-bezier(0.45, 0, 0.75, 0.3)',
          fill: 'forwards',
        },
      );
      anim.onfinish = () => {
        pending -= 1;
        if (pending <= 0) prev.remove();
      };
    });
  }

  titleEl.appendChild(nextLayer);
  const nextChars = Array.from(nextLayer.querySelectorAll<HTMLElement>('.title-char'));
  nextChars.forEach((ch, i) => {
    ch.animate(
      [
        { transform: `translateY(${enterY})`, opacity: 0 },
        { transform: 'translateY(0%)', opacity: 1 },
      ],
      {
        duration: 620,
        delay: 120 + i * 22,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'both',
      },
    );
  });
}

export function softCrossfadeElement(
  el: HTMLElement | null,
  nextText: string,
  reducedMotion: boolean,
  outMs: number,
  swapDelayMs: number,
  inMs: number,
  onSwap?: () => void,
): number | null {
  if (!el) return null;
  if (reducedMotion || typeof el.animate !== 'function') {
    el.textContent = nextText;
    onSwap?.();
    return null;
  }

  for (const a of el.getAnimations()) {
    a.cancel();
  }

  el.animate(
    [
      { translate: '0 0', opacity: 1 },
      { translate: '0 -10px', opacity: 0 },
    ],
    {
      duration: outMs,
      easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
      fill: 'forwards',
    },
  );

  return window.setTimeout(() => {
    el.textContent = nextText;
    onSwap?.();
    el.animate(
      [
        { translate: '0 14px', opacity: 0 },
        { translate: '0 0', opacity: 1 },
      ],
      {
        duration: inMs,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards',
      },
    );
  }, swapDelayMs);
}

export function startHeroBitsDrift(bitEls: (HTMLElement | null)[], reducedMotion: boolean): () => void {
  const anims: Animation[] = [];
  if (reducedMotion) {
    bitEls.forEach((el) => {
      if (el) el.style.opacity = '0.55';
    });
    return () => {};
  }

  bitEls.forEach((el, i) => {
    if (!el || !HERO_BITS[i]) return;
    const fade = el.animate([{ opacity: 0 }, { opacity: 0.6 }], {
      duration: 900,
      delay: 300 + 90 * i,
      easing: 'ease-out',
      fill: 'forwards',
    });
    anims.push(fade);

    const sign = i % 2 === 0 ? 1 : -1;
    const dx = sign * (12 + (i % 3));
    const dy = -(22 + 3 * i);
    const drot = sign * (10 + (i % 3));

    const drift = el.animate(
      [
        { transform: 'translate(0px, 0px) rotate(0deg)' },
        { transform: `translate(${dx}px, ${dy}px) rotate(${drot}deg)` },
        { transform: 'translate(0px, 0px) rotate(0deg)' },
      ],
      {
        duration: 7000 + 900 * i,
        easing: 'ease-in-out',
        iterations: Infinity,
        composite: 'add',
      },
    );
    anims.push(drift);
  });

  return () => {
    for (const a of anims) a.cancel();
  };
}

export function flyPacksToCart(
  sourceEls: (HTMLElement | null)[],
  basketEl: HTMLElement | null,
  reducedMotion: boolean,
  onEachLand: () => void,
  onAllDone: () => void,
): void {
  const validEls = sourceEls.filter((el): el is HTMLElement => Boolean(el));
  if (reducedMotion || !basketEl || validEls.length === 0) {
    onAllDone();
    return;
  }

  const bRect = basketEl.getBoundingClientRect();
  const bx = bRect.left + bRect.width / 2;
  const by = bRect.top + bRect.height / 2;
  let remaining = validEls.length;

  validEls.forEach((src, idx) => {
    const rect = src.getBoundingClientRect();
    const cs = window.getComputedStyle(src);
    const clone = document.createElement('div');
    clone.className = 'fly-clone';
    clone.style.left = `${rect.left}px`;
    clone.style.top = `${rect.top}px`;
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    clone.style.backgroundSize = cs.backgroundSize;
    clone.style.backgroundPosition = cs.backgroundPosition;
    document.body.appendChild(clone);

    const sx = rect.left + rect.width / 2;
    const sy = rect.top + rect.height / 2;
    const dx = bx - sx;
    const dy = by - sy;
    const lift = Math.min(160, 0.35 * Math.abs(dy) + 60);
    const k = Math.min(0.2, 30 / Math.max(rect.height, 1));

    const anim = clone.animate(
      [
        {
          transform: 'translate(0px, 0px) scale(1) rotate(0deg)',
          opacity: 1,
          offset: 0,
        },
        {
          transform: `translate(${(0.4 * dx).toFixed(1)}px, ${(0.4 * dy - lift).toFixed(1)}px) scale(${(0.45 + k).toFixed(3)}) rotate(-10deg)`,
          opacity: 1,
          offset: 0.45,
        },
        {
          transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${k.toFixed(3)}) rotate(-18deg)`,
          opacity: 0.15,
          offset: 1,
        },
      ],
      {
        duration: 900,
        delay: idx * 120,
        easing: 'cubic-bezier(0.5, 0, 0.2, 1)',
        fill: 'forwards',
      },
    );

    anim.onfinish = () => {
      clone.remove();
      onEachLand();
      remaining -= 1;
      if (remaining <= 0) {
        onAllDone();
      }
    };
  });
}
