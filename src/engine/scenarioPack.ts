// =========================================================================
// SCENARIO PACK (engine ⇄ game content separation)
//
// Engine tidak tahu cerita. Semua cerita ada di scenarios/<id>/scenario.json.
// Saat build, satu paket dipilih via env VITE_SCENARIO. Build default memakai
// paket pertama yang ditemukan.
//
// Menambah game baru = buat folder scenario + `VITE_SCENARIO=<id> npm run build`.
// Tidak perlu menyentuh kode engine.
// =========================================================================
import { FIXED_MISSIONS, MISSION_ZONES } from '../data/missions';
import { DIALOGUE_TREES } from '../data/dialogues';
import { CUTSCENES } from '../data/cutscenes';
import { WORLD_PROPS } from './openWorld';
import { soundFX } from '../utils/sound';
import { DialogueTree } from './dialogueSystem';
import { CutsceneScript } from './cutsceneSystem';
import { MissionTemplate } from '../data/missions';
import type {
  PlanetEcosystemId,
  TerrainPresetId,
  WaterPresetId,
} from './planetEcosystems';
import type { WorldMapData, MapMusicTheme } from './roadNetwork';

export interface ScenarioText {
  id: string;
  en: string;
}

export interface ScenarioZone {
  id: string;
  labelId: string;
  labelEn: string;
  x: number;
  z: number;
  radius: number;
}

export interface ScenarioNpc {
  id: string;
  objectId: string;
  x: number;
  z: number;
  dialogueId: string;
  labelId: string;
  labelEn: string;
}

export interface ScenarioPack {
  id: string;
  title: ScenarioText;
  tagline?: ScenarioText;
  /**
   * true = buang seluruh konten cerita bawaan engine (misi fixed, dialog, cutscene
   * bawaan) sebelum menerapkan paket. Game hasil build hanya berisi cerita paket.
   * false/undefined = paket menambah/menimpa di atas konten bawaan (mode sandbox).
   */
  replaceEngineContent?: boolean;
  /** Cutscene yang diputar sekali saat permainan baru dimulai. */
  startCutscene?: string;
  /** Titik spawn pemain (tile dunia). */
  spawn?: { x: number; z: number };
  /** Pengaturan dunia: planet/ecosystem, seed, preset terrain & air. */
  world?: {
    ecosystem: PlanetEcosystemId;
    seed?: number;
    terrainPreset?: TerrainPresetId;
    waterPreset?: WaterPresetId;
    includeDefaultColony?: boolean;
    seaLevel?: number | null;
  };
  zones?: ScenarioZone[];
  cutscenes?: CutsceneScript[];
  dialogues?: DialogueTree[];
  missions?: MissionTemplate[];
  npcs?: ScenarioNpc[];
  /**
   * Penempatan objek ke dunia oleh AI (aset tema: desa, markas, flora khas,
   * kendaraan). Engine menyebar deterministik dari seed → posisi identik di
   * preview, editor 2D, dan launch.
   */
  placements?: ScenarioPlacement[];
  /** Kustomisasi teks HUD (nama planet, satuan hari, energi, dll) — opsional. */
  uiTheme?: ScenarioUiTheme;
  /** Komposisi squad awal — mendukung mulai sendirian + model bertema. */
  squad?: ScenarioSquad;
  /** id theme pack yang dipakai campaign (mis. "theme_custom", "vietnam_1968").
   *  Wajib untuk tema non-Mars; "mars" = pakai aset bawaan Primus. */
  themeId?: string;
  /** Layar judul khusus campaign (gambar, tag genre, fitur, footer). */
  titleScreen?: ScenarioTitleScreen;
  /** Tema musik prosedural digenerate AI (bpm/scale/chords/mood) — engine merender. */
  music?: MapMusicTheme;
  /** Editan manual objek hasil placements (geser/skala/rotasi/hapus) —
   *  key = id objek penempatan (plc_...). Dipakai saat scatter ulang agar
   *  polesan pemain tidak hilang. */
  placementEdits?: Record<string, PlacementEdit>;
}

export interface PlacementEdit {
  objectId?: string; // untuk objek tambahan manual (bukan hasil placements)
  x?: number;
  z?: number;
  scale?: number;
  rotY?: number;
  yOffset?: number;
  removed?: boolean;
}

export interface ScenarioTitleScreen {
  /** URL gambar latar (mis. /campaigns/<name>/title.png). Kosong = seni prosedural per-ecosystem. */
  imageUrl?: string;
  /** Prompt untuk generator gambar AI (tombol Generate di tab Setting). */
  imagePrompt?: string;
  /** Label kecil di atas judul (genre). */
  genreTagId?: string;
  genreTagEn?: string;
  /** Baris fitur di bawah deskripsi (3-4). */
  featuresId?: string[];
  featuresEn?: string[];
  /** Teks footer kiri. */
  footerId?: string;
  footerEn?: string;
  /** Teks panduan panel kanan. */
  guideId?: string;
  guideEn?: string;
}

export interface ScenarioSquad {
  /** 1 = mulai sendirian; default 3 (protagonis + 2 rekan). */
  startingSize?: number;
  /** objectId protagonis — default: aset hero tema / chr bawaan. */
  playerObjectId?: string;
  /** objectId rekan awal (urutan, maks 2). Untuk solo biarkan kosong. */
  companionObjectIds?: string[];
}

export interface ScenarioUiTheme {
  /** Nama planet/dunia di radar — default "Mars" / judul skenario. */
  planetName?: string;
  /** Satuan hari — default "Sol" (Mars) / "Hari". */
  dayUnitId?: string;
  dayUnitEn?: string;
  /** Satuan energi HUD — default "Wh". */
  energyUnit?: string;
  /** Label bahan crafting — default "Rongsokan"/"Scrap". */
  scrapId?: string;
  scrapEn?: string;
  /** Label lokasi alam liar — default mengikuti ecosystem. */
  locationId?: string;
  locationEn?: string;
  /** Judul brand di cutscene — default judul skenario. */
  brandTitle?: string;
}

export interface ResolvedUiTheme {
  planetName: string;
  dayUnitId: string;
  dayUnitEn: string;
  energyUnit: string;
  scrapId: string;
  scrapEn: string;
  locationId: string;
  locationEn: string;
  brandTitle: string;
}

const ECO_LOCATION_DEFAULTS: Record<PlanetEcosystemId, { id: string; en: string }> = {
  mars: { id: 'Gurun Mars', en: 'Mars Desert' },
  earth_temperate: { id: 'Pedalaman Rimba', en: 'Jungle Backcountry' },
  earth_archipelago: { id: 'Kepulauan', en: 'The Archipelago' },
  ice_europa: { id: 'Tundra Es', en: 'Ice Tundra' },
  volcanic_io: { id: 'Lautan Vulkanik', en: 'Volcanic Wastes' },
  alien_biolum: { id: 'Hutan Bioluminesensi', en: 'Bioluminescent Forest' },
};

/** HUD theme skenario aktif — Mars memakai default bawaan, tema lain menurun
 *  dari judul skenario & ecosystem (dapat dioverride via scenario.uiTheme). */
export function getScenarioUiTheme(): ResolvedUiTheme {
  const sc = ACTIVE_SCENARIO;
  const eco = sc?.world?.ecosystem ?? 'mars';
  const isMars = eco === 'mars';
  const t = sc?.uiTheme ?? {};
  const titleEn = sc?.title?.en?.trim();
  const titleId = sc?.title?.id?.trim();
  return {
    planetName: t.planetName ?? (isMars ? 'Mars' : titleEn ?? eco),
    dayUnitId: t.dayUnitId ?? (isMars ? 'Sol' : 'Hari'),
    dayUnitEn: t.dayUnitEn ?? (isMars ? 'Sol' : 'Day'),
    energyUnit: t.energyUnit ?? (isMars ? 'Wh' : 'Sta'),
    scrapId: t.scrapId ?? (isMars ? 'Rongsokan' : 'Suplai'),
    scrapEn: t.scrapEn ?? (isMars ? 'Scrap' : 'Supplies'),
    locationId: t.locationId ?? ECO_LOCATION_DEFAULTS[eco].id,
    locationEn: t.locationEn ?? ECO_LOCATION_DEFAULTS[eco].en,
    brandTitle: t.brandTitle ?? titleEn ?? 'Red Shaft',
  };
}

export interface ScenarioPlacement {
  /** id objek lengkap, mis. vietnam_1968_bamboo_hut */
  objectId: string;
  /** pusat penempatan (tile dunia) */
  x: number;
  z: number;
  /** sebar dalam radius ini (tile, default 6) */
  radius?: number;
  /** jumlah objek (default 5, maks 60) */
  count?: number;
  /** rotasi dasar derajat (opsional; tiap objek + acak 0..360) */
  rotY?: number;
}

export interface ScenarioValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** Validasi paket tanpa mengubah state global — dipakai skrip build. */
export function validateScenarioPack(pack: ScenarioPack): ScenarioValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!pack.id) errors.push('pack.id wajib diisi');
  if (!pack.title?.id || !pack.title?.en) errors.push('pack.title { id, en } wajib diisi');
  if (!pack.missions || pack.missions.length === 0) {
    errors.push('scenario harus punya minimal 1 mission');
  }
  if (
    pack.world?.ecosystem &&
    !['mars', 'earth_temperate', 'earth_archipelago', 'ice_europa', 'alien_biolum', 'volcanic_io'].includes(
      pack.world.ecosystem
    )
  ) {
    errors.push(`world.ecosystem "${pack.world.ecosystem}" tidak dikenal`);
  }
  // Validasi placements (penempatan aset tema oleh AI)
  let totalPlacements = 0;
  for (const pl of pack.placements ?? []) {
    if (!pl.objectId || typeof pl.objectId !== 'string') {
      errors.push('placements[].objectId wajib string');
      continue;
    }
    if (typeof pl.x !== 'number' || typeof pl.z !== 'number') {
      errors.push(`placements ${pl.objectId}: x/z wajib angka`);
    }
    if (pl.count !== undefined && (pl.count < 1 || pl.count > 60)) {
      errors.push(`placements ${pl.objectId}: count 1..60`);
    }
    totalPlacements += pl.count ?? 5;
  }
  if (totalPlacements > 500) {
    errors.push(`placements total ${totalPlacements} > 500 — kurangi count`);
  }
  if (!pack.startCutscene) {
    warnings.push('tanpa startCutscene — permainan baru tidak punya pembuka');
  }

  const zoneIds = new Set([
    ...Object.keys(MISSION_ZONES),
    ...(pack.zones ?? []).map((z) => z.id),
  ]);

  for (const m of pack.missions ?? []) {
    if (!m.id) errors.push('mission tanpa id');
    if (!zoneIds.has(m.zoneId)) {
      errors.push(`mission "${m.id}" memakai zone "${m.zoneId}" yang tidak terdaftar`);
    }
    if (!m.objectives || m.objectives.length === 0) {
      errors.push(`mission "${m.id}" tidak punya objective`);
    }
  }

  const dialogueIds = new Set([...Object.keys(DIALOGUE_TREES), ...(pack.dialogues ?? []).map((d) => d.id)]);
  for (const d of pack.dialogues ?? []) {
    if (!d.nodes?.[d.startNode]) errors.push(`dialogue "${d.id}" startNode "${d.startNode}" tidak ada`);
    for (const [nodeId, node] of Object.entries(d.nodes ?? {})) {
      for (const c of node.choices ?? []) {
        if (c.next && !d.nodes[c.next]) {
          errors.push(`dialogue "${d.id}/${nodeId}" menunjuk node "${c.next}" yang tidak ada`);
        }
        for (const eff of c.effects ?? []) {
          if (eff.giveMission) {
            const known = [
              ...(pack.missions ?? []).map((m) => m.id),
              // Mode replace: konten bawaan tidak akan ada saat runtime.
              ...(pack.replaceEngineContent ? [] : FIXED_MISSIONS.map((m) => m.id)),
            ];
            if (!known.includes(eff.giveMission)) {
              errors.push(`dialogue "${d.id}/${nodeId}" memberi misi "${eff.giveMission}" yang tidak ada`);
            }
          }
        }
      }
    }
  }

  const cutsceneIds = new Set([...Object.keys(CUTSCENES), ...(pack.cutscenes ?? []).map((c) => c.id)]);
  if (pack.startCutscene && !cutsceneIds.has(pack.startCutscene)) {
    errors.push(`startCutscene "${pack.startCutscene}" tidak ditemukan`);
  }
  for (const cs of pack.cutscenes ?? []) {
    if (!cs.steps || cs.steps.length === 0) errors.push(`cutscene "${cs.id}" tanpa langkah`);
    for (const step of cs.steps ?? []) {
      if (step.kind === 'dialogue') {
        const ok = dialogueIds.has(step.treeId) || (pack.dialogues ?? []).some((d) => d.id === step.treeId);
        if (!ok) errors.push(`cutscene "${cs.id}" membuka dialog "${step.treeId}" yang tidak ada`);
      }
    }
    if (!cs.steps?.some((s) => s.kind === 'end')) {
      warnings.push(`cutscene "${cs.id}" tidak diakhiri langkah "end"`);
    }
  }

  for (const n of pack.npcs ?? []) {
    if (!dialogueIds.has(n.dialogueId)) {
      errors.push(`npc "${n.id}" memakai dialogue "${n.dialogueId}" yang tidak ada`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/** Paket yang sedang aktif di build ini. */
export let ACTIVE_SCENARIO: ScenarioPack | null = null;

/** Zona dari skenario aktif (fallback saat zoneId tidak ada di MISSION_ZONES). */
export function getScenarioZone(id: string): ScenarioZone | undefined {
  return ACTIVE_SCENARIO?.zones?.find((z) => z.id === id);
}

// -------------------------------------------------------------------------
// PLACEMENTS — sebar objek hasil kecerdasan buatan ke peta secara deterministik
// (seeded dari world.seed + objectId) sehingga preview, editor 2D, dan launch
// menghasilkan penempatan yang identik.
// -------------------------------------------------------------------------
function hashStrToSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// -------------------------------------------------------------------------
// DERIVE PLACEMENTS — kalau AI menaratifkan "poles peta" tanpa mengeluarkan
// placements, ENGINE menurunkan penempatan dari struktur skenario + tema:
// heli/kapsul di spawn, cluster bangunan dekat NPC, menara dekat boss,
// flora tema di tiap zona. Deterministik dari seed.
// -------------------------------------------------------------------------
export function derivePlacementsFromScenario(pack: ScenarioPack, theme: ThemePack): ScenarioPlacement[] {
  const buildings = theme.objects.filter((o) => o.category === 'building').map((o) => o.id);
  const flora = theme.objects.filter((o) => o.category === 'flora').map((o) => o.id);
  const rocks = theme.objects.filter((o) => o.category === 'rock').map((o) => o.id);
  const anyProp = [...buildings, ...rocks];
  if (anyProp.length === 0 && flora.length === 0) return [];

  const out: ScenarioPlacement[] = [];
  const spawn = pack.spawn ?? { x: 11, z: 11 };
  const push = (objectId: string, x: number, z: number, radius: number, count: number) => {
    if (!objectId) return;
    out.push({ objectId, x: Math.max(1, Math.min(159, Math.round(x))), z: Math.max(1, Math.min(159, Math.round(z))), radius, count });
  };

  // 1. Spawn: kendaraan/kapsul pendaratan di samping titik mulai.
  if (anyProp.length > 0) push(anyProp[0], spawn.x + 2, spawn.z + 1, 1.5, 1);

  // 2. NPC: cluster bangunan dekat tiap NPC (boss = struktur lebih banyak).
  (pack.npcs ?? []).forEach((n, i) => {
    const label = `${n.labelId ?? ''} ${n.labelEn ?? ''}`.toLowerCase();
    const isBoss = /(perwira|komandan|bos|boss|penjaga|guard|kapten)/.test(label);
    const pool = buildings.length > 0 ? buildings : anyProp;
    push(pool[(isBoss ? Math.min(1, pool.length - 1) : 0) % Math.max(1, pool.length)], n.x, n.z, isBoss ? 5 : 4, isBoss ? 4 : 3);
    void i;
  });

  // 3. Misi defeat → struktur penjaga di lokasi zona misinya.
  (pack.missions ?? []).forEach((m) => {
    const defeat = m.objectives?.find(
      (o) => (o.kind === 'defeat_pack' || o.kind === 'defeat_boss') && 'zoneId' in o && o.zoneId
    );
    if (!defeat || !('zoneId' in defeat) || anyProp.length < 2) return;
    const zoneId = String(defeat.zoneId);
    const zonePos = pack.zones?.find((z) => z.id === zoneId) ?? MISSION_ZONES[zoneId];
    if (!zonePos) return;
    push(anyProp[1 % anyProp.length], zonePos.x, zonePos.z, Math.min(8, zonePos.radius ?? 6), 3);
  });

  // 4. Zona → flora khas tersebar (identitas visual per wilayah).
  (pack.zones ?? []).forEach((z, i) => {
    if (flora.length === 0) return;
    push(flora[i % flora.length], z.x, z.z, Math.min(22, z.radius + 8), 12);
  });

  return out;
}

/** Sebar pack.placements ke map.placedObjects (peta hasil generate harus FRESH
 *  agar tidak duplikat — fungsi ini dipanggil tepat setelah generateNewPlanetMap). */
export function applyPlacementsToMap(pack: ScenarioPack, map: WorldMapData): WorldMapData {
  if (!pack.placements || pack.placements.length === 0) return map;
  const placed: WorldMapData['placedObjects'] = [...(map.placedObjects ?? [])];
  const wSeed = pack.world?.seed ?? 1337;
  for (const pl of pack.placements) {
    if (!pl.objectId || typeof pl.x !== 'number' || typeof pl.z !== 'number') continue;
    const rand = mulberry32(hashStrToSeed(`${wSeed}:${pl.objectId}:${pl.x}:${pl.z}`));
    const count = Math.max(1, Math.min(60, Math.round(pl.count ?? 5)));
    const radius = Math.max(0, Math.min(40, pl.radius ?? 6));
    for (let i = 0; i < count; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * radius;
      const x = Math.max(0, Math.min(160, Math.round(pl.x + Math.cos(ang) * dist)));
      const z = Math.max(0, Math.min(160, Math.round(pl.z + Math.sin(ang) * dist)));
      const deg = (pl.rotY ?? 0) + Math.round(rand() * 360);
      placed.push({
        id: `plc_${pl.objectId}_${wSeed}_${placed.length}`,
        objectId: pl.objectId,
        x,
        z,
        rotY: (deg * Math.PI) / 180,
      });
    }
    if (placed.length > 800) break; // pengaman perf
  }

  // PLACEMENT EDITS: polesan pemain dari editor 2D (geser/skala/rotasi/
  // hapus/tambah) diterapkan di atas hasil scatter — deterministik.
  const edits = pack.placementEdits ?? {};
  const kept = placed.filter((p) => !edits[p.id]?.removed);
  for (const p of kept) {
    const e = edits[p.id];
    if (!e) continue;
    if (typeof e.x === 'number') p.x = e.x;
    if (typeof e.z === 'number') p.z = e.z;
    if (typeof e.rotY === 'number') p.rotY = e.rotY;
    if (typeof e.scale === 'number') p.scale = e.scale;
    if (typeof e.yOffset === 'number') p.yOffset = e.yOffset;
  }
  // Objek tambahan manual (bukan hasil placements) dibangun dari edit.
  for (const [id, e] of Object.entries(edits)) {
    if (e.removed) continue;
    if (!kept.some((p) => p.id === id) && e.objectId && typeof e.x === 'number' && typeof e.z === 'number') {
      kept.push({
        id,
        objectId: e.objectId,
        x: e.x,
        z: e.z,
        rotY: e.rotY ?? 0,
        scale: e.scale ?? 1,
        yOffset: e.yOffset ?? 0,
      });
    }
  }
  return { ...map, placedObjects: kept };
}

/**
 * Daftarkan paket ke registri engine. Idempoten — aman dipanggil sekali di
 * bootstrap. Entri paket menang atas entri bawaan (engine tetap hidup tanpa
 * paket apa pun, jadi dev build tidak rusak).
 */
export function applyScenarioPack(pack: ScenarioPack | null | undefined): void {
  if (!pack) return;
  const check = validateScenarioPack(pack);
  if (!check.ok) {
    console.error('[Scenario] Paket tidak valid:', check.errors);
    // Tetap terapkan bagian yang valid supaya game tidak putih total.
  }
  for (const w of check.warnings) console.warn('[Scenario]', w);

  if (pack.replaceEngineContent) {
    // Bersihkan cerita bawaan supaya game hasil build hanya memuat cerita paket.
    FIXED_MISSIONS.length = 0;
    for (const key of Object.keys(DIALOGUE_TREES)) delete DIALOGUE_TREES[key];
    for (const key of Object.keys(CUTSCENES)) delete CUTSCENES[key];
    for (const key of Object.keys(MISSION_ZONES)) delete MISSION_ZONES[key];
    console.info('[Scenario] Konten cerita bawaan dibersihkan (replaceEngineContent).');
  }

  for (const z of pack.zones ?? []) {
    MISSION_ZONES[z.id] = { labelId: z.labelId, labelEn: z.labelEn, x: z.x, z: z.z, radius: z.radius };
  }
  for (const m of pack.missions ?? []) {
    const idx = FIXED_MISSIONS.findIndex((x) => x.id === m.id);
    if (idx >= 0) FIXED_MISSIONS[idx] = m;
    else FIXED_MISSIONS.push(m);
  }
  for (const d of pack.dialogues ?? []) {
    DIALOGUE_TREES[d.id] = d;
  }
  for (const c of pack.cutscenes ?? []) {
    CUTSCENES[c.id] = c;
  }
  if (pack.replaceEngineContent) {
    // NPC bawaan ikut dibuang; posisi mereka diisi paket (kalau ada).
    for (let i = WORLD_PROPS.length - 1; i >= 0; i--) {
      if (WORLD_PROPS[i].kind === 'npc') WORLD_PROPS.splice(i, 1);
    }
  }

  for (const n of pack.npcs ?? []) {
    const idx = WORLD_PROPS.findIndex((p) => p.id === n.id);
    const entry = {
      id: n.id,
      kind: 'npc' as const,
      x: n.x,
      z: n.z,
      biome: 'colony' as const,
      labelId: n.labelId,
      labelEn: n.labelEn,
      dialogueId: n.dialogueId,
      objectId: n.objectId,
    };
    if (idx >= 0) WORLD_PROPS[idx] = entry;
    else WORLD_PROPS.push(entry);
  }

  ACTIVE_SCENARIO = pack;
  // Musik campaign: spesifikasi prosedural dari AI (fallback: tema Mars default).
  soundFX.setActiveMusicTheme(pack?.music ?? null);
  console.info(
    `[Scenario] Aktif: "${pack.id}" — ${pack.missions?.length ?? 0} misi, ` +
      `${pack.dialogues?.length ?? 0} dialog, ${pack.cutscenes?.length ?? 0} cutscene, ` +
      `${pack.npcs?.length ?? 0} NPC.`
  );
}

// =========================================================================
// WORLD AUTO-FIX — skenario bertema (memakai aset <themeId>_*) yang dunianya
// masih Mars diperbaiki otomatis: ecosystem → earth_temperate + koloni off.
// Dipanggil saat draft dimuat (studio & preview) dan saat apply dari chat.
// =========================================================================
export function fixWorldForThemedScenario(pack: ScenarioPack, themeIds: string[]): ScenarioPack {
  if (!themeIds || themeIds.length === 0) return pack;
  const prefixHit = (id?: string) => {
    if (!id) return false;
    for (const tid of themeIds) {
      if (tid && id.startsWith(`${tid}_`)) return true;
    }
    return false;
  };
  const themed =
    pack.npcs?.some((n) => prefixHit(n.objectId)) ||
    pack.missions?.some((m) => m.objectives?.some((o) => prefixHit(o.targetObjectId))) ||
    pack.cutscenes?.some((c) => c.steps.some((st) => st.kind === 'spawn' && prefixHit(st.objectId)));
  if (!themed) return pack; // bukan skenario bertema — biarkan (Primus sandbox)
  const world = pack.world ?? { ecosystem: 'earth_temperate' as PlanetEcosystemId, includeDefaultColony: false };
  if (world.ecosystem !== 'mars' && world.includeDefaultColony === false) return pack;
  console.info(
    `[Scenario] Skenario bertema dengan dunia Mars → ecosystem: earth_temperate, Koloni Primus off.`
  );
  return {
    ...pack,
    world: { ...world, ecosystem: 'earth_temperate', includeDefaultColony: false },
  };
}
// =========================================================================
// RETARGET SCENARIO → THEME PACK
// Skenario yang dibuat sebelum aset tema jadi (mode "recast" Mars) masih
// memakai id chr_/fau_ bawaan. Fungsi ini memetakan ulang SEMUA referensi
// objectId di skenario ke aset tema berdasarkan peran (hero/boss/musuh/NPC),
// sehingga "Aktifkan ke DB" langsung mengubah dunia.
// =========================================================================
import type { ThemePack } from './themePacks';

interface ThemeBuckets {
  hero: string[];
  boss: string[];
  enemy: string[];
  civ: string[];
  fauna: string[];
  props: string[];
}

function bucketThemeObjects(pack: ThemePack): ThemeBuckets {
  const b: ThemeBuckets = { hero: [], boss: [], enemy: [], civ: [], fauna: [], props: [] };
  for (const o of pack.objects) {
    const p = `${o.nameId ?? ''} ${o.nameEn ?? ''} ${o.descriptionId ?? ''} ${o.descriptionEn ?? ''}`.toLowerCase();
    if (o.category === 'character') {
      if (/(perwira|komandan|bos\b|officer|commander|kapten|sergean|voss)/.test(p)) b.boss.push(o.id);
      else if (/(hero|protagonis|utama|serdadu|arvn|pow|tahanan|kabur|penyelamat)/.test(p)) b.hero.push(o.id);
      else if (/(penduduk|warga|desa|bidan|penyembuh|informatir|pemandu|gerilya|villager|civilian|medic|dokter)/.test(p)) b.civ.push(o.id);
      else b.enemy.push(o.id);
    } else if (o.category === 'fauna') {
      b.fauna.push(o.id);
    } else if (o.category === 'building' || o.category === 'flora' || o.category === 'rock') {
      b.props.push(o.id);
    }
  }
  return b;
}

const pick = (list: string[], i: number): string | undefined =>
  list.length > 0 ? list[((i % list.length) + list.length) % list.length] : undefined;

/** Remap id bawaan (chr_/fau_) → id tema; id tema & item gameplay dibiarkan. */
function remapObjectId(id: string | undefined, b: ThemeBuckets, themeId: string, roleIdx: number): string | undefined {
  if (!id) return id;
  if (id.startsWith(`${themeId}_`)) return id; // sudah bertema
  if (id.startsWith('itm_') || id.startsWith('wpn_')) return id; // item gameplay fungsional
  if (id.startsWith('fau_')) return pick(b.fauna, roleIdx) ?? id;
  if (id.startsWith('chr_')) {
    // NPC → civ dulu (fallback hero → enemy); tanpa konteks label, pakai civ.
    return pick(b.civ, roleIdx) ?? pick(b.hero, 0) ?? pick(b.enemy, roleIdx) ?? id;
  }
  return id;
}

export function retargetScenarioToTheme(pack: ScenarioPack, theme: ThemePack): ScenarioPack {
  const b = bucketThemeObjects(theme);
  const themed =
    b.hero.length + b.boss.length + b.enemy.length + b.civ.length + b.fauna.length > 0;
  if (!themed) return pack; // tema tanpa karakter/fauna — tidak ada yang diretarget

  const mapNpcId = (id: string | undefined, labelId: string, labelEn: string, idx: number): string | undefined => {
    if (!id) return id;
    if (id.startsWith(`${theme.id}_`)) return id;
    if (id.startsWith('itm_') || id.startsWith('wpn_')) return id;
    const label = `${labelId} ${labelEn}`.toLowerCase();
    if (id.startsWith('chr_')) {
      if (/(perwira|komandan|bos|officer|commander|kapten|penjaga|guard|voss)/.test(label)) {
        return pick(b.boss, idx) ?? pick(b.enemy, idx) ?? id;
      }
      if (/(penduduk|warga|desa|bidan|penyembuh|informatir|pemandu|gerilya|villager|ellis|dokter|medic)/.test(label)) {
        return pick(b.civ, idx) ?? pick(b.hero, 0) ?? pick(b.enemy, idx) ?? id;
      }
      // Tanpa petunjuk label: kontak NPC → civ; sisanya enemy
      return pick(b.civ, idx) ?? pick(b.enemy, idx) ?? id;
    }
    if (id.startsWith('fau_')) return pick(b.fauna, idx) ?? id;
    return id;
  };

  let civCounter = 0;
  let enemyCounter = 0;

  const npcs = pack.npcs?.map((n, idx) => {
    const next = mapNpcId(n.objectId, n.labelId ?? '', n.labelEn ?? '', idx);
    if (next !== n.objectId) civCounter += 1;
    return next !== undefined && next !== n.objectId ? { ...n, objectId: next } : n;
  });

  const missions = pack.missions?.map((m, midx) => {
    let changed = false;
    const objectives = m.objectives?.map((obj, oidx) => {
      const tid = obj.targetObjectId;
      if (!tid) return obj;
      if (tid.startsWith(`${theme.id}_`) || tid.startsWith('itm_')) return obj;
      let next = tid;
      if (obj.kind === 'defeat_boss' && tid.startsWith('chr_')) {
        next = pick(b.boss, midx) ?? pick(b.enemy, midx) ?? tid;
      } else if (obj.kind === 'defeat_pack' && tid.startsWith('chr_')) {
        next = pick(b.enemy, enemyCounter++) ?? tid;
      } else if (tid.startsWith('fau_')) {
        next = pick(b.fauna, midx) ?? tid;
      } else if (tid.startsWith('chr_')) {
        next = pick(b.enemy, enemyCounter++) ?? tid;
      }
      if (next !== tid) { changed = true; return { ...obj, targetObjectId: next }; }
      return obj;
    });
    return changed ? { ...m, objectives } : m;
  });

  const cutscenes = pack.cutscenes?.map((cs) => {
    let changed = false;
    const steps = cs.steps.map((st) => {
      if (st.kind === 'spawn' && st.objectId) {
        const oid = st.objectId;
        if (oid.startsWith(`${theme.id}_`) || oid.startsWith('itm_')) return st;
        if (oid.startsWith('fau_')) {
          const next = pick(b.fauna, civCounter++) ?? oid;
          if (next !== oid) { changed = true; return { ...st, objectId: next }; }
        } else if (oid.startsWith('chr_')) {
          // spawn pertama chr_ dianggap protagonis → hero; sisanya civ
          const next = pick(b.hero, 0) ?? pick(b.civ, civCounter++) ?? pick(b.enemy, 0) ?? oid;
          if (next !== oid) { changed = true; civCounter += 1; return { ...st, objectId: next }; }
        }
      }
      return st;
    });
    return changed ? { ...cs, steps } : cs;
  });

  const changed = npcs !== pack.npcs || missions !== pack.missions || cutscenes !== pack.cutscenes;

  // DUNIA non-Mars: tema non-Mars aktif tapi dunia masih Mars → alihkan ke
  // ecosystem terdekat dan buang Koloni Primus supaya tidak "balik ke Primus".
  let world = pack.world;
  if (world) {
    let wNext = world;
    if (world.ecosystem === 'mars') wNext = { ...wNext, ecosystem: 'earth_temperate' as PlanetEcosystemId };
    if (wNext.includeDefaultColony !== false) wNext = { ...wNext, includeDefaultColony: false };
    if (wNext !== world) {
      world = wNext;
      console.info('[Scenario] World non-Mars: ecosystem →', wNext.ecosystem, ', Koloni Primus dimatikan.');
    }
  }

  if (!changed && world === pack.world) return pack;
  console.info(`[Scenario] Retarget ke tema "${theme.id}": NPC/misi/cutscene memakai aset tema.`);
  return { ...pack, npcs, missions, cutscenes, world };
}
