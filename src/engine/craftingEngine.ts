import { RawMaterialModelId } from './objectThumbnailBaker';

export type MaterialId = RawMaterialModelId;

export interface RawMaterialDef {
  id: MaterialId;
  nameId: string;
  nameEn: string;
  shortId: string;
  shortEn: string;
  accentClass: string;
}

export const RAW_MATERIALS: RawMaterialDef[] = [
  {
    id: 'mat_scrap_alloy',
    nameId: 'Paduan Logam',
    nameEn: 'Alloy Scrap',
    shortId: 'Logam',
    shortEn: 'Alloy',
    accentClass: 'text-slate-200',
  },
  {
    id: 'mat_copper_coil',
    nameId: 'Kumparan Tembaga',
    nameEn: 'Copper Coil',
    shortId: 'Tembaga',
    shortEn: 'Copper',
    accentClass: 'text-orange-300',
  },
  {
    id: 'mat_ceramic_plate',
    nameId: 'Pelat Keramik',
    nameEn: 'Ceramic Plate',
    shortId: 'Keramik',
    shortEn: 'Ceramic',
    accentClass: 'text-zinc-200',
  },
  {
    id: 'mat_silica_crystal',
    nameId: 'Kristal Silika',
    nameEn: 'Silica Crystal',
    shortId: 'Silika',
    shortEn: 'Silica',
    accentClass: 'text-sky-300',
  },
  {
    id: 'mat_plasma_core',
    nameId: 'Inti Energi',
    nameEn: 'Energy Core',
    shortId: 'Energi',
    shortEn: 'Core',
    accentClass: 'text-cyan-300',
  },
  {
    id: 'mat_bio_fiber',
    nameId: 'Serat Bio-Medis',
    nameEn: 'Bio-Med Fiber',
    shortId: 'Bio-Med',
    shortEn: 'Bio-Med',
    accentClass: 'text-emerald-300',
  },
];

export const RAW_MATERIAL_MAP: Record<MaterialId, RawMaterialDef> = Object.fromEntries(
  RAW_MATERIALS.map((m) => [m.id, m])
) as Record<MaterialId, RawMaterialDef>;

export type MaterialStock = Record<MaterialId, number>;

export function createInitialMaterialStock(): MaterialStock {
  return {
    mat_scrap_alloy: 6,
    mat_copper_coil: 4,
    mat_ceramic_plate: 3,
    mat_silica_crystal: 3,
    mat_plasma_core: 2,
    mat_bio_fiber: 4,
  };
}

export interface MaterialStack {
  materialId: MaterialId;
  qty: number;
}

/**
 * Exact raw materials yielded when scrapping/dismantling an item or weapon.
 */
export const SCRAP_YIELDS: Record<string, MaterialStack[]> = {
  wpn_laser_pistol: [
    { materialId: 'mat_scrap_alloy', qty: 2 },
    { materialId: 'mat_copper_coil', qty: 1 },
    { materialId: 'mat_silica_crystal', qty: 1 },
  ],
  wpn_plasma_rifle: [
    { materialId: 'mat_scrap_alloy', qty: 3 },
    { materialId: 'mat_silica_crystal', qty: 2 },
    { materialId: 'mat_plasma_core', qty: 1 },
  ],
  wpn_rocket_launcher: [
    { materialId: 'mat_scrap_alloy', qty: 4 },
    { materialId: 'mat_ceramic_plate', qty: 2 },
    { materialId: 'mat_plasma_core', qty: 2 },
  ],
  wpn_electric_sword: [
    { materialId: 'mat_scrap_alloy', qty: 2 },
    { materialId: 'mat_copper_coil', qty: 2 },
    { materialId: 'mat_plasma_core', qty: 1 },
  ],
  wpn_frag_grenade: [
    { materialId: 'mat_scrap_alloy', qty: 1 },
    { materialId: 'mat_ceramic_plate', qty: 1 },
  ],
  wpn_thrown_rock: [{ materialId: 'mat_silica_crystal', qty: 1 }],
  itm_power_cell: [
    { materialId: 'mat_copper_coil', qty: 1 },
    { materialId: 'mat_plasma_core', qty: 1 },
  ],
  itm_medicine: [{ materialId: 'mat_bio_fiber', qty: 2 }],
  itm_stim_pack: [
    { materialId: 'mat_bio_fiber', qty: 1 },
    { materialId: 'mat_plasma_core', qty: 1 },
  ],
  itm_mars_bread: [{ materialId: 'mat_bio_fiber', qty: 1 }],
};

export function getScrapYield(itemId: string): MaterialStack[] {
  return (
    SCRAP_YIELDS[itemId] ?? [{ materialId: 'mat_scrap_alloy', qty: 1 }]
  );
}

export type BlueprintSource = 'starter' | 'shop' | 'ruins' | 'cave' | 'boss';

export interface CraftBlueprintDef {
  id: string;
  resultItemId: string;
  resultQty: number;
  tier: 1 | 2 | 3;
  source: BlueprintSource;
  shopPrice?: number; // Available to buy directly in Colony / Blueprint tab
  sourceLabelId: string;
  sourceLabelEn: string;
  ingredients: MaterialStack[];
}

export const CRAFT_BLUEPRINTS: CraftBlueprintDef[] = [
  {
    id: 'bp_laser_pistol',
    resultItemId: 'wpn_laser_pistol',
    resultQty: 1,
    tier: 1,
    source: 'starter',
    sourceLabelId: 'Blueprint Standar Koloni',
    sourceLabelEn: 'Colony Standard Blueprint',
    ingredients: [
      { materialId: 'mat_scrap_alloy', qty: 3 },
      { materialId: 'mat_copper_coil', qty: 2 },
      { materialId: 'mat_silica_crystal', qty: 1 },
    ],
  },
  {
    id: 'bp_frag_grenade',
    resultItemId: 'wpn_frag_grenade',
    resultQty: 2,
    tier: 1,
    source: 'starter',
    sourceLabelId: 'Blueprint Standar Koloni',
    sourceLabelEn: 'Colony Standard Blueprint',
    ingredients: [
      { materialId: 'mat_scrap_alloy', qty: 2 },
      { materialId: 'mat_ceramic_plate', qty: 1 },
    ],
  },
  {
    id: 'bp_mars_bread',
    resultItemId: 'itm_mars_bread',
    resultQty: 2,
    tier: 1,
    source: 'starter',
    sourceLabelId: 'Blueprint Standar Koloni',
    sourceLabelEn: 'Colony Standard Blueprint',
    ingredients: [{ materialId: 'mat_bio_fiber', qty: 2 }],
  },
  {
    id: 'bp_medicine',
    resultItemId: 'itm_medicine',
    resultQty: 1,
    tier: 1,
    source: 'shop',
    shopPrice: 75,
    sourceLabelId: 'Beli di Toko Kota',
    sourceLabelEn: 'Buy at Colony Shop',
    ingredients: [
      { materialId: 'mat_bio_fiber', qty: 2 },
      { materialId: 'mat_silica_crystal', qty: 1 },
    ],
  },
  {
    id: 'bp_power_cell',
    resultItemId: 'itm_power_cell',
    resultQty: 1,
    tier: 1,
    source: 'shop',
    shopPrice: 90,
    sourceLabelId: 'Beli di Toko Kota',
    sourceLabelEn: 'Buy at Colony Shop',
    ingredients: [
      { materialId: 'mat_copper_coil', qty: 2 },
      { materialId: 'mat_plasma_core', qty: 1 },
    ],
  },
  {
    id: 'bp_electric_sword',
    resultItemId: 'wpn_electric_sword',
    resultQty: 1,
    tier: 2,
    source: 'shop',
    shopPrice: 150,
    sourceLabelId: 'Beli di Toko Kota',
    sourceLabelEn: 'Buy at Colony Shop',
    ingredients: [
      { materialId: 'mat_scrap_alloy', qty: 3 },
      { materialId: 'mat_copper_coil', qty: 3 },
      { materialId: 'mat_plasma_core', qty: 1 },
    ],
  },
  {
    id: 'bp_stim_pack',
    resultItemId: 'itm_stim_pack',
    resultQty: 1,
    tier: 2,
    source: 'ruins',
    sourceLabelId: 'Temukan di Reruntuhan Gurun',
    sourceLabelEn: 'Found in Desert Ruins',
    ingredients: [
      { materialId: 'mat_bio_fiber', qty: 2 },
      { materialId: 'mat_plasma_core', qty: 1 },
      { materialId: 'mat_ceramic_plate', qty: 1 },
    ],
  },
  {
    id: 'bp_plasma_rifle',
    resultItemId: 'wpn_plasma_rifle',
    resultQty: 1,
    tier: 2,
    source: 'cave',
    sourceLabelId: 'Temukan di Gua Kristal Mars',
    sourceLabelEn: 'Found in Mars Crystal Cave',
    ingredients: [
      { materialId: 'mat_scrap_alloy', qty: 4 },
      { materialId: 'mat_silica_crystal', qty: 3 },
      { materialId: 'mat_plasma_core', qty: 2 },
    ],
  },
  {
    id: 'bp_rocket_launcher',
    resultItemId: 'wpn_rocket_launcher',
    resultQty: 1,
    tier: 3,
    source: 'boss',
    sourceLabelId: 'Drop Musuh Bos / Ekspedisi',
    sourceLabelEn: 'Boss Enemy Drop',
    ingredients: [
      { materialId: 'mat_scrap_alloy', qty: 6 },
      { materialId: 'mat_ceramic_plate', qty: 3 },
      { materialId: 'mat_plasma_core', qty: 3 },
    ],
  },
];

export function createInitialUnlockedBlueprints(): string[] {
  return CRAFT_BLUEPRINTS.filter((bp) => bp.source === 'starter').map((bp) => bp.id);
}

export function canAffordRecipe(
  stock: MaterialStock,
  ingredients: MaterialStack[]
): boolean {
  return ingredients.every((ing) => (stock[ing.materialId] ?? 0) >= ing.qty);
}

export function applyMaterialDelta(
  stock: MaterialStock,
  stacks: MaterialStack[],
  sign: 1 | -1
): MaterialStock {
  const next = { ...stock };
  for (const s of stacks) {
    next[s.materialId] = Math.max(0, (next[s.materialId] ?? 0) + s.qty * sign);
  }
  return next;
}
