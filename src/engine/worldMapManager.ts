import { buildDefaultBehaviorPlan, PlacedLivingActor } from './livingActorSchema';
import {
  getPlanetEcosystem,
  PlanetEcosystemId,
  TerrainPresetId,
  WaterBody,
  WaterPresetId,
  WeatherType,
} from './planetEcosystems';
import {
  cloneWorldMap,
  DEFAULT_WORLD_MAP,
  loadWorldMap,
  PlacedWorldObject,
  RoadPath,
  WorldMapData,
} from './roadNetwork';

const MAP_LIBRARY_KEY = 'red_shaft_primus_map_library_v1';
const ACTIVE_MAP_ID_KEY = 'red_shaft_primus_active_map_id_v1';

export interface WorldMapSummary {
  id: string;
  name: string;
  ecosystem: PlanetEcosystemId;
  weather: WeatherType;
  seed: number;
  updatedAt: number;
  waterCount: number;
  hasOcean: boolean;
  actorCount: number;
}

export interface NewMapGeneratorOptions {
  name: string;
  ecosystem: PlanetEcosystemId;
  seed: number;
  terrainPreset: TerrainPresetId;
  waterPreset: WaterPresetId;
  weather: WeatherType;
  includeStarterBase: boolean;
  includeStarterActors: boolean;
}

function seededRand(seed: number): () => number {
  let s = (Math.floor(seed) ^ 0x6d2b79f5) >>> 0;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1) >>> 0;
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Normalizes any legacy or fresh WorldMapData so multi-map metadata is always valid.
 */
export function normalizeWorldMapData(raw: WorldMapData): WorldMapData {
  const cloned = cloneWorldMap(raw);
  if (!cloned.id) cloned.id = 'map_primus_mars_default';
  if (!cloned.ecosystem) cloned.ecosystem = 'mars';
  if (cloned.seed === undefined) cloned.seed = 0;
  if (!cloned.terrainPreset) cloned.terrainPreset = 'balanced';
  if (cloned.includeDefaultColony === undefined) {
    cloned.includeDefaultColony = cloned.id === 'map_primus_mars_default';
  }
  if (!cloned.weather) cloned.weather = 'clear';
  if (!cloned.waterBodies) cloned.waterBodies = [];
  if (!cloned.spawnPoint) cloned.spawnPoint = { x: 11, z: 11 };
  return cloned;
}

function readLibraryRaw(): WorldMapData[] {
  try {
    const raw = window.localStorage.getItem(MAP_LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorldMapData[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizeWorldMapData);
      }
    }
  } catch {
    // Fallback to migration below
  }

  // First-time migration from legacy single-map storage so existing user edits are preserved!
  const legacy = normalizeWorldMapData(loadWorldMap());
  legacy.id = 'map_primus_mars_default';
  if (!legacy.name || legacy.name === 'Primus Sector Frontier v4') {
    legacy.name = 'Primus Sector Frontier (Mars)';
  }
  const initial = [legacy];
  writeLibraryRaw(initial);
  try {
    window.localStorage.setItem(ACTIVE_MAP_ID_KEY, legacy.id);
  } catch {
    // Ignore
  }
  return initial;
}

function writeLibraryRaw(maps: WorldMapData[]): void {
  try {
    window.localStorage.setItem(MAP_LIBRARY_KEY, JSON.stringify(maps));
  } catch {
    // Ignore storage quota errors
  }
}

export function listWorldMaps(): WorldMapSummary[] {
  return readLibraryRaw()
    .map((m) => ({
      id: m.id || 'map_primus_mars_default',
      name: m.name || 'Untitled Planet',
      ecosystem: m.ecosystem ?? 'mars',
      weather: m.weather ?? 'clear',
      seed: m.seed ?? 0,
      updatedAt: m.updatedAt ?? 0,
      waterCount: (m.waterBodies ?? []).length,
      hasOcean: m.seaLevel !== null && m.seaLevel !== undefined && m.seaLevel > -1,
      actorCount: (m.livingActors ?? []).length,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getActiveMapId(): string {
  try {
    const id = window.localStorage.getItem(ACTIVE_MAP_ID_KEY);
    if (id) return id;
  } catch {
    // Ignore
  }
  return 'map_primus_mars_default';
}

export function setActiveMapId(mapId: string): void {
  try {
    window.localStorage.setItem(ACTIVE_MAP_ID_KEY, mapId);
  } catch {
    // Ignore
  }
}

export function loadActiveWorldMapFromLibrary(): WorldMapData {
  const lib = readLibraryRaw();
  const activeId = getActiveMapId();
  const found = lib.find((m) => m.id === activeId) ?? lib[0] ?? normalizeWorldMapData(DEFAULT_WORLD_MAP);
  setActiveMapId(found.id || 'map_primus_mars_default');
  return cloneWorldMap(found);
}

export function loadMapById(mapId: string): WorldMapData | null {
  const lib = readLibraryRaw();
  const found = lib.find((m) => m.id === mapId);
  if (!found) return null;
  setActiveMapId(mapId);
  return cloneWorldMap(found);
}

export function saveWorldMapToLibrary(map: WorldMapData): WorldMapData {
  const normalized = normalizeWorldMapData({ ...map, updatedAt: Date.now() });
  const lib = readLibraryRaw();
  const idx = lib.findIndex((m) => m.id === normalized.id);
  if (idx >= 0) {
    lib[idx] = normalized;
  } else {
    lib.unshift(normalized);
  }
  writeLibraryRaw(lib);
  setActiveMapId(normalized.id!);
  return normalized;
}

export function deleteMapFromLibrary(mapId: string): WorldMapData {
  let lib = readLibraryRaw().filter((m) => m.id !== mapId);
  if (lib.length === 0) {
    lib = [normalizeWorldMapData(DEFAULT_WORLD_MAP)];
  }
  writeLibraryRaw(lib);
  const nextActive = lib[0];
  setActiveMapId(nextActive.id!);
  return cloneWorldMap(nextActive);
}

export function duplicateMapInLibrary(mapId: string, suffix = 'Copy'): WorldMapData | null {
  const lib = readLibraryRaw();
  const src = lib.find((m) => m.id === mapId);
  if (!src) return null;
  const dup = cloneWorldMap(src);
  dup.id = `map_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  dup.name = `${src.name} (${suffix})`;
  dup.updatedAt = Date.now();
  lib.unshift(dup);
  writeLibraryRaw(lib);
  setActiveMapId(dup.id);
  return dup;
}

/**
 * Procedural Multi-Planet World Generator:
 * Generates a fresh playable planetary map with custom terrain seed, winding rivers,
 * scenic lakes & ponds, optional ocean sea level, starter outpost pad, roads, and local fauna/drones.
 */
export function generateNewPlanetMap(opts: NewMapGeneratorOptions): WorldMapData {
  const eco = getPlanetEcosystem(opts.ecosystem);
  const rand = seededRand(opts.seed || 1337);
  const mapId = `map_${opts.ecosystem}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

  const waterBodies: WaterBody[] = [];
  let seaLevel: number | null = null;

  if (opts.waterPreset === 'ocean_islands') {
    seaLevel = opts.ecosystem === 'earth_archipelago' ? 2.1 : 1.78;
    // Also add 1 scenic coastal lagoon & inland river feeding into the sea!
    waterBodies.push({
      id: `wb_river_${Math.floor(rand() * 9999)}`,
      name: opts.ecosystem === 'volcanic_io' ? 'Sungai Magma Utama' : 'Sungai Muara',
      kind: 'river',
      width: 4,
      flowSpeed: 1.45,
      surfaceStep: seaLevel,
      points: [
        { x: -34, z: -24 },
        { x: -12, z: -14 },
        { x: 4, z: -8 },
        { x: 24, z: -12 },
        { x: 46, z: -4 },
      ],
    });
  } else if (opts.waterPreset === 'river_lake') {
    seaLevel = opts.terrainPreset === 'archipelago' ? 1.55 : null;
    // Primary winding river passing close enough to spawn (~12-16 tiles north/east) to admire immediately!
    const zBase = -11 - Math.round(rand() * 4);
    waterBodies.push({
      id: `wb_river_main`,
      name: opts.ecosystem === 'volcanic_io' ? 'Aliran Lava Lembah' : 'Sungai Utama',
      kind: 'river',
      width: 4.5,
      flowSpeed: opts.ecosystem === 'volcanic_io' ? 0.85 : 1.65,
      surfaceStep: 1.68,
      points: [
        { x: -64, z: zBase + Math.round((rand() - 0.5) * 14) },
        { x: -34, z: zBase - 5 + Math.round(rand() * 6) },
        { x: -8, z: zBase + 3 },
        { x: 18, z: zBase - 4 },
        { x: 42, z: zBase + 7 },
        { x: 68, z: zBase + 2 },
      ],
    });
    // Scenic Lake connected near the east/south side
    waterBodies.push({
      id: `wb_lake_main`,
      name: opts.ecosystem === 'volcanic_io' ? 'Danau Kaldera' : 'Danau Kristal',
      kind: 'lake',
      x: 28 + Math.round(rand() * 6),
      z: 18 + Math.round(rand() * 6),
      radiusX: 11,
      radiusZ: 8.5,
      surfaceStep: 1.68,
    });
    // Cozy Pond near western flank
    waterBodies.push({
      id: `wb_pond_west`,
      name: opts.ecosystem === 'volcanic_io' ? 'Kolam Magma' : 'Kolam Oasis',
      kind: 'pond',
      x: -10 - Math.round(rand() * 4),
      z: 16 + Math.round(rand() * 4),
      radiusX: 5.5,
      radiusZ: 4.5,
      surfaceStep: 1.68,
    });
  } else if (opts.waterPreset === 'ponds') {
    seaLevel = null;
    waterBodies.push(
      {
        id: 'wb_pond_1',
        name: opts.ecosystem === 'volcanic_io' ? 'Kawah Lava Kecil' : 'Kolam Tenang',
        kind: 'pond',
        x: 22,
        z: 10,
        radiusX: 5.5,
        radiusZ: 4.5,
        surfaceStep: 1.68,
      },
      {
        id: 'wb_pond_2',
        name: opts.ecosystem === 'volcanic_io' ? 'Lubang Magma Selatan' : 'Danau Kecil Selatan',
        kind: 'lake',
        x: 4,
        z: 28,
        radiusX: 8.5,
        radiusZ: 6.5,
        surfaceStep: 1.68,
      }
    );
  }

  // Starter roads & base structures (clean & non-blocking around spawn (10, 10))
  const roads: RoadPath[] = [];
  const placedObjects: PlacedWorldObject[] = [];
  const livingActors: PlacedLivingActor[] = [];

  if (opts.includeStarterBase) {
    roads.push({
      id: `road_starter_${Date.now().toString(36)}`,
      name: 'Koridor Pos Utama',
      roadType: opts.ecosystem === 'earth_temperate' || opts.ecosystem === 'earth_archipelago'
        ? 'colony_walkway'
        : 'concrete_highway',
      points: [
        { x: 2, z: 10 },
        { x: 10, z: 10 },
        { x: 20, z: 10 },
      ],
      width: 3,
      hasPowerPoles: false,
      poleSpacing: 9,
      hasCatenaryWires: false,
      hasSidePipes: false,
      hasStreetLights: true,
      hasGuardRails: false,
      utilitySide: 'left',
    });

    placedObjects.push(
      { id: 'starter_hub', objectId: 'bld_colony_hub', x: 7, z: 5, rotY: 0 },
      { id: 'starter_dome', objectId: 'bld_hab_dome', x: 14, z: 5, rotY: 0 },
      { id: 'starter_rover', objectId: 'veh_mars_rover', x: 15, z: 14, rotY: Math.PI / 2 }
    );
  }

  if (opts.includeStarterActors) {
    const faunaId =
      opts.ecosystem === 'earth_temperate' || opts.ecosystem === 'earth_archipelago'
        ? 'fau_sky_hawk'
        : opts.ecosystem === 'alien_biolum'
        ? 'fau_blink_beetle'
        : opts.ecosystem === 'ice_europa'
        ? 'fau_mars_wolf'
        : 'fau_mars_lizard';
    const faunaRig =
      faunaId === 'fau_sky_hawk'
        ? 'bird_flying'
        : faunaId === 'fau_blink_beetle'
        ? 'insect_hexapod'
        : faunaId === 'fau_mars_wolf'
        ? 'quadruped'
        : 'reptile';

    livingActors.push(
      {
        id: `act_guard_${Date.now().toString(36)}`,
        objectId: 'chr_trooper_blue',
        name: 'Penjaga Sektor',
        x: 11,
        z: 13,
        rotY: 0,
        rolePrompt: 'patroli mondar-mandir menjaga area pendaratan',
        plan: buildDefaultBehaviorPlan(11, 13, 'biped', 'Patroli menjaga area pendaratan.'),
        aiGenerated: false,
      },
      {
        id: `act_fauna_${Date.now().toString(36)}`,
        objectId: faunaId,
        name: `Fauna ${eco.nameId.split(' ')[0]}`,
        x: 18,
        z: 14,
        rotY: 0,
        rolePrompt: 'berkeliaran alami di sekitar habitat',
        plan: buildDefaultBehaviorPlan(18, 14, faunaRig, 'Berkeliaran alami di sekitar habitat.'),
        aiGenerated: false,
      }
    );
  }

  return {
    id: mapId,
    version: 5,
    name: opts.name.trim() || `${eco.nameId} #${opts.seed % 1000}`,
    updatedAt: Date.now(),
    ecosystem: opts.ecosystem,
    seed: opts.seed,
    terrainPreset: opts.terrainPreset,
    includeDefaultColony: false,
    seaLevel,
    waterBodies,
    weather: opts.weather,
    spawnPoint: { x: 10, z: 10 },
    roads,
    caves: [],
    heightOverrides: {},
    placedObjects,
    livingActors,
    scatterProps: {},
  };
}
