export type CropBox = readonly [number, number, number, number];

export interface Recipe {
  id: number;
  name: string;
  color: string;
  box: CropBox;
  bit: number;
  ingredients: string;
}

export interface PackShape {
  prof: 'bag';
  crTop: number;
  crBot: number;
  puff: number;
}

export const SHEET_URL =
  'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261130_145413_b1274d7e-45d1-4518-8e49-1b8a462c65e3.png&w=2200&q=85';

export const INTRO_VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261130_143639_716cfa91-d23b-466b-abc0-358ce9355913.mp4';

export const SHEET_W = 2688;
export const SHEET_H = 1520;
export const PACK_PAD = 4;
export const BIT_PAD = 0;

/** Aspect height of the padded pack art crop (754+8)/(486+8) ≈ 1.54251 */
export const BH = (754 + 8) / (486 + 8);

/** Height scale factor applied to packs everywhere */
export const HS = 0.84;

export const PACK_SHAPE: PackShape = {
  prof: 'bag',
  crTop: 0.07,
  crBot: 0,
  puff: 0.1,
};

export const INITIAL_RECIPE_INDEX = 1; // Blueberry Oat

export const SINGLE_POUCH_PRICE = 279;
export const THREE_PACK_PRICE = 699;
export const THREE_PACK_SAVINGS = 138;
export const FREE_SHIPPING_THRESHOLD = 1400;

export const RECIPES: readonly Recipe[] = [
  {
    id: 0,
    name: 'Salmon & Sweet Potato',
    color: '#f2a98a',
    box: [55, 206, 486, 754],
    bit: 0,
    ingredients: 'Salmon, sweet potato, chickpea flour, egg, flaxseed.',
  },
  {
    id: 1,
    name: 'Blueberry Oat',
    color: '#a7b4e3',
    box: [579, 208, 486, 754],
    bit: 1,
    ingredients: 'Blueberries, gluten-free oats, chickpea flour, egg, coconut oil.',
  },
  {
    id: 2,
    name: 'Peanut Butter Banana',
    color: '#e9c98a',
    box: [1104, 208, 486, 754],
    bit: 2,
    ingredients: 'Peanut butter, banana, chickpea flour, egg, honey.',
  },
  {
    id: 3,
    name: 'Pumpkin Spice',
    color: '#ee9e5c',
    box: [1623, 209, 486, 754],
    bit: 3,
    ingredients: 'Pumpkin, chickpea flour, egg, cinnamon, coconut oil.',
  },
  {
    id: 4,
    name: 'Beef & Beet',
    color: '#c98d9c',
    box: [2144, 210, 486, 754],
    bit: 4,
    ingredients: 'Beef, beetroot, chickpea flour, egg, parsley.',
  },
] as const;

export const BIT_BOXES: readonly CropBox[] = [
  [80, 1056, 402, 327],
  [603, 1081, 426, 308],
  [1138, 1061, 394, 325],
  [1661, 1063, 403, 323],
  [2176, 1061, 394, 337],
] as const;

export interface HeroFloatingBit {
  xFrac: number;
  yFrac: number;
  baseU: number;
  rot: number;
  bit: number;
  hideOnPhone: boolean;
}

export const HERO_BITS: readonly HeroFloatingBit[] = [
  { xFrac: 0.12, yFrac: 0.2, baseU: 120, rot: -18, bit: 0, hideOnPhone: false },
  { xFrac: 0.86, yFrac: 0.18, baseU: 96, rot: 22, bit: 2, hideOnPhone: true },
  { xFrac: 0.07, yFrac: 0.74, baseU: 84, rot: 12, bit: 3, hideOnPhone: false },
  { xFrac: 0.655, yFrac: 0.15, baseU: 78, rot: -10, bit: 4, hideOnPhone: true },
  { xFrac: 0.205, yFrac: 0.885, baseU: 70, rot: 30, bit: 1, hideOnPhone: true },
] as const;

export interface InsideStep {
  num: string;
  lines: readonly string[];
  caption: readonly string[];
  ry: number;
  ariaLabel: string;
}

export const INSIDE_STEPS: readonly InsideStep[] = [
  {
    num: '01',
    lines: ['REAL FOOD,', 'FIRST'],
    caption: ['Fish, fruit, veg.', "Nothing you can't say."],
    ry: 0,
    ariaLabel: 'Step 1: real food',
  },
  {
    num: '02',
    lines: ['BAKED SLOW,', 'WAGGED FAST'],
    caption: ['Real food.', 'No fillers.'],
    ry: 180,
    ariaLabel: 'Step 2: baked slow',
  },
  {
    num: '03',
    lines: ['PACKED', 'SAME DAY'],
    caption: ['Baked at dawn.', 'Sealed by noon.'],
    ry: 360,
    ariaLabel: 'Step 3: packed same day',
  },
  {
    num: '04',
    lines: ['BLUEBERRY', 'OAT'],
    caption: ['Grain free.', 'Vet approved recipes.'],
    ry: 720,
    ariaLabel: 'Step 4: your recipe',
  },
] as const;

export const NUTRITION_ROWS: readonly { label: string; value: string; bold: boolean }[] = [
  { label: 'Protein', value: '24%', bold: true },
  { label: 'Fat', value: '9%', bold: true },
  { label: 'Fibre', value: '4%', bold: false },
  { label: 'Moisture', value: '12%', bold: false },
  { label: 'Ash', value: '6%', bold: false },
  { label: 'Treats / day', value: '3–5', bold: false },
  { label: 'Grain', value: 'none', bold: false },
] as const;

export const PAW_SVG_PATH =
  'M18 17.5c3.6 0 6.6 3.3 6.6 6.1 0 2.3-2 3-3.6 3-1.3 0-2-.7-3-.7s-1.7.7-3 .7c-1.6 0-3.6-.7-3.6-3 0-2.8 3-6.1 6.6-6.1z M11 12.2a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z M25 12.2a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z M15.4 7.8a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z M20.6 7.8a2.3 2.9 0 1 1 0 5.8 2.3 2.9 0 0 1 0-5.8z';

export const NAV_ITEMS = [
  { id: 'flavors', label: 'Recipes' },
  { id: 'inside', label: 'Inside' },
  { id: 'shop', label: 'Shop' },
  { id: 'range', label: 'Range' },
] as const;
