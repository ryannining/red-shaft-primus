import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_PLANET_ECOSYSTEMS,
  ALL_WEATHER_TYPES,
  getPlanetEcosystem,
  PLANET_ECOSYSTEMS,
  PlanetEcosystemId,
  TerrainPresetId,
  WaterPresetId,
  WEATHER_META,
  WeatherType,
} from '../engine/planetEcosystems';
import { WorldMapData } from '../engine/roadNetwork';
import {
  deleteMapFromLibrary,
  duplicateMapInLibrary,
  generateNewPlanetMap,
  listWorldMaps,
  loadMapById,
  saveWorldMapToLibrary,
  WorldMapSummary,
} from '../engine/worldMapManager';
import { STEP_H } from '../engine/openWorld';
import { WaterSpatialIndex } from '../engine/waterSystem';

interface NewMapGeneratorModalProps {
  open: boolean;
  activeMapId: string;
  initialTab?: 'library' | 'generate';
  onClose: () => void;
  onSelectMap: (map: WorldMapData) => void;
}

const TERRAIN_PRESETS: { id: TerrainPresetId; label: string; desc: string }[] = [
  { id: 'balanced', label: 'Seimbang', desc: 'Dataran & bukit natural' },
  { id: 'river_valley', label: 'Lembah Sungai', desc: 'Lembah landai & berair' },
  { id: 'archipelago', label: 'Kepulauan', desc: 'Pulau-pulau & pantai' },
  { id: 'highlands', label: 'Pegunungan', desc: 'Tebing tinggi & ngarai' },
  { id: 'flat_sandbox', label: 'Datar Sandbox', desc: 'Rata untuk bangun bebas' },
];

const WATER_PRESETS: { id: WaterPresetId; label: string; desc: string }[] = [
  { id: 'none', label: 'Kering', desc: 'Tanpa perairan' },
  { id: 'ponds', label: 'Kolam & Oasis', desc: 'Kolam & danau kecil' },
  { id: 'river_lake', label: 'Sungai & Danau', desc: 'Sungai mengalir + danau' },
  { id: 'ocean_islands', label: 'Laut & Pulau', desc: 'Samudra luas + muara' },
];

function previewHash2D(x: number, z: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function previewSmoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = previewHash2D(ix, iz);
  const b = previewHash2D(ix + 1, iz);
  const c = previewHash2D(ix, iz + 1);
  const d = previewHash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export const NewMapGeneratorModal: React.FC<NewMapGeneratorModalProps> = ({
  open,
  activeMapId,
  initialTab = 'library',
  onClose,
  onSelectMap,
}) => {
  const [tab, setTab] = useState<'library' | 'generate'>(initialTab);
  const [maps, setMaps] = useState<WorldMapSummary[]>([]);

  // Generator form state
  const [ecosystem, setEcosystem] = useState<PlanetEcosystemId>('earth_temperate');
  const [mapName, setMapName] = useState('Terra Lembah Baru');
  const [seed, setSeed] = useState<number>(() => Math.floor(1000 + Math.random() * 8999));
  const [terrainPreset, setTerrainPreset] = useState<TerrainPresetId>('river_valley');
  const [waterPreset, setWaterPreset] = useState<WaterPresetId>('river_lake');
  const [weather, setWeather] = useState<WeatherType>('clear');
  const [includeStarterBase, setIncludeStarterBase] = useState(true);
  const [includeStarterActors, setIncludeStarterActors] = useState(true);

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setMaps(listWorldMaps());
  }, [open, initialTab]);

  const handlePickEcosystem = (ecoId: PlanetEcosystemId) => {
    const def = getPlanetEcosystem(ecoId);
    setEcosystem(ecoId);
    setWeather(def.defaultWeather);
    if (ecoId === 'earth_archipelago') {
      setTerrainPreset('archipelago');
      setWaterPreset('ocean_islands');
    } else if (ecoId === 'mars') {
      setTerrainPreset('balanced');
      setWaterPreset('ponds');
    } else if (ecoId === 'earth_temperate') {
      setTerrainPreset('river_valley');
      setWaterPreset('river_lake');
    } else if (ecoId === 'ice_europa') {
      setTerrainPreset('balanced');
      setWaterPreset('river_lake');
    } else if (ecoId === 'alien_biolum') {
      setTerrainPreset('river_valley');
      setWaterPreset('river_lake');
    } else if (ecoId === 'volcanic_io') {
      setTerrainPreset('highlands');
      setWaterPreset('river_lake');
    }
    setMapName(`${def.nameId} #${seed % 1000}`);
  };

  const previewMapData = useMemo(
    () =>
      generateNewPlanetMap({
        name: mapName,
        ecosystem,
        seed,
        terrainPreset,
        waterPreset,
        weather,
        includeStarterBase,
        includeStarterActors,
      }),
    [mapName, ecosystem, seed, terrainPreset, waterPreset, weather, includeStarterBase, includeStarterActors]
  );

  // Render live procedural 2D planet preview
  useEffect(() => {
    if (!open || tab !== 'generate') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const eco = getPlanetEcosystem(ecosystem);
    const wIdx = new WaterSpatialIndex(previewMapData, STEP_H);
    const seedOffX = seed === 0 ? 0 : Math.sin(seed * 12.9898) * 1400;
    const seedOffZ = seed === 0 ? 0 : Math.cos(seed * 78.233) * 1400;

    const size = 96;
    canvas.width = size;
    canvas.height = size;
    const span = 110;
    const half = span / 2;

    for (let py = 0; py < size; py++) {
      const wz = Math.round(10 + (py / size) * span - half);
      for (let px = 0; px < size; px++) {
        const wx = Math.round(10 + (px / size) * span - half);

        const sx = wx + 120 + seedOffX;
        const sz = wz + 120 + seedOffZ;
        const n =
          previewSmoothNoise(sx * 0.024, sz * 0.024) * 0.52 +
          previewSmoothNoise(sx * 0.062, sz * 0.062) * 0.32 +
          previewSmoothNoise(sx * 0.145, sz * 0.145) * 0.16;
        const ridge =
          Math.abs(previewSmoothNoise((wx + seedOffX) * 0.032 - 40, (wz + seedOffZ) * 0.032 + 25) - 0.5) * 2;
        let elev = n + (ridge > 0.56 ? (ridge - 0.56) * 0.65 : 0);

        if (terrainPreset === 'archipelago') elev -= 0.14;
        else if (terrainPreset === 'highlands') elev += 0.13;
        else if (terrainPreset === 'river_valley') elev = 0.26 + elev * 0.68;

        let h = 2;
        if (terrainPreset === 'flat_sandbox') h = 2;
        else if (elev > 0.84) h = 7;
        else if (elev > 0.72) h = 6;
        else if (elev > 0.61) h = 5;
        else if (elev > 0.51) h = 4;
        else if (elev > 0.42) h = 3;
        else if ((terrainPreset === 'archipelago' && elev < 0.26) || (wIdx.seaLevelStep !== null && elev < 0.29)) {
          h = elev < 0.18 ? 0 : 1;
        }

        const distSpawn = Math.hypot(wx - 10, wz - 10);
        if (distSpawn <= 5.5) h = 2;

        const wTile = wIdx.getExplicitTile(wx, wz);
        let color = eco.map2d.groundMid;
        if (wTile) {
          color = wTile.isShoreBank
            ? eco.map2d.shore
            : wTile.depthSteps > 1.15
            ? eco.map2d.waterDeep
            : eco.map2d.waterShallow;
        } else if (wIdx.seaLevelStep !== null && h < wIdx.seaLevelStep) {
          color = wIdx.seaLevelStep - h > 1.05 ? eco.map2d.waterDeep : eco.map2d.waterShallow;
        } else if (wIdx.seaLevelStep !== null && h <= wIdx.seaLevelStep + 0.65 && h < 5) {
          color = eco.map2d.shore;
        } else if (h >= 5) {
          color = eco.map2d.rock;
        } else if (h >= 4) {
          color = eco.map2d.groundHigh;
        } else if (n < 0.31) {
          color = eco.map2d.path;
        } else if (h === 3) {
          color = eco.map2d.groundLow;
        }

        ctx.fillStyle = color;
        ctx.fillRect(px, py, 1, 1);
      }
    }

    // Draw spawn indicator marker
    const spX = Math.round(((10 - (10 - half)) / span) * size);
    const spY = Math.round(((10 - (10 - half)) / span) * size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(spX, spY, 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
  }, [open, tab, ecosystem, seed, terrainPreset, previewMapData]);

  if (!open) return null;

  const handleOpenSavedMap = (id: string) => {
    const loaded = loadMapById(id);
    if (loaded) {
      onSelectMap(loaded);
      onClose();
    }
  };

  const handleDuplicate = (id: string) => {
    const dup = duplicateMapInLibrary(id, 'Salinan');
    setMaps(listWorldMaps());
    if (dup) {
      onSelectMap(dup);
    }
  };

  const handleDelete = (id: string) => {
    const next = deleteMapFromLibrary(id);
    setMaps(listWorldMaps());
    if (id === activeMapId) {
      onSelectMap(next);
    }
  };

  const handleGenerateAndOpen = () => {
    const created = saveWorldMapToLibrary(previewMapData);
    setMaps(listWorldMaps());
    onSelectMap(created);
    onClose();
  };

  const activeEco = getPlanetEcosystem(ecosystem);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#11151d] border border-slate-700/80 shadow-2xl text-slate-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#171c26] border-b border-slate-700/80">
          <div className="flex items-center gap-3">
            <span className="inline-block w-2.5 h-2.5 bg-amber-400" />
            <div>
              <h2 className="text-sm font-bold tracking-wider uppercase text-amber-300">
                Multi-Planet World Engine
              </h2>
              <p className="text-[11px] text-slate-400">
                Kelola banyak peta planet, ganti ekosistem, dan buat dunia baru secara prosedural
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('library')}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wide border transition-colors ${
                tab === 'library'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-700/80'
              }`}
            >
              Daftar Peta ({maps.length})
            </button>
            <button
              onClick={() => setTab('generate')}
              className={`px-3 py-1.5 text-xs font-semibold uppercase tracking-wide border transition-colors ${
                tab === 'generate'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-700/80'
              }`}
            >
              + Buat Peta Baru
            </button>
            <button
              onClick={onClose}
              className="ml-2 px-2.5 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Body */}
        {tab === 'library' ? (
          <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 pb-1">
              <span>Peta terakhir yang dibuka otomatis dimuat ulang saat refresh browser.</span>
              <button
                onClick={() => setTab('generate')}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold uppercase tracking-wide"
              >
                + Planet Baru
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {maps.map((m) => {
                const eco = getPlanetEcosystem(m.ecosystem);
                const wMeta = WEATHER_META[m.weather] ?? WEATHER_META.clear;
                const isActive = m.id === activeMapId;
                return (
                  <div
                    key={m.id}
                    className={`p-3 border flex flex-col justify-between gap-2.5 transition-colors ${
                      isActive
                        ? 'bg-amber-950/25 border-amber-500/80'
                        : 'bg-[#161b25] border-slate-700/70 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block w-2.5 h-2.5 shrink-0"
                            style={{ backgroundColor: eco.badgeColor }}
                          />
                          <h3 className="text-sm font-bold text-slate-100 truncate">{m.name}</h3>
                          {isActive && (
                            <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/50">
                              Aktif
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                          <span className="text-slate-200 font-medium">{eco.nameId}</span>
                          <span>•</span>
                          <span style={{ color: wMeta.color }}>{wMeta.labelId}</span>
                          <span>•</span>
                          <span>
                            {m.hasOcean ? 'Laut + ' : ''}
                            {m.waterCount} Perairan
                          </span>
                          <span>•</span>
                          <span>{m.actorCount} Makhluk</span>
                        </div>
                      </div>

                      {/* Planet color swatch strip */}
                      <div className="flex shrink-0 border border-slate-700">
                        {eco.previewSwatches.map((hex, i) => (
                          <div
                            key={i}
                            className="w-3 h-6"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                      <span className="text-[10px] font-mono text-slate-500">
                        Seed: {m.seed}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleOpenSavedMap(m.id)}
                          className={`px-2.5 py-1 text-[11px] font-bold uppercase ${
                            isActive
                              ? 'bg-amber-600/80 text-white'
                              : 'bg-sky-600 hover:bg-sky-500 text-white'
                          }`}
                        >
                          {isActive ? 'Sedang Aktif' : 'Buka Peta'}
                        </button>
                        <button
                          onClick={() => handleDuplicate(m.id)}
                          className="px-2 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200"
                          title="Duplikat peta"
                        >
                          Duplikat
                        </button>
                        {maps.length > 1 && (
                          <button
                            onClick={() => handleDelete(m.id)}
                            className="px-2 py-1 text-[11px] bg-rose-950/60 hover:bg-rose-800/80 border border-rose-700/60 text-rose-200"
                            title="Hapus peta"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Column: Ecosystem & Generator Settings */}
            <div className="lg:col-span-8 space-y-4">
              {/* 1. Ecosystem Selection */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  1. Pilih Ekosistem Planet
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ALL_PLANET_ECOSYSTEMS.map((ecoId) => {
                    const eco = PLANET_ECOSYSTEMS[ecoId];
                    const selected = ecosystem === ecoId;
                    return (
                      <button
                        key={ecoId}
                        onClick={() => handlePickEcosystem(ecoId)}
                        className={`text-left p-2.5 border transition-all ${
                          selected
                            ? 'bg-amber-500/15 border-amber-400'
                            : 'bg-[#171c26] border-slate-700/80 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1.5">
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {eco.nameId}
                          </span>
                          <div className="flex shrink-0 border border-slate-700">
                            {eco.previewSwatches.map((hex, i) => (
                              <span
                                key={i}
                                className="w-2 h-3.5"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                        </div>
                        <p className="text-[10px] leading-snug text-slate-400 line-clamp-2">
                          {eco.descId}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Name & Seed */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    2. Nama Peta Planet
                  </label>
                  <input
                    type="text"
                    value={mapName}
                    onChange={(e) => setMapName(e.target.value)}
                    placeholder="Contoh: Bumi Lembah Sungai"
                    className="w-full px-3 py-1.5 text-xs bg-[#0c1017] border border-slate-700 text-slate-100 focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Seed Geografi
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      value={seed}
                      onChange={(e) => setSeed(Number(e.target.value) || 0)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#0c1017] border border-slate-700 text-slate-100 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      onClick={() => {
                        const nextSeed = Math.floor(100 + Math.random() * 9899);
                        setSeed(nextSeed);
                      }}
                      className="px-2.5 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-amber-300 shrink-0"
                      title="Acak Seed"
                    >
                      Acak
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. Terrain & Water Presets */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    3. Bentuk Medan (Terrain)
                  </label>
                  <div className="space-y-1">
                    {TERRAIN_PRESETS.map((tp) => (
                      <button
                        key={tp.id}
                        onClick={() => setTerrainPreset(tp.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs border text-left ${
                          terrainPreset === tp.id
                            ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                            : 'bg-[#171c26] border-slate-700/70 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span className="font-semibold">{tp.label}</span>
                        <span className="text-[10px] text-slate-400">{tp.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    4. Sistem Perairan (Air/Magma)
                  </label>
                  <div className="space-y-1">
                    {WATER_PRESETS.map((wp) => (
                      <button
                        key={wp.id}
                        onClick={() => setWaterPreset(wp.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs border text-left ${
                          waterPreset === wp.id
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                            : 'bg-[#171c26] border-slate-700/70 text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span className="font-semibold">{wp.label}</span>
                        <span className="text-[10px] text-slate-400">{wp.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 5. Weather & Starter Options */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
                <div className="sm:col-span-7">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    5. Cuaca Awal
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_WEATHER_TYPES.map((w) => {
                      const meta = WEATHER_META[w];
                      const active = weather === w;
                      return (
                        <button
                          key={w}
                          onClick={() => setWeather(w)}
                          className={`px-2.5 py-1 text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'bg-indigo-500/25 border-indigo-400 text-white'
                              : 'bg-[#171c26] border-slate-700 text-slate-300 hover:border-slate-500'
                          }`}
                        >
                          <span
                            className="inline-block w-2 h-2 mr-1.5"
                            style={{ backgroundColor: meta.color }}
                          />
                          {meta.labelId}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="sm:col-span-5 flex flex-col justify-end gap-1.5">
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeStarterBase}
                      onChange={(e) => setIncludeStarterBase(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Sertakan Pos Pendaratan + Rover
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeStarterActors}
                      onChange={(e) => setIncludeStarterActors(e.target.checked)}
                      className="accent-amber-500"
                    />
                    Sertakan Penjaga & Fauna Lokal
                  </label>
                </div>
              </div>
            </div>

            {/* Right Column: Live Procedural Map Preview + Generate CTA */}
            <div className="lg:col-span-4 flex flex-col justify-between bg-[#0d1118] border border-slate-700/80 p-3 space-y-3">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Pratinjau Peta 2D
                  </span>
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 border border-slate-600"
                    style={{ color: activeEco.badgeColor }}
                  >
                    {activeEco.nameId}
                  </span>
                </div>

                <div className="relative aspect-square w-full border border-slate-700 overflow-hidden bg-black">
                  <canvas
                    ref={previewCanvasRef}
                    className="w-full h-full object-cover"
                    style={{ imageRendering: 'pixelated' }}
                  />
                  <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between px-2 py-1 bg-black/75 text-[10px] font-mono text-slate-300">
                    <span>Titik Spawn ●</span>
                    <span>
                      {previewMapData.seaLevel !== null ? 'Laut Aktif' : 'Daratan'} •{' '}
                      {(previewMapData.waterBodies ?? []).length} Air
                    </span>
                  </div>
                </div>

                <p className="mt-2.5 text-[11px] leading-relaxed text-slate-400">
                  {activeEco.descId}
                </p>

                <div className="mt-2 grid grid-cols-2 gap-1.5 text-[10px] text-slate-300">
                  <div className="p-1.5 bg-[#151a24] border border-slate-800">
                    <div className="text-slate-500 uppercase">Cuaca</div>
                    <div className="font-semibold">{WEATHER_META[weather].labelId}</div>
                  </div>
                  <div className="p-1.5 bg-[#151a24] border border-slate-800">
                    <div className="text-slate-500 uppercase">Kendaraan</div>
                    <div className="font-semibold">
                      {includeStarterBase ? 'Rover Siap Pakai' : 'Tanpa Rover'}
                    </div>
                  </div>
                </div>
              </div>

              <button
                onClick={handleGenerateAndOpen}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider border border-emerald-400/60 shadow-lg transition-colors"
              >
                Generate &amp; Buka Peta Planet
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
