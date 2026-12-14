import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BIT_BOXES,
  BIT_PAD,
  FREE_SHIPPING_THRESHOLD,
  HERO_BITS,
  INITIAL_RECIPE_INDEX,
  INSIDE_STEPS,
  INTRO_VIDEO_URL,
  NAV_ITEMS,
  PACK_PAD,
  PAW_SVG_PATH,
  RECIPES,
  SINGLE_POUCH_PRICE,
  THREE_PACK_PRICE,
  THREE_PACK_SAVINGS,
} from './woofle/data';
import {
  clamp,
  computeSection2Scroll,
  computeSnapDuration,
  computeSnapTarget,
  computeStormPieceFrame,
  computeTravellerState,
  createStormPieces,
  entranceEase,
  evalArcSlot,
  glideEase,
  lerp,
  mod,
  sineEaseInOut,
  splitCardName,
  spriteBgStyle,
  type PackScreenState,
} from './woofle/math';
import {
  computeHeroTitleFontSize,
  flyPacksToCart,
  setHeroTitleText,
  softCrossfadeElement,
  startHeroBitsDrift,
} from './woofle/animations';
import { createThreeStage, type ThreeStageHandle } from './woofle/threeStage';

const STORM_SPECS = createStormPieces(20);
const CART_STORAGE_KEY = 'woofle_cart_v1';
const INTRO_SEEN_KEY = 'woofle_intro_seen_v1';

function hasSeenIntro(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return (
      window.localStorage.getItem(INTRO_SEEN_KEY) === '1' ||
      window.sessionStorage.getItem(INTRO_SEEN_KEY) === '1'
    );
  } catch {
    return false;
  }
}

function markIntroSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing
  }
  try {
    window.sessionStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // Ignore storage errors in private browsing
  }
}

type CartItem =
  | {
      key: string;
      kind: 'single';
      recipeId: number;
      qty: number;
    }
  | {
      key: string;
      kind: 'bundle';
      recipeIds: [number, number, number];
      qty: number;
    };

function loadSavedCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: CartItem[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const qty = Number(item.qty);
      if (!Number.isInteger(qty) || qty < 1) continue;
      if (item.kind === 'single') {
        const rid = Number(item.recipeId);
        if (Number.isInteger(rid) && rid >= 0 && rid < RECIPES.length) {
          valid.push({ key: `single-${rid}`, kind: 'single', recipeId: rid, qty });
        }
      } else if (item.kind === 'bundle' && Array.isArray(item.recipeIds) && item.recipeIds.length === 3) {
        const ids: number[] = item.recipeIds.map(Number);
        if (ids.every((rid: number) => Number.isInteger(rid) && rid >= 0 && rid < RECIPES.length)) {
          const tuple = [ids[0], ids[1], ids[2]] as [number, number, number];
          const sortedKey = [...tuple].sort((a, b) => a - b).join('-');
          valid.push({ key: `bundle-${sortedKey}`, kind: 'bundle', recipeIds: tuple, qty });
        }
      }
    }
    return valid;
  } catch {
    return [];
  }
}

function formatMoney(amount: number): string {
  const isWhole = Math.abs(amount - Math.round(amount)) < 0.001;
  const formatted = isWhole
    ? Math.round(amount).toLocaleString('en-IN')
    : amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `₹${formatted}`;
}

function getStep4Headline(recipeName: string): { text: string; compact: boolean } {
  const rawWords = recipeName.toUpperCase().split(/\s+/);
  const words: string[] = [];
  for (const w of rawWords) {
    if (w === '&' && words.length > 0) {
      words[words.length - 1] = `${words[words.length - 1]} &`;
    } else {
      words.push(w);
    }
  }
  const compact = words.some((w) => w.replace(/\s*&$/, '').length > 9);
  return { text: words.join('\n'), compact };
}

function StepIconSvg({ index }: { index: number }) {
  switch (index) {
    case 0:
      // Leaf
      return (
        <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 5C13 5 6.5 9.5 5 21c11.5-1.5 16-8 16-16Z" />
          <path d="M5 21c3.5-3.5 7-7 11-10" />
        </svg>
      );
    case 1:
      // Four grains
      return (
        <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 4v18" />
          <path d="M13 9c-3-1-5-3-5-5 3 0 5 2 5 5Z" />
          <path d="M13 9c3-1 5-3 5-5-3 0-5 2-5 5Z" />
          <path d="M13 15c-3-1-5-3-5-5 3 0 5 2 5 5Z" />
          <path d="M13 15c3-1 5-3 5-5-3 0-5 2-5 5Z" />
        </svg>
      );
    case 2:
      // Heart
      return (
        <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 21.5s-7.5-4.7-9.2-9.2C2.4 8.6 5.2 5 8.8 5c2 0 3.4 1.1 4.2 2.4C13.8 6.1 15.2 5 17.2 5c3.6 0 6.4 3.6 5 7.3-1.7 4.5-9.2 9.2-9.2 9.2Z" />
        </svg>
      );
    default:
      // Bolt
      return (
        <svg viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14.5 3 6.5 14.5h6l-1 8.5 8-11.5h-6l1-8.5Z" />
        </svg>
      );
  }
}

function PawMarkSvg() {
  return (
    <svg viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
      <path d={PAW_SVG_PATH} />
    </svg>
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export default function App() {
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const autostart = useMemo(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1',
    [],
  );
  const skipIntroOnMount = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const forceIntro = new URLSearchParams(window.location.search).get('intro') === '1';
    if (forceIntro) return false;
    return reducedMotion || autostart || hasSeenIntro();
  }, [autostart, reducedMotion]);

  // React UI states
  const [introPhase, setIntroPhase] = useState<'video' | 'logo' | 'done'>(
    skipIntroOnMount ? 'done' : 'video',
  );
  const [activeRecipe, setActiveRecipe] = useState<number>(INITIAL_RECIPE_INDEX);
  const [autoplay, setAutoplay] = useState<boolean>(!reducedMotion);
  const [activeStep, setActiveStep] = useState<number>(0);
  const [activeNav, setActiveNav] = useState<string>('flavors');
  const [navMode, setNavMode] = useState<'default' | 'light' | 'dark'>('default');
  const [navScrolled, setNavScrolled] = useState<boolean>(false);
  const [activeCardDot, setActiveCardDot] = useState<number>(INITIAL_RECIPE_INDEX);
  const [cartItems, setCartItems] = useState<CartItem[]>(loadSavedCart);
  const [cartOpen, setCartOpen] = useState<boolean>(false);
  const [checkoutOrder, setCheckoutOrder] = useState<string | null>(null);
  const [badgeAnim, setBadgeAnim] = useState<'none' | 'pop' | 'bounce'>('none');
  const [basketBump, setBasketBump] = useState<boolean>(false);
  const [shopInView, setShopInView] = useState<boolean>(false);
  const [rangeInView, setRangeInView] = useState<boolean>(false);

  // 3-pack builder state
  const [slots, setSlots] = useState<(number | null)[]>([null, null, null]);
  const [glowColor, setGlowColor] = useState<string>(hexToRgba('#ee9e5c', 0.72));
  const [glowPulseKey, setGlowPulseKey] = useState<number>(0);
  const [buyState, setBuyState] = useState<'idle' | 'added'>('idle');
  const [pokingCard, setPokingCard] = useState<number | null>(null);

  // DOM refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cleanupIntroRef = useRef<(() => void) | null>(null);
  const navPillRef = useRef<HTMLDivElement | null>(null);
  const navHiRef = useRef<HTMLDivElement | null>(null);
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const basketRef = useRef<HTMLButtonElement | null>(null);
  const cartCloseRef = useRef<HTMLButtonElement | null>(null);

  const heroRef = useRef<HTMLElement | null>(null);
  const revealRef = useRef<HTMLDivElement | null>(null);
  const arcRef = useRef<HTMLDivElement | null>(null);
  const heroLowerRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const countInnerRef = useRef<HTMLSpanElement | null>(null);
  const heroBitRefs = useRef<(HTMLDivElement | null)[]>([]);

  const insideRef = useRef<HTMLElement | null>(null);
  const inDarkRef = useRef<HTMLDivElement | null>(null);
  const inBackFrameRef = useRef<HTMLDivElement | null>(null);
  const inNumRef = useRef<HTMLDivElement | null>(null);
  const inBarRef = useRef<HTMLDivElement | null>(null);
  const inFrontRef = useRef<HTMLDivElement | null>(null);
  const inFrontFrameRef = useRef<HTMLDivElement | null>(null);
  const inHeadRef = useRef<HTMLHeadingElement | null>(null);
  const inCapRef = useRef<HTMLParagraphElement | null>(null);
  const stormPieceRefs = useRef<(HTMLDivElement | null)[]>([]);

  const shopRef = useRef<HTMLElement | null>(null);
  const cardsRef = useRef<HTMLDivElement | null>(null);
  const cardElRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardPkRefs = useRef<(HTMLDivElement | null)[]>([]);

  const rangeRef = useRef<HTMLElement | null>(null);
  const slotPkRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Mutable animation engine state (zero 60Hz React setState)
  const engineRef = useRef({
    stage: null as ThreeStageHandle | null,
    entered: skipIntroOnMount,
    pos: skipIntroOnMount ? INITIAL_RECIPE_INDEX : -2.6,
    target: INITIAL_RECIPE_INDEX,
    activeRecipeId: INITIAL_RECIPE_INDEX,
    autoplay: !reducedMotion,
    lastInteraction: performance.now(),

    // Slide tween
    slideActive: false,
    slideFrom: INITIAL_RECIPE_INDEX,
    slideTo: INITIAL_RECIPE_INDEX,
    slideStart: 0,
    slideDur: 650,
    slideIsEntrance: false,
    swapFired: true,
    pendingRecipeId: INITIAL_RECIPE_INDEX,
    pendingDir: 1 as 1 | -1,

    // Colour circle reveal
    revealActive: false,
    revealStart: 0,
    revealDur: 420,
    revealColor: RECIPES[INITIAL_RECIPE_INDEX].color,

    // Drag state
    pointerDown: false,
    pointerId: -1,
    dragging: false,
    dragAxisLocked: null as 'x' | 'y' | null,
    dragStartX: 0,
    dragStartY: 0,
    dragStartPos: INITIAL_RECIPE_INDEX,
    dragLastX: 0,
    dragLastTime: 0,
    dragVel: 0,

    // Section 2 flip state
    step: 0,
    flipAngle: 0,
    flipFrom: 0,
    flipTo: 0,
    flipStart: 0,
    flipDur: 0,
    flipActive: false,
    stepSwapTimer: null as number | null,
    countTimer: null as number | null,

    // Smooth scroll state
    smoothActive: false,
    smoothTarget: 0,
    smoothCurrent: 0,
    lastFrameTime: performance.now(),

    // Shop card tilt & poke for 3D traveller
    liveTiltX: 0,
    liveTiltY: 0,
    livePokeStart: -1,
    phoneCardCentered: false,

    // Builder touch tracking
    builderTouched: false,
    builderAutoFilled: false,
    builderTimers: [] as number[],

    // Cached nav state to avoid redundant setState
    lastNav: 'flavors',
    lastNavMode: 'default' as 'default' | 'light' | 'dark',
    lastScrolled: false,
    lastSlotPx: 245,
    bitsCleanup: null as (() => void) | null,
  });

  // Sync autoplay ref with state
  useEffect(() => {
    engineRef.current.autoplay = autoplay;
    engineRef.current.lastInteraction = performance.now();
  }, [autoplay]);

  const updateTitleSize = useCallback((recipeId: number) => {
    const el = titleRef.current;
    if (!el) return;
    const size = computeHeroTitleFontSize(RECIPES[recipeId].name, window.innerWidth, window.innerHeight);
    el.style.fontSize = `${size.toFixed(2)}px`;
  }, []);

  const finishRevealNow = useCallback(() => {
    const eng = engineRef.current;
    if (!eng.revealActive) return;
    eng.revealActive = false;
    document.documentElement.style.setProperty('--flav', eng.revealColor);
    const rv = revealRef.current;
    if (rv) {
      rv.style.setProperty('--rv', 'transparent');
      rv.style.maskImage = '';
      rv.style.webkitMaskImage = '';
    }
  }, []);

  const triggerRecipeSwap = useCallback(
    (nextRecipeId: number, dir: 1 | -1) => {
      const eng = engineRef.current;
      finishRevealNow();

      eng.activeRecipeId = nextRecipeId;
      const rec = RECIPES[nextRecipeId];
      setActiveRecipe(nextRecipeId);

      // Update title size & letter-rise animation
      updateTitleSize(nextRecipeId);
      if (titleRef.current) {
        setHeroTitleText(titleRef.current, rec.name, true, dir, reducedMotion);
      }

      // Counter soft crossfade
      if (eng.countTimer) window.clearTimeout(eng.countTimer);
      const nextNum = String(nextRecipeId + 1).padStart(2, '0');
      eng.countTimer = softCrossfadeElement(
        countInnerRef.current,
        nextNum,
        reducedMotion,
        220,
        60,
        380,
      );

      // Colour reveal
      if (reducedMotion) {
        document.documentElement.style.setProperty('--flav', rec.color);
      } else {
        eng.revealActive = true;
        eng.revealStart = performance.now();
        eng.revealDur = 420;
        eng.revealColor = rec.color;
        if (revealRef.current) {
          revealRef.current.style.setProperty('--rv', rec.color);
        }
      }

      // If Section 2 is currently on step 04, fade headline to the new recipe name
      if (eng.step === 3 && inHeadRef.current) {
        const { text, compact } = getStep4Headline(rec.name);
        softCrossfadeElement(inHeadRef.current, text, reducedMotion, 240, 40, 460, () => {
          inHeadRef.current?.classList.toggle('compact', compact);
        });
      }
    },
    [finishRevealNow, reducedMotion, updateTitleSize],
  );

  const goTo = useCallback(
    (nextTarget: number, customDuration?: number) => {
      const eng = engineRef.current;
      const now = performance.now();
      eng.lastInteraction = now;

      const prevTarget = eng.target;
      const prevRecipe = mod(prevTarget, RECIPES.length);
      const nextRecipe = mod(nextTarget, RECIPES.length);
      const dir: 1 | -1 = nextTarget >= prevTarget ? 1 : -1;

      eng.target = nextTarget;

      if (reducedMotion) {
        eng.slideActive = false;
        eng.pos = nextTarget;
        eng.swapFired = true;
        if (nextRecipe !== prevRecipe) {
          triggerRecipeSwap(nextRecipe, dir);
        }
        return;
      }

      const extraSlots = Math.max(0, Math.round(Math.abs(nextTarget - prevTarget)) - 1);
      const dur = customDuration ?? 650 + extraSlots * 160;

      eng.slideActive = true;
      eng.slideIsEntrance = false;
      eng.slideFrom = eng.pos;
      eng.slideTo = nextTarget;
      eng.slideStart = now;
      eng.slideDur = dur;

      if (nextRecipe !== prevRecipe) {
        eng.swapFired = false;
        eng.pendingRecipeId = nextRecipe;
        eng.pendingDir = dir;
      } else {
        eng.swapFired = true;
      }
    },
    [reducedMotion, triggerRecipeSwap],
  );

  const enterHero = useCallback(() => {
    cleanupIntroRef.current?.();
    cleanupIntroRef.current = null;
    setIntroPhase('done');
    document.body.classList.remove('locked');
    document.documentElement.classList.add('entered');
    markIntroSeen();

    const eng = engineRef.current;
    if (eng.entered) return;
    eng.entered = true;

    const now = performance.now();
    eng.lastInteraction = now;

    if (skipIntroOnMount) {
      eng.pos = INITIAL_RECIPE_INDEX;
      eng.target = INITIAL_RECIPE_INDEX;
      eng.slideActive = false;
    } else {
      eng.slideActive = true;
      eng.slideIsEntrance = true;
      eng.slideFrom = -2.6;
      eng.slideTo = INITIAL_RECIPE_INDEX;
      eng.slideStart = now;
      eng.slideDur = 1700;
      eng.swapFired = true;
    }

    if (eng.bitsCleanup) eng.bitsCleanup();
    eng.bitsCleanup = startHeroBitsDrift(heroBitRefs.current, reducedMotion);
  }, [reducedMotion, skipIntroOnMount]);

  // Intro playback choreography (runs once on mount)
  useEffect(() => {
    if (skipIntroOnMount || engineRef.current.entered) {
      document.documentElement.classList.add('entered');
      document.body.classList.remove('locked');
      if (!engineRef.current.bitsCleanup) {
        engineRef.current.bitsCleanup = startHeroBitsDrift(heroBitRefs.current, reducedMotion);
      }
      return;
    }

    document.body.classList.add('locked');
    const vid = videoRef.current;
    let logoShown = false;
    let entered = false;
    let playbackStarted = false;
    let logoTimer = 0;

    const cleanup = () => {
      entered = true;
      window.clearTimeout(startGuard);
      window.clearTimeout(failsafe);
      if (logoTimer) {
        window.clearTimeout(logoTimer);
        logoTimer = 0;
      }
      if (vid) {
        vid.removeEventListener('canplay', onCanPlay);
        vid.removeEventListener('timeupdate', onTimeUpdate);
        vid.removeEventListener('ended', onEnded);
        vid.removeEventListener('error', onError);
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      }
      document.body.classList.remove('locked');
    };

    const doEnter = () => {
      if (entered || engineRef.current.entered) return;
      entered = true;
      enterHero();
    };

    const showLogoStamp = () => {
      if (logoShown || entered || engineRef.current.entered) return;
      logoShown = true;
      if (vid) vid.pause();
      setIntroPhase('logo');
      logoTimer = window.setTimeout(() => {
        doEnter();
      }, 380 + 650);
    };

    const startVideo = () => {
      if (!vid || logoShown || entered || engineRef.current.entered) return;
      try {
        vid.currentTime = 0.55;
      } catch {
        // Ignore seek error before metadata
      }
      const p = vid.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          playbackStarted = true;
        }).catch(() => {
          showLogoStamp();
        });
      } else {
        playbackStarted = true;
      }
    };

    const onCanPlay = () => startVideo();
    const onTimeUpdate = () => {
      if (vid && vid.currentTime >= 4.6) {
        showLogoStamp();
      }
    };
    const onEnded = () => showLogoStamp();
    const onError = () => showLogoStamp();

    if (vid) {
      vid.addEventListener('timeupdate', onTimeUpdate);
      vid.addEventListener('ended', onEnded);
      vid.addEventListener('error', onError);
      if (vid.readyState >= 3) {
        startVideo();
      } else {
        vid.addEventListener('canplay', onCanPlay, { once: true });
      }
    }

    const startGuard = window.setTimeout(() => {
      if (!playbackStarted) showLogoStamp();
    }, 3500);

    const failsafe = window.setTimeout(() => {
      doEnter();
    }, 9000);

    cleanupIntroRef.current = cleanup;
    return () => {
      cleanup();
      if (cleanupIntroRef.current === cleanup) {
        cleanupIntroRef.current = null;
      }
    };
  }, [enterHero, reducedMotion, skipIntroOnMount]);

  // Initial hero title markup & dynamic font sizing on mount + font load + resize
  useEffect(() => {
    if (titleRef.current) {
      setHeroTitleText(titleRef.current, RECIPES[INITIAL_RECIPE_INDEX].name, false, 1, true);
    }
    updateTitleSize(INITIAL_RECIPE_INDEX);

    let active = true;
    if ('fonts' in document) {
      document.fonts.ready.then(() => {
        if (active) updateTitleSize(engineRef.current.activeRecipeId);
      });
    }

    const syncHi = () => {
      const linkEl = navLinkRefs.current[engineRef.current.lastNav];
      const hiEl = navHiRef.current;
      if (linkEl && hiEl) {
        hiEl.style.left = `${linkEl.offsetLeft}px`;
        hiEl.style.width = `${linkEl.offsetWidth}px`;
      }
    };

    const onResize = () => {
      updateTitleSize(engineRef.current.activeRecipeId);
      syncHi();
    };

    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    const pillObs =
      typeof ResizeObserver !== 'undefined' && navPillRef.current
        ? new ResizeObserver(() => syncHi())
        : null;
    if (pillObs && navPillRef.current) {
      pillObs.observe(navPillRef.current);
    }
    return () => {
      active = false;
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      pillObs?.disconnect();
    };
  }, [updateTitleSize]);

  // Keep nav highlight pill aligned with activeNav
  useEffect(() => {
    const syncHi = () => {
      const linkEl = navLinkRefs.current[activeNav];
      const hiEl = navHiRef.current;
      if (linkEl && hiEl) {
        hiEl.style.left = `${linkEl.offsetLeft}px`;
        hiEl.style.width = `${linkEl.offsetWidth}px`;
      }
    };
    syncHi();
    const raf = requestAnimationFrame(syncHi);
    return () => cancelAnimationFrame(raf);
  }, [activeNav, introPhase]);

  // IntersectionObservers for Shop reveal (18%) and Builder reveal + auto-fill (30%)
  useEffect(() => {
    const shopEl = shopRef.current;
    const rangeEl = rangeRef.current;

    const shopObs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShopInView(true);
          shopObs.disconnect();
        }
      },
      { threshold: 0.18 },
    );
    if (shopEl) shopObs.observe(shopEl);

    const rangeObs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setRangeInView(true);
          const eng = engineRef.current;
          if (!eng.builderAutoFilled && !eng.builderTouched) {
            eng.builderAutoFilled = true;
            const r = eng.activeRecipeId;
            const picks = [r, (r + 1) % RECIPES.length, (r + 2) % RECIPES.length];
            const delays = reducedMotion ? [0, 0, 0] : [250, 410, 570];
            picks.forEach((recId, slotIdx) => {
              const tid = window.setTimeout(() => {
                if (eng.builderTouched) return;
                setSlots((prev) => {
                  const next = [...prev];
                  next[slotIdx] = recId;
                  return next;
                });
                setGlowColor(hexToRgba(RECIPES[recId].color, 0.72));
                setGlowPulseKey((k) => k + 1);
              }, delays[slotIdx]);
              eng.builderTimers.push(tid);
            });
          }
          rangeObs.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    if (rangeEl) rangeObs.observe(rangeEl);

    return () => {
      shopObs.disconnect();
      rangeObs.disconnect();
    };
  }, [reducedMotion]);

  // Keyboard navigation (ArrowLeft / ArrowRight when hero >= 50% visible) + desktop smooth scroll
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      engineRef.current.smoothActive = false;
      if (e.key === 'Escape' && document.body.classList.contains('cart-open')) {
        setCartOpen(false);
        return;
      }
      if (!engineRef.current.entered || document.body.classList.contains('cart-open')) return;
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const hEl = heroRef.current;
      if (!hEl) return;
      const r = hEl.getBoundingClientRect();
      const vh = window.innerHeight;
      const visible = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
      if (visible < r.height * 0.5) return;
      e.preventDefault();
      goTo(engineRef.current.target + (e.key === 'ArrowRight' ? 1 : -1));
    };

    const onPointerDownGlobal = () => {
      engineRef.current.smoothActive = false;
    };

    const isCoarse = () => window.matchMedia('(pointer: coarse)').matches;

    const onWheel = (e: WheelEvent) => {
      if (
        reducedMotion ||
        e.ctrlKey ||
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ||
        isCoarse() ||
        document.body.classList.contains('locked') ||
        document.body.classList.contains('cart-open')
      ) {
        return;
      }
      e.preventDefault();
      const eng = engineRef.current;
      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 32;
      else if (e.deltaMode === 2) dy *= window.innerHeight;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (!eng.smoothActive) {
        eng.smoothCurrent = window.scrollY;
        eng.smoothTarget = window.scrollY;
      }
      eng.smoothTarget = clamp(eng.smoothTarget + dy, 0, maxScroll);
      eng.smoothActive = true;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDownGlobal, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDownGlobal);
      window.removeEventListener('wheel', onWheel);
    };
  }, [goTo, reducedMotion]);

  // Main Three.js + Animation Loop (mounts WebGL once, never tears down on React state)
  useEffect(() => {
    const canvas = document.getElementById('gl') as HTMLCanvasElement | null;
    let alive = true;
    let frameTimerId = 0;

    if (canvas) {
      createThreeStage(canvas)
        .then((stage) => {
          if (!alive) {
            stage?.dispose();
            return;
          }
          if (stage) {
            engineRef.current.stage = stage;
            document.documentElement.classList.add('gl');
          }
        })
        .catch(() => {
          // Graceful 2D sprite fallback remains visible when .gl is not added
        });
    }

    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.visualViewport?.height ? Math.round(window.visualViewport.height) : window.innerHeight;
      engineRef.current.stage?.resize(vw, vh);
      if (canvas) canvas.style.height = `${vh}px`;
    };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);

    const tick = () => {
      if (!alive) return;
      const eng = engineRef.current;
      const now = performance.now();
      const dt = Math.min(now - eng.lastFrameTime, 80);
      eng.lastFrameTime = now;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isPhone = vw < 820;
      const isPhoneLandscape = isPhone && vh <= 480 && vw > vh;

      // 1. Desktop smooth scroll glide
      if (eng.smoothActive) {
        const alpha = 1 - Math.exp(-dt / 120);
        eng.smoothCurrent += (eng.smoothTarget - eng.smoothCurrent) * alpha;
        if (Math.abs(eng.smoothTarget - eng.smoothCurrent) <= 0.5) {
          eng.smoothCurrent = eng.smoothTarget;
          eng.smoothActive = false;
        }
        window.scrollTo(0, eng.smoothCurrent);
      }

      // 2. Hero slide / entrance tween
      if (eng.slideActive) {
        const rawT = clamp((now - eng.slideStart) / Math.max(eng.slideDur, 1), 0, 1);
        const eased = eng.slideIsEntrance ? entranceEase(rawT) : glideEase(rawT);
        eng.pos = lerp(eng.slideFrom, eng.slideTo, eased);

        if (!eng.swapFired && rawT >= 0.12) {
          eng.swapFired = true;
          triggerRecipeSwap(eng.pendingRecipeId, eng.pendingDir);
        }

        if (rawT >= 1) {
          eng.pos = eng.slideTo;
          eng.slideActive = false;
          if (!eng.swapFired) {
            eng.swapFired = true;
            triggerRecipeSwap(eng.pendingRecipeId, eng.pendingDir);
          }
        }
      }

      // Hero geometry metrics
      const heroEl = heroRef.current;
      const heroRect = heroEl ? heroEl.getBoundingClientRect() : new DOMRect(0, 0, vw, vh);
      const heroH = heroRect.height || vh;
      const cx = vw / 2;
      let u: number;
      let xSpread: number;
      let localCy: number;

      if (isPhoneLandscape) {
        u = Math.min(vw / 960, heroH / 540);
        xSpread = 1.08;
        localCy = heroH * 0.42;
      } else if (isPhone) {
        const lowerRect = heroLowerRef.current?.getBoundingClientRect();
        const topClear = Math.max(88, heroH * 0.135);
        const bottomBound = lowerRect
          ? Math.max(topClear + 170, lowerRect.top - heroRect.top - 14)
          : heroH * 0.62;
        const stageH = Math.max(160, bottomBound - topClear);
        u = Math.min(vw / 510, heroH / 920, stageH / 415);
        xSpread = 1.02;
        localCy = topClear + stageH * 0.49;
      } else {
        u = Math.min(vw / 1440, heroH / 900);
        xSpread = 1;
        localCy = heroH / 2 - 78 * u;
      }
      eng.lastSlotPx = Math.max(1, 245 * u * xSpread);
      const cy = heroRect.top + localCy;

      // 3. Feathered colour circle reveal
      if (eng.revealActive && revealRef.current) {
        const t = clamp((now - eng.revealStart) / eng.revealDur, 0, 1);
        const e = glideEase(t);
        const maxDist = Math.max(
          Math.hypot(cx, localCy),
          Math.hypot(vw - cx, localCy),
          Math.hypot(cx, heroH - localCy),
          Math.hypot(vw - cx, heroH - localCy),
        );
        const R = 1.45 * maxDist;
        const r = R * e;
        const f = Math.max(60, 0.35 * r);
        const inner = Math.max(0, r - f);
        const mask = `radial-gradient(circle at ${cx.toFixed(1)}px ${localCy.toFixed(1)}px, #000 ${inner.toFixed(1)}px, transparent ${r.toFixed(1)}px)`;
        revealRef.current.style.maskImage = mask;
        revealRef.current.style.webkitMaskImage = mask;

        if (t >= 1) {
          finishRevealNow();
        }
      }

      // 4. Autoplay (every 3200 ms of no interaction while hero >= 60% in view)
      if (eng.entered && eng.autoplay && !eng.dragging && !document.hidden) {
        const visH = Math.max(0, Math.min(heroRect.bottom, vh) - Math.max(heroRect.top, 0));
        if (visH >= heroH * 0.6 && now - eng.lastInteraction >= 3200) {
          goTo(eng.target + 1);
        }
      }

      // 5. Section 2 ("Inside") scroll, flip, front sticky layer, and storm
      const insideEl = insideRef.current;
      const insideRect = insideEl ? insideEl.getBoundingClientRect() : new DOMRect(0, vh, vw, vh * 5);
      const s2 = computeSection2Scroll(insideRect.top, insideRect.height, vh);

      // Scale the 1440x900 (desktop), 780x390 (phone landscape), or 390x780 (phone portrait) Section 2 frames
      const frameK = isPhoneLandscape
        ? Math.min(vw / 780, vh / 390)
        : isPhone
          ? Math.min(vw / 390, vh / 780)
          : Math.min(vw / 1440, vh / 900);
      const frameTransform = `translate(-50%, -50%) scale(${frameK.toFixed(5)})`;
      if (inBackFrameRef.current) inBackFrameRef.current.style.transform = frameTransform;
      if (inFrontFrameRef.current) inFrontFrameRef.current.style.transform = frameTransform;

      if (inFrontRef.current) {
        inFrontRef.current.style.visibility = s2.visible ? 'visible' : 'hidden';
        inFrontRef.current.style.transform = `translateY(${s2.pinY.toFixed(1)}px)`;
      }

      // Step transition -> time-based 180deg flip + text crossfade
      if (s2.step !== eng.step) {
        eng.step = s2.step;
        setActiveStep(s2.step);
        const targetRy = INSIDE_STEPS[s2.step].ry;

        if (reducedMotion) {
          eng.flipActive = false;
          eng.flipAngle = targetRy;
        } else {
          const deltaDeg = Math.abs(targetRy - eng.flipAngle);
          const halfTurns = clamp(deltaDeg / 180, 0.4, 2);
          eng.flipFrom = eng.flipAngle;
          eng.flipTo = targetRy;
          eng.flipStart = now;
          eng.flipDur = halfTurns * 720;
          eng.flipActive = true;
        }

        if (eng.stepSwapTimer) window.clearTimeout(eng.stepSwapTimer);
        const swapDelay = reducedMotion ? 0 : 0.38 * Math.min(eng.flipDur || 720, 720);
        const stepIdx = s2.step;
        eng.stepSwapTimer = window.setTimeout(() => {
          const st = INSIDE_STEPS[stepIdx];
          let headText = st.lines.join('\n');
          let isCompact = false;
          if (stepIdx === 3) {
            const h4 = getStep4Headline(RECIPES[eng.activeRecipeId].name);
            headText = h4.text;
            isCompact = h4.compact;
          }
          softCrossfadeElement(inHeadRef.current, headText, reducedMotion, 240, 40, 460, () => {
            inHeadRef.current?.classList.toggle('compact', isCompact);
          });
          softCrossfadeElement(inNumRef.current, st.num, reducedMotion, 240, 40, 460);
          softCrossfadeElement(inCapRef.current, st.caption.join('\n'), reducedMotion, 240, 40, 460);
        }, swapDelay);
      }

      if (eng.flipActive) {
        const ft = clamp((now - eng.flipStart) / Math.max(eng.flipDur, 1), 0, 1);
        eng.flipAngle = lerp(eng.flipFrom, eng.flipTo, sineEaseInOut(ft));
        if (ft >= 1) {
          eng.flipAngle = eng.flipTo;
          eng.flipActive = false;
        }
      }

      // Storm fade & 20 flying ingredient pieces
      const stormFade = 1 - clamp(4 * s2.q, 0, 1);
      if (inFrontFrameRef.current) inFrontFrameRef.current.style.opacity = stormFade.toFixed(3);
      if (inNumRef.current) inNumRef.current.style.opacity = stormFade.toFixed(3);
      if (inDarkRef.current) {
        inDarkRef.current.style.opacity = (clamp(3.5 * s2.q, 0, 1) * 0.42).toFixed(3);
      }

      const activeBitIdx = RECIPES[eng.activeRecipeId].bit;
      for (let i = 0; i < STORM_SPECS.length; i++) {
        const el = stormPieceRefs.current[i];
        if (!el) continue;
        if (reducedMotion || s2.q <= 0 || s2.q >= 1 || !s2.visible) {
          el.style.visibility = 'hidden';
          continue;
        }
        const spec = STORM_SPECS[i];
        const frame = computeStormPieceFrame(spec, s2.q, vw, vh);
        if (!frame.visible) {
          el.style.visibility = 'hidden';
          continue;
        }
        const bitId = spec.useActiveBit ? activeBitIdx : spec.fallbackBit;
        const bitBox = BIT_BOXES[bitId];
        const bg = spriteBgStyle(bitBox, BIT_PAD);
        const h = frame.size * (bitBox[3] / bitBox[2]);
        el.style.visibility = 'visible';
        el.style.width = `${frame.size.toFixed(1)}px`;
        el.style.height = `${h.toFixed(1)}px`;
        el.style.backgroundSize = bg.backgroundSize;
        el.style.backgroundPosition = bg.backgroundPosition;
        el.style.opacity = frame.opacity.toFixed(3);
        el.style.transform = `translate3d(${(frame.x - frame.size / 2).toFixed(1)}px, ${(frame.y - h / 2).toFixed(1)}px, 0) rotate(${frame.rot.toFixed(1)}deg)`;
      }

      // 6. Nav active section & theme detection
      const shopEl = shopRef.current;
      const rangeEl = rangeRef.current;
      const shopRect = shopEl ? shopEl.getBoundingClientRect() : new DOMRect(0, vh * 6, vw, vh);
      const rangeRect = rangeEl ? rangeEl.getBoundingClientRect() : new DOMRect(0, vh * 7, vw, vh);

      const threshold = vh * 0.35;
      let curNav = 'flavors';
      if (insideRect.top <= threshold) curNav = 'inside';
      if (shopRect.top <= threshold) curNav = 'shop';
      if (rangeRect.top <= threshold) curNav = 'range';

      if (curNav !== eng.lastNav) {
        eng.lastNav = curNav;
        setActiveNav(curNav);
      }

      const nextNavMode: 'default' | 'light' | 'dark' =
        curNav === 'range' ? 'dark' : curNav === 'shop' ? 'light' : 'default';
      if (nextNavMode !== eng.lastNavMode) {
        eng.lastNavMode = nextNavMode;
        setNavMode(nextNavMode);
      }

      const scrolled = window.scrollY > 24;
      if (scrolled !== eng.lastScrolled) {
        eng.lastScrolled = scrolled;
        setNavScrolled(scrolled);
      }

      // 7. Three.js 3D Packs (11-pack arc pool + 1 traveller pack)
      const stage = eng.stage;
      if (stage && stage.ready) {
        const p1 = clamp(1 - insideRect.top / Math.max(vh, 1), 0, 1);
        const p3 = clamp((vh - shopRect.top) / Math.max(0.7 * vh, 1), 0, 1);

        // On phones, first time p3 > 0 center the selected card in horizontal strip
        if (isPhone && p3 > 0 && !eng.phoneCardCentered) {
          eng.phoneCardCentered = true;
          const liveCard = cardElRefs.current[eng.activeRecipeId];
          if (liveCard && cardsRef.current) {
            liveCard.scrollIntoView({
              behavior: reducedMotion ? 'auto' : 'smooth',
              inline: 'center',
              block: 'nearest',
            });
          }
        }

        const otherHeroFade = 1 - clamp(1.6 * p1, 0, 1);
        const jT = Math.round(eng.target);
        const jStart = Math.floor(eng.pos) - 5;

        // Place pool packs (skipping jT which is the traveller)
        for (let slotIdx = 0; slotIdx < 11; slotIdx++) {
          const j = jStart + slotIdx;
          if (j === jT || otherHeroFade <= 0.01) {
            stage.hidePoolPack(slotIdx);
            continue;
          }
          const k = j - eng.pos;
          const st = evalArcSlot(k, cx, cy, u, xSpread);
          if (!reducedMotion) {
            const b = Math.sin((now / 4600) * Math.PI * 2 + 1.37 * j);
            st.y -= (0.5 * b + 0.5) * 9 * u;
            st.rz += 0.4 * b;
          }
          st.op *= otherHeroFade;
          stage.setPoolPack(slotIdx, mod(j, RECIPES.length), st, k);
        }

        // Anchor A (hero) for traveller jT
        const kT = jT - eng.pos;
        const stateA = evalArcSlot(kT, cx, cy, u, xSpread);
        if (!reducedMotion) {
          const b = Math.sin((now / 4600) * Math.PI * 2 + 1.37 * jT);
          stateA.y -= (0.5 * b + 0.5) * 9 * u;
          stateA.rz += 0.4 * b;
        }

        // Anchor B (section 2 #inBar)
        const inBarRect = inBarRef.current?.getBoundingClientRect();
        const stormSpin = reducedMotion ? 0 : 720 * s2.q;
        const bobY = reducedMotion ? 0 : Math.sin((now / 2600) * Math.PI * 2) * 6;
        const stateB: PackScreenState = inBarRect
          ? {
              x: inBarRect.left + inBarRect.width / 2,
              y: inBarRect.top + inBarRect.height / 2 + bobY,
              h: inBarRect.height,
              rz: 14,
              ry: eng.flipAngle + stormSpin,
              rx: 0,
              z: 0,
              op: 1,
              sx: 1,
              sy: 1,
              shadow: 1,
            }
          : { ...stateA, rz: 14, ry: eng.flipAngle + stormSpin };

        // Anchor C (live card .pk)
        const livePkEl = cardPkRefs.current[eng.activeRecipeId];
        const livePkRect = livePkEl?.getBoundingClientRect();
        let pokeSx = 1;
        let pokeSy = 1;
        if (eng.livePokeStart >= 0 && !reducedMotion) {
          const pt = (now - eng.livePokeStart) / 500;
          if (pt >= 1) {
            eng.livePokeStart = -1;
          } else if (pt < 0.3) {
            const k = pt / 0.3;
            pokeSx = lerp(1, 1.06, k);
            pokeSy = lerp(1, 0.93, k);
          } else if (pt < 0.6) {
            const k = (pt - 0.3) / 0.3;
            pokeSx = lerp(1.06, 0.97, k);
            pokeSy = lerp(0.93, 1.04, k);
          } else {
            const k = (pt - 0.6) / 0.4;
            pokeSx = lerp(0.97, 1, k);
            pokeSy = lerp(1.04, 1, k);
          }
        }

        const nearestTurn = Math.round(stateB.ry / 360) * 360;
        const stateC: PackScreenState = livePkRect
          ? {
              x: livePkRect.left + livePkRect.width / 2,
              y: livePkRect.top + livePkRect.height / 2,
              h: livePkRect.height,
              rz: 0,
              ry: nearestTurn + eng.liveTiltX * 14,
              rx: -eng.liveTiltY * 14,
              z: 30,
              op: livePkRect.bottom > -200 && livePkRect.top < vh + 200 ? 1 : 0,
              sx: pokeSx,
              sy: pokeSy,
              shadow: 0.7,
            }
          : { ...stateB, rz: 0, z: 30, shadow: 0.7 };

        const travellerState = computeTravellerState(stateA, stateB, stateC, p1, p3);
        stage.setTraveller(mod(jT, RECIPES.length), travellerState, kT, p1 < 0.5);
        stage.render();
      }

      // Schedule next frame: afterDraw on software WebGL, rAF on GPU
      if (eng.stage?.isSoftwareGl) {
        frameTimerId = eng.stage.afterDraw(tick);
      } else {
        frameTimerId = requestAnimationFrame(tick);
      }
    };

    frameTimerId = requestAnimationFrame(tick);

    return () => {
      alive = false;
      cancelAnimationFrame(frameTimerId);
      window.clearTimeout(frameTimerId);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      engineRef.current.bitsCleanup?.();
      if (engineRef.current.stepSwapTimer) window.clearTimeout(engineRef.current.stepSwapTimer);
      if (engineRef.current.countTimer) window.clearTimeout(engineRef.current.countTimer);
      for (const t of engineRef.current.builderTimers) window.clearTimeout(t);
      engineRef.current.stage?.dispose();
      engineRef.current.stage = null;
    };
  }, [finishRevealNow, goTo, reducedMotion, triggerRecipeSwap]);

  // Hero .arc drag & tap handlers
  const handleArcPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const eng = engineRef.current;
    eng.pointerDown = true;
    eng.pointerId = e.pointerId;
    eng.dragging = false;
    eng.dragAxisLocked = null;
    eng.dragStartX = e.clientX;
    eng.dragStartY = e.clientY;
    eng.dragStartPos = eng.pos;
    eng.dragLastX = e.clientX;
    eng.dragLastTime = performance.now();
    eng.dragVel = 0;
    eng.lastInteraction = performance.now();
  };

  const handleArcPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const eng = engineRef.current;
    const slotPx = eng.lastSlotPx;

    if (!eng.pointerDown || eng.dragAxisLocked === 'y') {
      if (!eng.pointerDown && e.pointerType === 'mouse' && eng.stage && arcRef.current) {
        const hit = eng.stage.raycastHero(e.clientX, e.clientY);
        arcRef.current.style.cursor = hit !== null ? 'pointer' : 'grab';
      }
      return;
    }

    const dx = e.clientX - eng.dragStartX;
    const dy = e.clientY - eng.dragStartY;
    if (!eng.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        eng.dragAxisLocked = 'y';
        eng.pointerDown = false;
        return;
      }
      if (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy)) {
        eng.dragAxisLocked = 'x';
        eng.dragging = true;
        eng.slideActive = false;
        eng.dragStartPos = eng.pos;
        eng.dragStartX = e.clientX;
        e.currentTarget.setPointerCapture(e.pointerId);
        document.body.classList.add('dragging');
      }
    }

    if (eng.dragging) {
      const now = performance.now();
      const totalDx = e.clientX - eng.dragStartX;
      const nextPos = eng.dragStartPos - totalDx / slotPx;
      const dt = Math.max(now - eng.dragLastTime, 1);
      const instVel = -(e.clientX - eng.dragLastX) / slotPx / dt;
      eng.dragVel = lerp(eng.dragVel, instVel, 0.4);
      eng.pos = nextPos;
      eng.dragLastX = e.clientX;
      eng.dragLastTime = now;
      eng.lastInteraction = now;
    }
  };

  const finishArcPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const eng = engineRef.current;
    if (!eng.pointerDown) return;
    const wasDragging = eng.dragging;
    eng.pointerDown = false;
    eng.dragging = false;
    eng.dragAxisLocked = null;
    document.body.classList.remove('dragging');

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (wasDragging) {
      if (cancelled && Math.abs(eng.pos - Math.round(eng.pos)) <= 0.02) {
        eng.pos = Math.round(eng.pos);
        return;
      }
      const snapTo = computeSnapTarget(eng.pos, eng.dragVel);
      const dur = computeSnapDuration(eng.pos, snapTo);
      goTo(snapTo, dur);
    } else if (!cancelled && eng.stage) {
      const hitK = eng.stage.raycastHero(e.clientX, e.clientY);
      if (hitK !== null && hitK !== 0) {
        goTo(eng.target + hitK);
      }
    }
  };

  const goToRecipe = useCallback(
    (recipeIdx: number) => {
      const eng = engineRef.current;
      const curIdx = mod(Math.round(eng.target), RECIPES.length);
      let delta = recipeIdx - curIdx;
      if (delta > RECIPES.length / 2) delta -= RECIPES.length;
      if (delta < -RECIPES.length / 2) delta += RECIPES.length;
      if (delta !== 0) {
        goTo(eng.target + delta);
      }
    },
    [goTo],
  );

  const handleCardsScroll = useCallback(() => {
    const container = cardsRef.current;
    if (!container || window.innerWidth >= 820) return;
    const cRect = container.getBoundingClientRect();
    const center = cRect.left + cRect.width / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < RECIPES.length; i++) {
      const el = cardElRefs.current[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const dist = Math.abs(r.left + r.width / 2 - center);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setActiveCardDot(bestIdx);
  }, []);

  const scrollToShopCard = useCallback(
    (recipeIdx: number) => {
      const el = cardElRefs.current[recipeIdx];
      if (!el) return;
      el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
      setActiveCardDot(recipeIdx);
    },
    [reducedMotion],
  );

  // Cart persistence + modal scroll lock
  const cartCount = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.qty, 0),
    [cartItems],
  );
  const cartSubtotal = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) => sum + item.qty * (item.kind === 'single' ? SINGLE_POUCH_PRICE : THREE_PACK_PRICE),
        0,
      ),
    [cartItems],
  );
  const cartSavings = useMemo(
    () =>
      cartItems.reduce(
        (sum, item) => sum + (item.kind === 'bundle' ? item.qty * THREE_PACK_SAVINGS : 0),
        0,
      ),
    [cartItems],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [cartItems]);

  useEffect(() => {
    document.body.classList.toggle('cart-open', cartOpen);
    if (cartOpen) {
      engineRef.current.smoothActive = false;
      const raf = requestAnimationFrame(() => cartCloseRef.current?.focus());
      return () => {
        cancelAnimationFrame(raf);
        document.body.classList.remove('cart-open');
      };
    }
    return () => {
      document.body.classList.remove('cart-open');
    };
  }, [cartOpen]);

  // Cart helpers
  const bumpBasket = useCallback(() => {
    setBasketBump(false);
    requestAnimationFrame(() => setBasketBump(true));
  }, []);

  const addSingleToCart = useCallback((recipeId: number) => {
    setCheckoutOrder(null);
    setCartItems((prev) => {
      const prevTotal = prev.reduce((sum, it) => sum + it.qty, 0);
      setBadgeAnim(prevTotal === 0 ? 'pop' : 'bounce');
      const key = `single-${recipeId}`;
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) => (it.key === key ? { ...it, qty: it.qty + 1 } : it));
      }
      return [...prev, { key, kind: 'single', recipeId, qty: 1 }];
    });
  }, []);

  const addBundleToCart = useCallback((recipeIds: [number, number, number]) => {
    setCheckoutOrder(null);
    const sortedKey = [...recipeIds].sort((a, b) => a - b).join('-');
    const key = `bundle-${sortedKey}`;
    setCartItems((prev) => {
      const prevTotal = prev.reduce((sum, it) => sum + it.qty, 0);
      setBadgeAnim(prevTotal === 0 ? 'pop' : 'bounce');
      const existing = prev.find((it) => it.key === key);
      if (existing) {
        return prev.map((it) => (it.key === key ? { ...it, qty: it.qty + 1 } : it));
      }
      return [...prev, { key, kind: 'bundle', recipeIds, qty: 1 }];
    });
  }, []);

  const updateCartItemQty = useCallback((key: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, qty: it.qty + delta } : it))
        .filter((it) => it.qty > 0),
    );
  }, []);

  const removeCartItem = useCallback((key: string) => {
    setCartItems((prev) => prev.filter((it) => it.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setCartItems([]);
  }, []);

  const closeCart = useCallback(() => {
    setCartOpen(false);
    requestAnimationFrame(() => basketRef.current?.focus());
  }, []);

  const handleCheckout = useCallback(() => {
    if (cartItems.length === 0) return;
    const code = `WF-${Math.floor(1000 + Math.random() * 9000)}`;
    setCheckoutOrder(code);
    setCartItems([]);
  }, [cartItems.length]);

  // Section 3 card tilt / press / poke / add
  const isFinePointer = () =>
    typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

  const handleCardPointerMove = (recipeId: number, e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFinePointer() || reducedMotion) return;
    const el = cardElRefs.current[recipeId];
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = clamp((e.clientX - r.left) / Math.max(r.width, 1) - 0.5, -0.5, 0.5);
    const y = clamp((e.clientY - r.top) / Math.max(r.height, 1) - 0.5, -0.5, 0.5);
    el.classList.add('tilting');
    const pressed = el.classList.contains('pressed') ? ' scale(0.97)' : '';
    el.style.transform = `translateY(-8px) rotateX(${(-y * 12).toFixed(2)}deg) rotateY(${(x * 12).toFixed(2)}deg)${pressed}`;
    if (recipeId === engineRef.current.activeRecipeId) {
      engineRef.current.liveTiltX = x;
      engineRef.current.liveTiltY = y;
    }
  };

  const handleCardPointerLeave = (recipeId: number) => {
    const el = cardElRefs.current[recipeId];
    if (el) {
      el.classList.remove('tilting', 'pressed');
      el.style.transform = '';
    }
    if (recipeId === engineRef.current.activeRecipeId) {
      engineRef.current.liveTiltX = 0;
      engineRef.current.liveTiltY = 0;
    }
  };

  const handleCardPointerDown = (recipeId: number) => {
    const el = cardElRefs.current[recipeId];
    if (!el || reducedMotion) return;
    el.classList.add('pressed');
    if (!el.classList.contains('tilting')) {
      el.style.transform = 'scale(0.97)';
    }
  };

  const handleCardPointerUp = (recipeId: number) => {
    const el = cardElRefs.current[recipeId];
    if (!el) return;
    el.classList.remove('pressed');
    if (!el.classList.contains('tilting')) {
      el.style.transform = '';
    }
  };

  const handleCardPoke = (recipeId: number, e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.card-add')) return;
    if (recipeId === engineRef.current.activeRecipeId) {
      engineRef.current.livePokeStart = performance.now();
    } else {
      setPokingCard(null);
      requestAnimationFrame(() => {
        setPokingCard(recipeId);
        window.setTimeout(() => {
          setPokingCard((cur) => (cur === recipeId ? null : cur));
        }, 520);
      });
    }
  };

  const handleCardAdd = (recipeId: number, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const pkEl = cardPkRefs.current[recipeId];
    flyPacksToCart([pkEl], basketRef.current, reducedMotion, bumpBasket, () =>
      addSingleToCart(recipeId),
    );
  };

  // Section 4 Builder handlers
  const handleThumbClick = (recipeId: number) => {
    if (buyState === 'added') return;
    engineRef.current.builderTouched = true;
    setSlots((prev) => {
      const emptyIdx = prev.indexOf(null);
      if (emptyIdx === -1) return prev;
      const next = [...prev];
      next[emptyIdx] = recipeId;
      return next;
    });
    setGlowColor(hexToRgba(RECIPES[recipeId].color, 0.72));
    setGlowPulseKey((k) => k + 1);
  };

  const handleRemoveSlot = (slotIdx: number) => {
    if (slots[slotIdx] === null) return;
    engineRef.current.builderTouched = true;
    setSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = null;
      return next;
    });
    setGlowPulseKey((k) => k + 1);
  };

  const handleBuy3Pack = () => {
    const picked = slots.filter((s): s is number => s !== null);
    if (picked.length < 3 || buyState === 'added') return;
    engineRef.current.builderTouched = true;
    const bundleTuple: [number, number, number] = [picked[0], picked[1], picked[2]];

    const sources = [slotPkRefs.current[0], slotPkRefs.current[1], slotPkRefs.current[2]];
    flyPacksToCart(sources, basketRef.current, reducedMotion, bumpBasket, () =>
      addBundleToCart(bundleTuple),
    );

    window.setTimeout(() => {
      setSlots([null, null, null]);
      setBuyState('added');
      setGlowPulseKey((k) => k + 1);
      window.setTimeout(() => {
        setBuyState('idle');
      }, 1600);
    }, 60);
  };

  // Smooth jump helper
  const scrollToSection = (id: string, e?: React.MouseEvent) => {
    e?.preventDefault();
    engineRef.current.smoothActive = false;
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  const scrollToStep = (stepIdx: number) => {
    engineRef.current.smoothActive = false;
    const el = insideRef.current;
    if (!el) return;
    const span = Math.max(el.offsetHeight - window.innerHeight, 1);
    const targetP = stepIdx * 0.19 + 0.095;
    const targetY = el.offsetTop + targetP * span;
    window.scrollTo({ top: targetY, behavior: reducedMotion ? 'auto' : 'smooth' });
  };

  // Builder derived values
  const filledCount = slots.filter((s) => s !== null).length;
  const remainingSlots = 3 - filledCount;
  const recipeCounts = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    for (const s of slots) {
      if (s !== null) counts[s] += 1;
    }
    return counts;
  }, [slots]);

  return (
    <>
      {/* INTRO OVERLAY (z: 100) */}
      {introPhase !== 'done' && (
        <div
          id="intro"
          className={introPhase === 'logo' ? 'logo-phase' : ''}
        >
          <video
            ref={videoRef}
            src={INTRO_VIDEO_URL}
            muted
            playsInline
            preload="auto"
          />
          <button
            type="button"
            className="skip-pill"
            onClick={enterHero}
          >
            Skip intro
          </button>
          <div className="intro-stamp" aria-hidden="true">
            <div className="intro-mark">
              <PawMarkSvg />
            </div>
            <span className="intro-wordmark">WOOFLE</span>
          </div>
        </div>
      )}

      {/* FIXED NAV (z: 50) */}
      <nav
        id="nav"
        className={`${navMode === 'dark' ? 'dark ' : ''}${navScrolled ? 'scrolled' : ''}`.trim()}
        aria-label="Primary"
      >
        <a
          href="#flavors"
          className="brand"
          onClick={(e) => scrollToSection('flavors', e)}
          aria-label="Woofle home"
        >
          <span className="brand-mark">
            <PawMarkSvg />
          </span>
          <span className="brand-name">WOOFLE</span>
        </a>

        <div
          ref={navPillRef}
          className={`nav-pill${navMode === 'light' ? ' light' : ''}`}
          role="menubar"
        >
          <div ref={navHiRef} className="nav-hi" aria-hidden="true" />
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              ref={(el) => {
                navLinkRefs.current[item.id] = el;
              }}
              href={`#${item.id}`}
              className={`nav-link${activeNav === item.id ? ' active' : ''}`}
              onClick={(e) => scrollToSection(item.id, e)}
            >
              {item.label}
            </a>
          ))}
        </div>

        <div className="nav-right">
          <button
            type="button"
            className="nav-chip off-chip"
            onClick={() => scrollToSection('range')}
          >
            % OFF
          </button>
          <button
            ref={basketRef}
            id="basket"
            type="button"
            className={`nav-chip basket-chip${basketBump ? ' bump' : ''}`}
            aria-label={`Open shopping cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}
            aria-expanded={cartOpen}
            aria-controls="cart-drawer"
            onClick={() => {
              setCheckoutOrder(null);
              setCartOpen(true);
            }}
            onAnimationEnd={() => setBasketBump(false)}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 8h12l-1.2 11.2a2 2 0 0 1-2 1.8H9.2a2 2 0 0 1-2-1.8L6 8Z" />
              <path d="M9 8V6a3 3 0 0 1 6 0v2" />
            </svg>
            <span
              id="badge"
              data-testid="cart-badge"
              className={`cart-badge${cartCount > 0 ? ' show' : ''}${badgeAnim === 'pop' ? ' pop' : badgeAnim === 'bounce' ? ' bounce' : ''}`}
              onAnimationEnd={() => setBadgeAnim('none')}
            >
              {cartCount}
            </span>
          </button>
          <button
            type="button"
            className="dibs-btn"
            onClick={() => scrollToSection('range')}
          >
            First dibs
          </button>
        </div>
      </nav>

      <main>
        {/* SECTION 1 — HERO CAROUSEL (#flavors) */}
        <section
          id="flavors"
          ref={heroRef}
          data-active-recipe={RECIPES[activeRecipe].name}
          aria-label="Woofle Recipes"
        >
          <div ref={revealRef} className="reveal" aria-hidden="true" />
          <div className="rings" aria-hidden="true" />

          <div className="bits" aria-hidden="true">
            {HERO_BITS.map((hb, idx) => {
              const box = BIT_BOXES[hb.bit];
              const bg = spriteBgStyle(box, BIT_PAD);
              const aspect = box[3] / box[2];
              return (
                <div
                  key={idx}
                  ref={(el) => {
                    heroBitRefs.current[idx] = el;
                  }}
                  className={`hero-bit hero-bit--${idx} spr${hb.hideOnPhone ? ' hide-phone' : ''}`}
                  style={{
                    left: `${hb.xFrac * 100}%`,
                    top: `${hb.yFrac * 100}%`,
                    width: `calc(${hb.baseU} * var(--bu))`,
                    height: `calc(${(hb.baseU * aspect).toFixed(2)} * var(--bu))`,
                    transform: `translate(-50%, -50%) rotate(${hb.rot}deg)`,
                    backgroundSize: bg.backgroundSize,
                    backgroundPosition: bg.backgroundPosition,
                  }}
                />
              );
            })}
          </div>

          <div
            ref={arcRef}
            className="arc"
            onPointerDown={handleArcPointerDown}
            onPointerMove={handleArcPointerMove}
            onPointerUp={(e) => finishArcPointer(e, false)}
            onPointerCancel={(e) => finishArcPointer(e, true)}
          />

          <div ref={heroLowerRef} className="hero-lower">
            <button
              id="play"
              type="button"
              aria-label="Next recipe"
              onClick={() => goTo(engineRef.current.target + 1)}
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 10h12" />
                <path d="M11.5 5.5 16 10l-4.5 4.5" />
              </svg>
            </button>

            <h1 id="title" ref={titleRef} className="disp" aria-live="polite" />

            <div className="hero-dots" role="tablist" aria-label="Choose recipe">
              {RECIPES.map((rec, idx) => (
                <button
                  key={rec.id}
                  type="button"
                  role="tab"
                  aria-selected={activeRecipe === idx}
                  aria-label={rec.name}
                  className={`hero-dot${activeRecipe === idx ? ' active' : ''}`}
                  onClick={() => goToRecipe(idx)}
                />
              ))}
            </div>
          </div>

          <div id="count" className="disp" aria-hidden="true">
            <span ref={countInnerRef} className="count-inner">
              {String(INITIAL_RECIPE_INDEX + 1).padStart(2, '0')}
            </span>
          </div>

          <button
            id="auto"
            type="button"
            aria-pressed={autoplay}
            onClick={() => setAutoplay((v) => !v)}
          >
            <span className="auto-ring" aria-hidden="true">
              {autoplay ? (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
                  <rect x="2" y="1.5" width="2.2" height="7" rx="1" />
                  <rect x="5.8" y="1.5" width="2.2" height="7" rx="1" />
                </svg>
              ) : (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
                  <path d="M2.8 1.6 8.4 5 2.8 8.4Z" />
                </svg>
              )}
            </span>
            <span className="auto-label">Autoplay</span>
          </button>
        </section>

        {/* SECTION 2 — INSIDE (#inside, pinned, pack flipping) */}
        <section id="inside" ref={insideRef} aria-label="What's inside">
          <div className="pin">
            <div ref={inDarkRef} className="in-dark" aria-hidden="true" />
            <div ref={inBackFrameRef} className="in-frame">
              <div ref={inNumRef} className="in-num disp" aria-hidden="true">
                {INSIDE_STEPS[0].num}
              </div>
              <div id="inBar" ref={inBarRef} aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* SECTION 2 FRONT LAYER (separate fixed element at z-index: 3, above #gl canvas) */}
        <div id="inFront" ref={inFrontRef}>
          <div ref={inFrontFrameRef} className="in-frame">
            <h2 ref={inHeadRef} className="in-head disp">
              {INSIDE_STEPS[0].lines.join('\n')}
            </h2>

            <div className="in-icons" role="group" aria-label="Inside steps">
              {INSIDE_STEPS.map((st, idx) => (
                <button
                  key={st.num}
                  type="button"
                  className={`in-icon-btn${activeStep === idx ? ' active' : ''}`}
                  aria-label={st.ariaLabel}
                  aria-current={activeStep === idx ? 'step' : undefined}
                  onClick={() => scrollToStep(idx)}
                >
                  <StepIconSvg index={idx} />
                </button>
              ))}
            </div>

            <p ref={inCapRef} className="in-cap">
              {INSIDE_STEPS[0].caption.join('\n')}
            </p>
          </div>

          <div className="storm" aria-hidden="true">
            {STORM_SPECS.map((_, idx) => (
              <div
                key={idx}
                ref={(el) => {
                  stormPieceRefs.current[idx] = el;
                }}
                className="storm-piece spr"
              />
            ))}
          </div>
        </div>

        {/* SECTION 3 — GRAB A POUCH (#shop) */}
        <section
          id="shop"
          ref={shopRef}
          className={shopInView ? 'in-view' : ''}
          aria-label="Grab a pouch"
        >
          <h2 className="shop-head disp">
            <span className="line-mask">
              <span className="line-inner">GRAB</span>
            </span>
            <span className="line-mask">
              <span className="line-inner">A POUCH</span>
            </span>
          </h2>

          <p className="shop-cap">
            Five recipes. Baked in
            <br />
            small batches. Pick their
            <br />
            favourite (or try them all).
          </p>

          <div ref={cardsRef} className="cards" onScroll={handleCardsScroll}>
            {RECIPES.map((recipe) => {
              const [line1, line2] = splitCardName(recipe.name);
              const pkBg = spriteBgStyle(recipe.box, PACK_PAD);
              const isLive = recipe.id === activeRecipe;
              return (
                <div
                  key={recipe.id}
                  ref={(el) => {
                    cardElRefs.current[recipe.id] = el;
                  }}
                  className={`card${isLive ? ' live' : ''}`}
                  style={{ backgroundColor: recipe.color }}
                  onPointerMove={(e) => handleCardPointerMove(recipe.id, e)}
                  onPointerLeave={() => handleCardPointerLeave(recipe.id)}
                  onPointerDown={() => handleCardPointerDown(recipe.id)}
                  onPointerUp={() => handleCardPointerUp(recipe.id)}
                  onClick={(e) => handleCardPoke(recipe.id, e)}
                >
                  <h3 className="card-name disp">
                    <span>{line1}</span>
                    {line2 && <span>{line2}</span>}
                  </h3>

                  <div
                    ref={(el) => {
                      cardPkRefs.current[recipe.id] = el;
                    }}
                    className={`pk spr${pokingCard === recipe.id ? ' poking' : ''}`}
                    style={{
                      backgroundSize: pkBg.backgroundSize,
                      backgroundPosition: pkBg.backgroundPosition,
                    }}
                  />

                  <button
                    type="button"
                    className="card-add"
                    aria-label={`Add a pouch of ${recipe.name} to the cart`}
                    onClick={(e) => handleCardAdd(recipe.id, e)}
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                      <path d="M8 3v10M3 8h10" />
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="cards-dots" role="tablist" aria-label="Select pouch card">
            {RECIPES.map((rec, idx) => (
              <button
                key={rec.id}
                type="button"
                role="tab"
                aria-selected={activeCardDot === idx}
                aria-label={`View ${rec.name}`}
                className={`cards-dot${activeCardDot === idx ? ' active' : ''}`}
                onClick={() => scrollToShopCard(idx)}
              />
            ))}
          </div>
        </section>

        {/* SECTION 4 — BUILD YOUR 3 PACK (#range) */}
        <section
          id="range"
          ref={rangeRef}
          className={rangeInView ? 'in-view' : ''}
          aria-label="Build your 3 pack"
        >
          <h2 className="range-head disp">
            <span className="line-mask">
              <span className="line-inner">BUILD YOUR</span>
            </span>
            <span className="line-mask">
              <span className="line-inner">
                <span className="num-box">3</span>PACK &amp;
              </span>
            </span>
            <span className="line-mask">
              <span className="line-inner">SAVE {formatMoney(THREE_PACK_SAVINGS)}</span>
            </span>
          </h2>

          <div
            key={glowPulseKey}
            className={`glow${glowPulseKey > 0 ? ' pulse' : ''}`}
            style={{ '--g': glowColor } as React.CSSProperties}
          >
            {slots.map((recId, idx) => {
              const filled = recId !== null;
              const rec = filled ? RECIPES[recId] : null;
              const pkBg = rec ? spriteBgStyle(rec.box, PACK_PAD) : null;
              return (
                <div key={idx} className={`slot slot-${idx}${filled ? ' filled' : ''}`}>
                  {filled && pkBg && (
                    <div
                      key={`${idx}-${recId}`}
                      ref={(el) => {
                        slotPkRefs.current[idx] = el;
                      }}
                      className="slot-pk spr"
                      style={{
                        backgroundSize: pkBg.backgroundSize,
                        backgroundPosition: pkBg.backgroundPosition,
                      }}
                    />
                  )}
                  <button
                    type="button"
                    className="slot-x"
                    aria-label={
                      filled && rec
                        ? `Remove ${rec.name} from slot ${idx + 1}`
                        : `Empty slot ${idx + 1}`
                    }
                    disabled={!filled}
                    onClick={() => handleRemoveSlot(idx)}
                  >
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                      <path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5" />
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>

          <p className="range-hint mono">
            {remainingSlots > 0
              ? `Tap ${remainingSlots} ${remainingSlots === 1 ? 'recipe' : 'recipes'} below · Tap × to swap`
              : 'Your 3-pack is ready · Tap × to swap any flavour'}
          </p>

          <div className="thumbs" role="group" aria-label="Choose recipes for your 3 pack">
            {RECIPES.map((recipe) => {
              const pkBg = spriteBgStyle(recipe.box, PACK_PAD);
              const count = recipeCounts[recipe.id];
              return (
                <button
                  key={recipe.id}
                  type="button"
                  className="thumb"
                  aria-label={`Add ${recipe.name} to 3 pack`}
                  onClick={() => handleThumbClick(recipe.id)}
                >
                  <span className="thumb-sq" style={{ backgroundColor: recipe.color }}>
                    <span
                      className="thumb-pk spr"
                      style={{
                        backgroundSize: pkBg.backgroundSize,
                        backgroundPosition: pkBg.backgroundPosition,
                      }}
                    />
                    <span
                      className={`thumb-ring${count > 0 ? ' active' : ''}`}
                      aria-hidden="true"
                    >
                      {count === 1 ? '✓' : count > 1 ? count : ''}
                    </span>
                  </span>
                  <span className="thumb-label">{recipe.name}</span>
                </button>
              );
            })}
          </div>

          <button
            id="buy"
            type="button"
            className={buyState === 'added' ? 'added' : ''}
            disabled={buyState !== 'added' && remainingSlots > 0}
            onClick={handleBuy3Pack}
          >
            {buyState === 'added' ? (
              <span>Added to cart</span>
            ) : remainingSlots > 0 ? (
              <span>Pick {remainingSlots} more</span>
            ) : (
              <>
                <span>Add 3-pack to cart</span>
                <span className="buy-price">{formatMoney(THREE_PACK_PRICE)}</span>
              </>
            )}
          </button>
        </section>
      </main>

      {/* CART DRAWER / PAGE */}
      <div
        className={`cart-overlay${cartOpen ? ' open' : ''}`}
        aria-hidden={!cartOpen}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeCart();
        }}
      >
        <aside
          id="cart-drawer"
          className="cart-drawer"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-title"
        >
          <header className="cart-head">
            <div className="cart-head-left">
              <h2 id="cart-title" className="cart-title disp">
                YOUR BAG
              </h2>
              <span className="cart-count-pill mono">
                {cartCount} {cartCount === 1 ? 'ITEM' : 'ITEMS'}
              </span>
            </div>
            <button
              ref={cartCloseRef}
              type="button"
              className="cart-close"
              aria-label="Close cart"
              onClick={closeCart}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                <path d="M4.5 4.5 13.5 13.5M13.5 4.5 4.5 13.5" />
              </svg>
            </button>
          </header>

          {checkoutOrder ? (
            <div className="cart-empty cart-confirmed">
              <div className="cart-empty-mark" aria-hidden="true">
                <PawMarkSvg />
              </div>
              <span className="cart-order-tag mono">ORDER {checkoutOrder}</span>
              <h3 className="cart-empty-title disp">WOOF! TREAT TIME</h3>
              <p className="cart-empty-copy">
                Your small-batch Woofle order has been reserved. Freshly baked grain-free treats are on the way.
              </p>
              <button
                type="button"
                className="cart-primary-btn"
                onClick={() => {
                  setCheckoutOrder(null);
                  closeCart();
                }}
              >
                Continue shopping
              </button>
            </div>
          ) : cartItems.length === 0 ? (
            <div className="cart-empty">
              <div className="cart-empty-mark" aria-hidden="true">
                <PawMarkSvg />
              </div>
              <h3 className="cart-empty-title disp">YOUR BAG IS EMPTY</h3>
              <p className="cart-empty-copy">
                Pick a single 150 g pouch or build a custom 3-pack to save {formatMoney(THREE_PACK_SAVINGS)}.
              </p>
              <div className="cart-empty-actions">
                <button
                  type="button"
                  className="cart-primary-btn"
                  onClick={() => {
                    closeCart();
                    scrollToSection('shop');
                  }}
                >
                  Browse pouches
                </button>
                <button
                  type="button"
                  className="cart-secondary-btn"
                  onClick={() => {
                    closeCart();
                    scrollToSection('range');
                  }}
                >
                  Build a 3-pack
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="cart-body">
                <div className="cart-toolbar">
                  <span className="cart-shipping-note mono">
                    {cartSubtotal >= FREE_SHIPPING_THRESHOLD
                      ? 'Free treats shipping unlocked'
                      : `Add ${formatMoney(FREE_SHIPPING_THRESHOLD - cartSubtotal)} more for free shipping`}
                  </span>
                  <button
                    type="button"
                    className="cart-clear-btn mono"
                    onClick={clearCart}
                  >
                    Clear all
                  </button>
                </div>

                <ul className="cart-list">
                  {cartItems.map((item) => {
                    if (item.kind === 'single') {
                      const rec = RECIPES[item.recipeId];
                      const pkBg = spriteBgStyle(rec.box, PACK_PAD);
                      return (
                        <li key={item.key} className="cart-item">
                          <div className="cart-thumb" style={{ backgroundColor: rec.color }}>
                            <div
                              className="cart-thumb-pk spr"
                              style={{
                                backgroundSize: pkBg.backgroundSize,
                                backgroundPosition: pkBg.backgroundPosition,
                              }}
                            />
                          </div>

                          <div className="cart-item-info">
                            <div className="cart-item-top">
                              <h3 className="cart-item-name">{rec.name}</h3>
                              <button
                                type="button"
                                className="cart-item-remove"
                                aria-label={`Remove ${rec.name}`}
                                onClick={() => removeCartItem(item.key)}
                              >
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                  <path d="M4 4 12 12M12 4 4 12" />
                                </svg>
                              </button>
                            </div>
                            <p className="cart-item-meta mono">Single pouch · 150 g</p>

                            <div className="cart-item-bottom">
                              <div className="cart-qty" role="group" aria-label={`Quantity for ${rec.name}`}>
                                <button
                                  type="button"
                                  className="cart-qty-btn"
                                  aria-label={`Decrease ${rec.name} quantity`}
                                  onClick={() => updateCartItemQty(item.key, -1)}
                                >
                                  −
                                </button>
                                <span className="cart-qty-val mono">{item.qty}</span>
                                <button
                                  type="button"
                                  className="cart-qty-btn"
                                  aria-label={`Increase ${rec.name} quantity`}
                                  onClick={() => updateCartItemQty(item.key, 1)}
                                >
                                  +
                                </button>
                              </div>
                              <span className="cart-item-price mono">
                                {formatMoney(SINGLE_POUCH_PRICE * item.qty)}
                              </span>
                            </div>
                          </div>
                        </li>
                      );
                    }

                    const bundleRecs = item.recipeIds.map((rid) => RECIPES[rid]);
                    return (
                      <li key={item.key} className="cart-item">
                        <div className="cart-thumb cart-thumb--bundle">
                          {bundleRecs.map((rec, idx) => {
                            const pkBg = spriteBgStyle(rec.box, PACK_PAD);
                            return (
                              <span
                                key={`${item.key}-${idx}`}
                                className="cart-bundle-pk spr"
                                style={{
                                  backgroundSize: pkBg.backgroundSize,
                                  backgroundPosition: pkBg.backgroundPosition,
                                }}
                              />
                            );
                          })}
                        </div>

                        <div className="cart-item-info">
                          <div className="cart-item-top">
                            <div>
                              <h3 className="cart-item-name">Custom 3-Pack</h3>
                              <span className="cart-save-pill mono">Save {formatMoney(THREE_PACK_SAVINGS)}</span>
                            </div>
                            <button
                              type="button"
                              className="cart-item-remove"
                              aria-label="Remove Custom 3-Pack"
                              onClick={() => removeCartItem(item.key)}
                            >
                              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                                <path d="M4 4 12 12M12 4 4 12" />
                              </svg>
                            </button>
                          </div>
                          <p className="cart-item-meta mono">
                            {bundleRecs.map((r) => r.name).join(' · ')}
                          </p>

                          <div className="cart-item-bottom">
                            <div className="cart-qty" role="group" aria-label="Quantity for Custom 3-Pack">
                              <button
                                type="button"
                                className="cart-qty-btn"
                                aria-label="Decrease Custom 3-Pack quantity"
                                onClick={() => updateCartItemQty(item.key, -1)}
                              >
                                −
                              </button>
                              <span className="cart-qty-val mono">{item.qty}</span>
                              <button
                                type="button"
                                className="cart-qty-btn"
                                aria-label="Increase Custom 3-Pack quantity"
                                onClick={() => updateCartItemQty(item.key, 1)}
                              >
                                +
                              </button>
                            </div>
                            <span className="cart-item-price mono">
                              {formatMoney(THREE_PACK_PRICE * item.qty)}
                            </span>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <footer className="cart-foot">
                {cartSavings > 0 && (
                  <div className="cart-summary-row cart-summary-row--save">
                    <span className="mono">3-pack savings</span>
                    <span className="mono">-{formatMoney(cartSavings)}</span>
                  </div>
                )}
                <div className="cart-summary-row cart-summary-row--total">
                  <span>Subtotal</span>
                  <span className="mono">{formatMoney(cartSubtotal)}</span>
                </div>
                <button
                  type="button"
                  className="cart-primary-btn cart-checkout-btn"
                  onClick={handleCheckout}
                >
                  <span>Checkout</span>
                  <span className="mono">{formatMoney(cartSubtotal)}</span>
                </button>
              </footer>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
