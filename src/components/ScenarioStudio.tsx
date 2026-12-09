import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
  Wand2,
} from 'lucide-react';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { loadAiSettings } from '../engine/aiSettings';
import { ScenarioPack, validateScenarioPack, fixWorldForThemedScenario, applyPlacementsToMap } from '../engine/scenarioPack';
import { DEFAULT_WORLD_MAP, WorldMapData } from '../engine/roadNetwork';
import { generateNewPlanetMap } from '../engine/worldMapManager';
import { WorldMapEditor2D } from './WorldMapEditor2D';
import { ObjectDatabaseView } from './ObjectDatabaseView';
import type { PlacedWorldObject } from '../engine/roadNetwork';
import type { PlacementEdit } from '../engine/scenarioPack';
import { OBJECT_DATABASE } from '../engine/voxelObjectCatalog';
import { derivePlacementsFromScenario } from '../engine/scenarioPack';
import { clearScenarioDraft, loadScenarioDraft, saveScenarioDraft, savePreviewMap } from '../engine/scenarioDraft';
import { extractScenarioJson, extractThemeListJson, stripJsonBlocks } from '../utils/scenarioChat';
import { ThemePackModal } from './ThemePackModal';
import { getThemePack, saveThemePack, ThemePack, ThemeAssetJob, listThemePacks, moveObjectBetweenPacks } from '../engine/themePacks';

interface ScenarioStudioProps {
  language: Language;
  onToggleLanguage: () => void;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** Ringkasan peringatan validasi untuk balasan ini. */
  validation?: { ok: boolean; errors: string[] };
}

const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

const WELCOME_ID =
  'Ceritakan game yang mau kamu buat. Contoh: "Mercenary di pedalaman Vietnam 1968, squad kecil, survival."\n\nAku akan perdalam ceritanya dulu. Kalau kamu sudah puas, bilang **"jadikan game"** — aku kompilasi jadi skenario dan panel kanan langsung bisa dimainkan.';
const WELCOME_EN =
  'Tell me the game you want to build. Example: "Mercenaries in the Vietnam jungle, 1968, small squad, survival."\n\nI will deepen the story first. When you are happy, say **"build it"** — I compile it into a scenario and the right panel becomes playable immediately.';

export const ScenarioStudio: React.FC<ScenarioStudioProps> = ({
  language,
  onToggleLanguage,
  onClose,
}) => {
  const CHAT_KEY = 'primus.scenario_chat.v1';

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    // Pulihkan riwayat chat dari refresh sebelumnya.
    try {
      const raw = window.localStorage.getItem(CHAT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(-60);
      }
    } catch {
      /* ignore */
    }
    return [];
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [scenario, setScenario] = useState<ScenarioPack | null>(() => loadScenarioDraft());
  const [previewKey, setPreviewKey] = useState(0);
  // Panel kanan bertab: Preview | JSON | Peta 2D | Aset 3D | Alur | Setting
  const [rightTab, setRightTab] = useState<'preview' | 'json' | 'map' | 'assets' | 'flow' | 'settings'>('preview');
  // Peta untuk campaign (di-edit di tab Peta 2D, ikut tersimpan saat Launch).
  // Digenerate dari SETTING skenario (bukan default) — sama dengan yang
  // digenerate preview saat boot (seeded → identik).
  const basePlacedRef = useRef<Map<string, Partial<PlacedWorldObject>> | null>(null);
  const [studioMap, setStudioMap] = useState<WorldMapData>(() => {
    if (scenario?.world) {
      const w = scenario.world;
      const generated = generateNewPlanetMap({
        name: scenario.title?.id ?? scenario.id,
        ecosystem: w.ecosystem,
        seed: w.seed ?? 1337,
        terrainPreset: w.terrainPreset ?? 'balanced',
        waterPreset: w.waterPreset ?? 'ponds',
        weather: 'clear',
        includeStarterBase: w.includeDefaultColony ?? true,
        includeStarterActors: false,
      });
      const withPlacements = applyPlacementsToMap(scenario, generated);
      savePreviewMap(withPlacements);
      basePlacedRef.current = new Map(
        (withPlacements.placedObjects ?? []).map((p) => [
          p.id,
          { x: p.x, z: p.z, rotY: p.rotY, scale: p.scale, yOffset: p.yOffset, objectId: p.objectId },
        ])
      );
      return withPlacements;
    }
    return DEFAULT_WORLD_MAP;
  });
  const [launchBusy, setLaunchBusy] = useState(false);
  // Snapshot penempatan AI (sebelum polesan pemain) — dasar diff placementEdits.
  const [assetsPackId, setAssetsPackId] = useState<string>('');
  const [assetsTick, setAssetsTick] = useState(0);
  const [titleImageBusy, setTitleImageBusy] = useState(false);
  const [titleImageError, setTitleImageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const persistMessages = (msgs: ChatMessage[]) => {
    try {
      window.localStorage.setItem(CHAT_KEY, JSON.stringify(msgs.slice(-60)));
    } catch {
      /* quota — ignore */
    }
  };

  // Riwayat chat bertahan antar refresh.
  useEffect(() => {
    persistMessages(messages);
  }, [messages]);

  // Draft terakhir dari sesi sebelumnya (kalau ada) langsung dipakai.
  useEffect(() => {
    const draft = loadScenarioDraft();
    if (draft) {
      setScenario(draft);
      setPreviewKey((k) => k + 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const validation = useMemo(
    () => (scenario ? validateScenarioPack(scenario) : null),
    [scenario]
  );

  // Terapkan daftar aset tema: buat/perbarui theme pack + beri tahu pemain.
  const applyThemeList = (
    list: { themeId: string; nameId?: string; nameEn?: string; assets: ThemeAssetJob[] }
  ): ThemePack => {
    const existing = getThemePack(list.themeId);
    const themePack: ThemePack = {
      id: list.themeId,
      nameId: list.nameId ?? existing?.nameId ?? list.themeId,
      nameEn: list.nameEn ?? existing?.nameEn ?? list.themeId,
      // Objek yang sudah jadi tetap dipertahankan; hanya antrian yang diperbarui.
      objects: existing?.objects ?? [],
      pending: list.assets,
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    saveThemePack(themePack);
    setThemeModalOpen(true);
    setMessages((prev) => [
      ...prev,
      {
        id: uid(),
        role: 'assistant',
        text:
          language === 'id'
            ? `🎨 Theme pack "${themePack.nameId}" siap — ${list.assets.length} aset dalam antrian generate. Buka Theme DB → "Generate" (±1 menit per aset) → "Aktifkan ke DB".`
            : `🎨 Theme pack "${themePack.nameEn}" ready — ${list.assets.length} assets queued. Open Theme DB → "Generate" (~1 min each) → "Activate".`,
      },
    ]);
    return themePack;
  };

  // Jalur DETERMINISTIK untuk daftar aset: endpoint SATU tugas dengan prompt
  // kecil — model tidak lagi bisa "recast"/menolak seperti di chat utama.
  const requestThemeList = async (
    description: string,
    opts?: { themeId?: string; themeName?: string }
  ): Promise<ThemePack> => {
    const ai = loadAiSettings();
    const res = await fetch('/api/studio/theme-list', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ai,
        themeId: opts?.themeId ?? scenario?.id ?? 'theme_custom',
        themeName: opts?.themeName ?? scenario?.title?.id ?? scenario?.title?.en,
        description,
        count: 16,
      }),
    });
    const data = await res.json() as {
      themeList?: { themeId: string; nameId?: string; nameEn?: string; assets: ThemeAssetJob[] };
      error?: string;
    };
    if (!res.ok || !data.themeList) throw new Error(data.error || `HTTP ${res.status}`);
    return applyThemeList(data.themeList);
  };

  // Nada terakhir dari pemain yang cukup panjang jadi deskripsi tema.
  const lastSubstantialUserText = (): string => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === 'user' && m.text.trim().length >= 12) return m.text.trim();
    }
    return scenario
      ? `${scenario.title?.id ?? scenario.title?.en ?? scenario.id}. ${scenario.tagline?.id ?? scenario.tagline?.en ?? ''}`
      : '';
  };

  // ================= CAMPAIGN — simpan ke disk + launch =================
  // Pack tema yang dirujuk skenario (id <themeId>_* di NPC/misi/cutscene).
  const pickCampaignTheme = (sc: ScenarioPack | null): ThemePack | null => {
    if (!sc) return null;
    const blob = JSON.stringify({ n: sc.npcs ?? [], m: sc.missions ?? [], c: sc.cutscenes ?? [] });
    const packs = listThemePacks();
    for (const p of packs) {
      if (blob.includes(`${p.id}_`)) return p;
    }
    return packs[0] ?? null;
  };

  // Peta hasil editing 2D untuk campaign ini (fetch dari disk bila pernah disimpan).
  useEffect(() => {
    if (!scenario) return;
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/campaign/get?name=${encodeURIComponent(scenario.id)}`);
        if (!res.ok || !alive) return;
        const data = (await res.json()) as { map?: WorldMapData | null };
        if (alive && data.map) {
          setStudioMap(data.map);
          savePreviewMap(data.map);
        }
      } catch {
        /* offline / belum ada — pakai default */
      }
    })();
    return () => {
      alive = false;
    };
  }, [scenario?.id]);

  const launchGame = async () => {
    if (!scenario) {
      setError(language === 'id' ? 'Belum ada skenario untuk di-launch.' : 'No scenario to launch yet.');
      return;
    }
    setLaunchBusy(true);
    try {
      const res = await fetch('/api/campaign/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: scenario.id,
          scenario,
          map: studioMap,
          theme: pickCampaignTheme(scenario),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text:
            language === 'id'
              ? `🚀 Campaign "${scenario.id}" tersimpan (skenario + peta 2D + tema). Game dibuka di tab baru.`
              : `🚀 Campaign "${scenario.id}" saved (scenario + 2D map + theme). Game opened in a new tab.`,
        },
      ]);
      window.open(`/launch?campaign=${encodeURIComponent(scenario.id)}`, '_blank');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal launch.');
    } finally {
      setLaunchBusy(false);
    }
  };

  // Update pengaturan dunia dari tab Setting — draft + preview ikut.
  const updateScenarioSettings = (patch: Partial<ScenarioPack>) => {
    setScenario((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch } as ScenarioPack;
      saveScenarioDraft(next);
      return next;
    });
    setPreviewKey((k) => k + 1);
  };

  // Snapshot penempatan AI sebagai dasar diff (panggil setiap generate map).
  const snapshotBasePlaced = (map: WorldMapData): void => {
    basePlacedRef.current = new Map(
      (map.placedObjects ?? []).map((p) => [
        p.id,
        { x: p.x, z: p.z, rotY: p.rotY, scale: p.scale, yOffset: p.yOffset, objectId: p.objectId },
      ])
    );
  };

  // DIFF polesan pemain → scenario.placementEdits (dipakai saat scatter ulang
  // oleh preview & launch — editan skala/rotasi/yOffset tidak hilang lagi).
  // Dorong peta terakhir ke preview (dibaca saat iframe boot).
  const pushPreviewMap = (map: WorldMapData): void => {
    savePreviewMap(map);
  };

  const syncPlacementEdits = (nextMap: WorldMapData): void => {
    setScenario((prev) => {
      if (!prev) return prev;
      const base = basePlacedRef.current;
      if (!base) return prev;
      const edits: Record<string, PlacementEdit> = { ...(prev.placementEdits ?? {}) };
      let changed = false;
      const nextPlaced = nextMap.placedObjects ?? [];
      for (const [id, baseP] of base) {
        const cur = nextPlaced.find((p) => p.id === id);
        if (!cur) {
          if (!edits[id]?.removed) {
            edits[id] = { ...edits[id], removed: true };
            changed = true;
          }
          continue;
        }
        const diff: PlacementEdit = {};
        if (cur.x !== baseP.x) diff.x = cur.x;
        if (cur.z !== baseP.z) diff.z = cur.z;
        if ((cur.rotY ?? 0) !== (baseP.rotY ?? 0)) diff.rotY = cur.rotY;
        if ((cur.scale ?? 1) !== (baseP.scale ?? 1)) diff.scale = cur.scale;
        if ((cur.yOffset ?? 0) !== (baseP.yOffset ?? 0)) diff.yOffset = cur.yOffset;
        if (Object.keys(diff).length > 0) {
          edits[id] = { ...edits[id], ...diff };
          changed = true;
        }
      }
      for (const p of nextPlaced) {
        if (!base.has(p.id) && !edits[p.id]) {
          edits[p.id] = {
            objectId: p.objectId,
            x: p.x,
            z: p.z,
            rotY: p.rotY,
            scale: p.scale ?? 1,
            yOffset: p.yOffset ?? 0,
          };
          changed = true;
        }
      }
      if (!changed) return prev;
      const next = { ...prev, placementEdits: edits };
      saveScenarioDraft(next);
      return next;
    });
  };

  // REGENERATE PETA: bangun ulang dunia dari Setting skenario (seeded →
  // identik dengan preview). newSeed = acak seed dulu supaya terrain baru.
  const regenerateStudioMap = (newSeed: boolean) => {
    if (!scenario) return;
    const baseWorld = scenario.world ?? { ecosystem: 'earth_temperate' as const, includeDefaultColony: false };
    const seed = newSeed ? Math.floor(Math.random() * 100000) : baseWorld.seed ?? 1337;
    const next: ScenarioPack = {
      ...scenario,
      world: { ...baseWorld, seed } as NonNullable<ScenarioPack['world']>,
    };
    setScenario(next);
    saveScenarioDraft(next);
    const regenerated = applyPlacementsToMap(
        next,
        generateNewPlanetMap({
          name: next.title?.id ?? next.id,
          ecosystem: next.world!.ecosystem,
          seed: next.world!.seed ?? 1337,
          terrainPreset: next.world!.terrainPreset ?? 'balanced',
          waterPreset: next.world!.waterPreset ?? 'ponds',
          weather: 'clear',
          includeStarterBase: next.world!.includeDefaultColony ?? true,
          includeStarterActors: false,
        })
    );
    savePreviewMap(regenerated);
    basePlacedRef.current = new Map(
      (regenerated.placedObjects ?? []).map((p) => [
        p.id,
        { x: p.x, z: p.z, rotY: p.rotY, scale: p.scale, yOffset: p.yOffset, objectId: p.objectId },
      ])
    );
    setStudioMap(regenerated);
    setPreviewKey((k) => k + 1);
    soundFX.playCraft();
  };

  // Buang peta campaign yang tersimpan di disk → Launch meng-generate ulang
  // dari Setting (seed/preset), editan 2D diabaikan.
  const discardCampaignMap = async () => {
    if (!scenario) return;
    try {
      await fetch('/api/campaign/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: scenario.id, scenario, map: null, theme: pickCampaignTheme(scenario) }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text:
            language === 'id'
              ? '🗺 Peta tersimpan dibuang — Launch akan menggenerate ulang dunia dari Setting (seed/preset).'
              : '🗺 Saved map discarded — Launch will regenerate the world from Settings (seed/preset).',
        },
      ]);
    } catch {
      setError(language === 'id' ? 'Gagal membuang peta.' : 'Failed to discard map.');
    }
  };

  const send = async () => {
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setError(null);
    soundFX.playClick();

    const userMsg: ChatMessage = { id: uid(), role: 'user', text };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setBusy(true);

    try {
      const ai = loadAiSettings();

      // INTENT daftar aset BARU → jalur deterministik (endpoint SATU tugas).
      // Pesan yang memakai aset EXISTING ("pakai aset vietnam yang ada") tetap
      // lewat chat biasa — AI sudah melihat daftar theme pack via themeHint.
      const mentionsAssets = /\b(aset|assets?)\b/i.test(text);
      const wantsCreate =
        /(buat(kan)?|generate|daftar(kaan)?|list(kan)?|tambah(kan)?|siapkan)\b[\s\S]{0,30}?\b(aset|assets?)\b/i.test(text) ||
        /\b(aset|assets?)\b[\s\S]{0,30}?\b(baru|generate|daftar|baru saja)\b/i.test(text);
      const wantsExisting =
        /(pakai|gunakan|memakai|dengan aset|yang ada|existing|tersedia|sudah ada|sama aset)\b/i.test(text);
      if (mentionsAssets && wantsCreate && !wantsExisting) {
        try {
          await requestThemeList(text);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Gagal membuat daftar aset.';
          setMessages((prev) => [...prev, { id: uid(), role: 'assistant', text: `⚠ ${msg}` }]);
        } finally {
          setBusy(false);
        }
        return;
      }

      const res = await fetch('/api/studio/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ai,
          messages: nextMessages
            .filter((m) => m.text.trim().length > 0)
            .map((m) => ({ role: m.role, content: m.text })),
          scenarioHint: scenario ? JSON.stringify(scenario) : undefined,
          // Daftar theme pack tersedia — supaya AI memakai aset yang sudah jadi.
          // Mars bawaan (astronot dll) HANYA muncul di hint bila pemain/skenario
          // menyebut Mars — tema lain tidak boleh tahu aset astronaut ada.
          themeHint: [
            ...listThemePacks().map((p) => ({
              id: p.id,
              name: p.nameEn,
              objectIds: p.objects.slice(0, 60).map((o) => o.id),
            })),
            ...(/(mars|primus|astronot|eva\b|sci-?fi|antariksa|koloni)/i.test(
              text + (scenario ? JSON.stringify(scenario) : '')
            )
              ? [
                  {
                    id: 'mars',
                    name: 'Mars / Primus (aset bawaan)',
                    objectIds: OBJECT_DATABASE.filter((m) => /^(chr_|fau_|bld_|itm_|wpn_)/.test(m.id))
                      .slice(0, 60)
                      .map((m) => m.id),
                  },
                ]
              : []),
          ],
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) throw new Error(data.error || `HTTP ${res.status}`);

      const reply = data.reply;

      // AI mengeluarkan JSON → validasi → kalau lolos, terapkan ke preview.
      const candidate = extractScenarioJson(reply);
      // Blok daftar aset TEMA → simpan sebagai theme pack (digerate background).
      const themeList = extractThemeListJson(reply);
      if (themeList) {
        void loadScenarioDraft(); // pastikan draft tersedia bila dipakai nanti
        applyThemeList(themeList);
      }
      let validationInfo: ChatMessage['validation'] | undefined;
      if (candidate) {
        const check = validateScenarioPack(candidate);
        validationInfo = { ok: check.ok, errors: check.errors };
        if (check.ok) {
          // Auto-fix dunia: skenario bertema jangan lahir di dunia Mars.
          const themed = fixWorldForThemedScenario(candidate, listThemePacks().map((p) => p.id));
          // AI kadang hanya menaratifkan — pastikan placement ADA: turunkan dari
          // struktur skenario + tema, buang id yang tidak terdaftar di DB.
          let final = themed;
          const known = (oid: string) =>
            OBJECT_DATABASE.some((m) => m.id === oid) ||
            listThemePacks().some((p) => p.objects.some((o) => o.id === oid));
          if (!final.placements || final.placements.length === 0) {
            const themePack = pickCampaignTheme(final);
            if (themePack) {
              const derived = derivePlacementsFromScenario(final, themePack).filter((pl) => known(pl.objectId));
              if (derived.length > 0) final = { ...final, placements: derived };
            }
          } else {
            const filtered = final.placements.filter((pl) => known(pl.objectId));
            if (filtered.length !== final.placements.length) final = { ...final, placements: filtered };
          }
          setScenario(final);
          saveScenarioDraft(final);
          // AI meregenerate peta: dunia baru dari world settings + placements.
          // REVISI TIDAK MERESET PEKERJAAN PEMAIN: bila terrain dasar sama
          // (ecosystem + preset), sungai/pond yang digambar, brush ketinggian,
          // level laut & ukuran peta DIPERTAHANKAN dari peta sebelumnya — hanya
          // placements & konten skenario yang diperbarui.
          if (final.world) {
            const prevMap = studioMap;
            const sameTerrain =
              scenario?.world?.ecosystem === final.world.ecosystem &&
              scenario?.world?.terrainPreset === final.world.terrainPreset &&
              scenario?.world?.seed === final.world.seed;
            const generated = generateNewPlanetMap({
              name: final.title?.id ?? final.id,
              ecosystem: final.world.ecosystem,
              seed: final.world.seed ?? 1337,
              terrainPreset: final.world.terrainPreset ?? 'balanced',
              waterPreset: final.world.waterPreset ?? 'ponds',
              weather: 'clear',
              includeStarterBase: final.world.includeDefaultColony ?? true,
              includeStarterActors: false,
            });
            if (sameTerrain) {
              generated.waterBodies = prevMap.waterBodies;
              generated.heightOverrides = prevMap.heightOverrides;
              if (prevMap.seaLevel != null) generated.seaLevel = prevMap.seaLevel;
            }
            const themedMap = applyPlacementsToMap(final, generated);
            savePreviewMap(themedMap);
            basePlacedRef.current = new Map(
              (themedMap.placedObjects ?? []).map((p) => [
                p.id,
                { x: p.x, z: p.z, rotY: p.rotY, scale: p.scale, yOffset: p.yOffset, objectId: p.objectId },
              ])
            );
            setStudioMap(themedMap);
          }
          setPreviewKey((k) => k + 1);
          soundFX.playCraft();
          // FALLBACK otomatis: skenario non-Mars TANPA blok tema — tapi jika
          // skenario sudah memakai pack yang ada, jangan buat tema baru.
          const eco = candidate.world?.ecosystem;
          const usesExistingPack = listThemePacks().some((p) =>
            JSON.stringify({ n: final.npcs ?? [], m: final.missions ?? [], c: final.cutscenes ?? [], pl: final.placements ?? [] }).includes(
              `${p.id}_`
            )
          );
          if (!themeList && !usesExistingPack && eco && eco !== 'mars') {
            const desc = `${candidate.title?.id ?? candidate.title?.en ?? candidate.id}. ${candidate.tagline?.id ?? candidate.tagline?.en ?? ''}`;
            requestThemeList(desc, { themeId: candidate.id }).catch(() => {
              /* chat utama tetap sukses; pemain bisa klik tombol 🎨 Aset */
            });
          }
        } else {
          setError(
            language === 'id'
              ? `Skenario dari AI belum valid (${check.errors.length} masalah). Balas "perbaiki" — detailnya ada di jendela JSON.`
              : `AI scenario is invalid (${check.errors.length} issues). Reply "fix it" — details are in the JSON view.`
          );
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text: stripJsonBlocks(reply) || (candidate ? '' : reply),
          validation: validationInfo,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI.';
      setError(msg);
      setMessages((prev) => [
        ...prev,
        { id: uid(), role: 'assistant', text: `⚠ ${msg}` },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const resetDraft = () => {
    soundFX.playWarning();
    clearScenarioDraft();
    setScenario(null);
    setPreviewKey((k) => k + 1);
    setError(null);
    setMessages([
      { id: uid(), role: 'assistant', text: language === 'id' ? WELCOME_ID : WELCOME_EN },
    ]);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-[#05070A] flex flex-col">
      {/* Top bar */}
      <header className="flex items-center justify-between gap-3 px-3 py-2 border-b border-[#2D3643] bg-[#0D1117] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Wand2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-display font-bold text-sm text-amber-300 whitespace-nowrap">
            {language === 'id' ? 'Scenario Studio' : 'Scenario Studio'}
          </span>
          {scenario && (
            <span className="text-[10px] font-mono-tabular text-slate-500 truncate">
              · {language === 'id' ? scenario.title?.id : scenario.title?.en}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleLanguage}
            className="px-2 py-1 text-[10px] font-mono-tabular border border-[#2D3643] text-slate-300 hover:border-amber-400"
          >
            {language === 'id' ? 'ID' : 'EN'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              soundFX.playClick();
              const desc = lastSubstantialUserText();
              if (!desc) {
                setMessages((prev) => [
                  ...prev,
                  {
                    id: uid(),
                    role: 'assistant',
                    text:
                      language === 'id'
                        ? 'Tulis dulu deskripsi temanya di chat (mis. "vietnam 1968, POW, hutan bambu"), lalu klik 🎨 Aset lagi.'
                        : 'Describe the theme in chat first (e.g. "vietnam 1968, POW, bamboo jungle"), then click 🎨 Assets.',
                  },
                ]);
                return;
              }
              setBusy(true);
              requestThemeList(desc)
                .catch((err) => {
                  const msg = err instanceof Error ? err.message : 'Gagal membuat daftar aset.';
                  setMessages((prev) => [...prev, { id: uid(), role: 'assistant', text: `⚠ ${msg}` }]);
                })
                .finally(() => setBusy(false));
            }}
            className="px-2 py-1 text-[10px] font-mono-tabular border border-emerald-500/50 text-emerald-300 hover:border-emerald-400 disabled:opacity-40"
          >
            {language === 'id' ? '🎨 Aset' : '🎨 Assets'}
          </button>
          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            className="px-2 py-1 text-[10px] font-mono-tabular border border-violet-500/50 text-violet-300 hover:border-violet-400"
          >
            {language === 'id' ? 'Theme DB' : 'Theme DB'}
          </button>
          <button
            type="button"
            onClick={() => setShowJson((v) => !v)}
            className="px-2 py-1 text-[10px] font-mono-tabular border border-[#2D3643] text-slate-300 hover:border-amber-400"
          >
            JSON
          </button>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* ================= PANEL CHAT ================= */}
        <section className="w-full md:w-[42%] min-w-0 flex flex-col border-r border-[#2D3643]">
          <div ref={listRef} className="flex-1 overflow-y-auto p-3 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap border ${
                    m.role === 'user'
                      ? 'bg-amber-500/10 border-amber-500/40 text-slate-100'
                      : 'bg-[#14181F] border-[#2D3643] text-slate-200'
                  }`}
                >
                  {m.text}
                  {m.validation && (
                    <div
                      className={`mt-2 pt-2 border-t text-[10px] font-mono-tabular flex items-center gap-1.5 ${
                        m.validation.ok
                          ? 'border-emerald-500/30 text-emerald-400'
                          : 'border-red-500/30 text-red-400'
                      }`}
                    >
                      {m.validation.ok ? (
                        <>
                          <Check className="w-3 h-3" />
                          {language === 'id' ? 'Skenario diterapkan ke preview' : 'Scenario applied to preview'}
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3 h-3" />
                          {language === 'id'
                            ? `${m.validation.errors.length} masalah validasi`
                            : `${m.validation.errors.length} validation issues`}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex items-center gap-2 text-[11px] text-slate-400 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                {language === 'id' ? 'AI sedang menulis...' : 'AI is writing...'}
              </div>
            )}
            {error && (
              <div className="px-3 py-2 bg-red-500/10 border border-red-500/40 text-[11px] text-red-300 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="p-2.5 border-t border-[#2D3643] bg-[#0D1117] space-y-2">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={3}
              placeholder={
                language === 'id'
                  ? 'Tulis ide atau revisi cerita... (Enter kirim, Shift+Enter baris baru)'
                  : 'Describe your idea or revision... (Enter sends, Shift+Enter new line)'
              }
              className="w-full px-2.5 py-2 bg-[#0B0D10] border border-[#2D3643] focus:border-amber-400 outline-none text-xs text-slate-100 resize-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy || !input.trim()}
                onClick={() => void send()}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-35 text-slate-950 font-display font-bold text-xs"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                {language === 'id' ? 'Kirim' : 'Send'}
              </button>
              <button
                type="button"
                disabled={busy || !scenario}
                onClick={() => {
                  if (!scenario) return;
                  soundFX.playCraft();
                  setPreviewKey((k) => k + 1);
                }}
                className="flex items-center gap-1.5 px-3 py-2 bg-[#14181F] border border-[#2D3643] hover:border-emerald-400 disabled:opacity-35 text-emerald-300 font-display font-semibold text-xs"
                title={language === 'id' ? 'Mulai ulang game dari awal' : 'Restart the game from the start'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {language === 'id' ? 'Reset' : 'Reset'}
              </button>
              <button
                type="button"
                onClick={resetDraft}
                className="px-2.5 py-2 bg-[#14181F] border border-[#2D3643] hover:border-red-400 text-red-300 text-xs"
                title={language === 'id' ? 'Buang draft & mulai ide baru' : 'Discard draft & start a new idea'}
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* ================= PANEL GAME (BERTAB) ================= */}
        <section className="hidden md:flex flex-1 min-w-0 flex-col bg-black relative">
          {/* Tab bar + Launch */}
          <div className="flex items-center gap-1 px-2 py-1.5 bg-[#11151D] border-b border-[#2D3643] shrink-0 overflow-x-auto">
            {(
              [
                ['preview', 'Preview'],
                ['json', 'JSON'],
                ['map', language === 'id' ? 'Peta 2D' : '2D Map'],
                ['assets', language === 'id' ? 'Aset 3D' : '3D Assets'],
                ['flow', language === 'id' ? 'Alur' : 'Flow'],
                ['settings', language === 'id' ? 'Setting' : 'Settings'],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  // Keluar dari tab Peta 2D → reload preview supaya polesan
                  // terakhir (placementEdits) ikut.
                  if (rightTab === 'map' && tab !== 'map') setPreviewKey((k) => k + 1);
                  setRightTab(tab);
                }}
                className={`px-2.5 py-1 text-[10px] font-mono-tabular border transition-colors ${
                  rightTab === tab
                    ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-[#2D3643]'
                }`}
              >
                {label}
              </button>
            ))}
            <div className="flex-1 min-w-2" />
            <button
              type="button"
              disabled={launchBusy || !scenario}
              onClick={() => void launchGame()}
              className="flex items-center gap-1.5 px-3 py-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 text-slate-950 font-display font-bold text-[11px] rounded-sm"
              title={language === 'id' ? 'Simpan campaign ke server & jalankan game' : 'Save campaign to disk & run the game'}
            >
              {launchBusy ? '...' : '🚀'} {language === 'id' ? 'Launch Game' : 'Launch Game'}
            </button>
          </div>

          {/* Preview — tetap hidup walau tab lain aktif (hanya disembunyikan) */}
          <div className={`${rightTab === 'preview' ? 'flex-1 min-h-0 relative flex' : 'hidden'} w-full`}>
            <iframe
              key={previewKey}
              src="/?studio=preview"
              title="Game preview"
              className="flex-1 w-full border-0 bg-[#0B0D10]"
            />
            {/* Status strip */}
            <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2 pointer-events-none">
              <div className="px-2 py-1 bg-black/75 border border-[#2D3643] text-[10px] font-mono-tabular text-slate-300 pointer-events-auto">
                {scenario
                  ? `${scenario.missions?.length ?? 0} misi · ${scenario.dialogues?.length ?? 0} dialog · ${
                      scenario.cutscenes?.length ?? 0
                    } cutscene`
                  : language === 'id'
                  ? 'Belum ada skenario'
                  : 'No scenario yet'}
              </div>
              {validation && (
                <div
                  className={`px-2 py-1 border text-[10px] font-mono-tabular ${
                    validation.ok
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                      : 'bg-red-500/15 border-red-500/50 text-red-300'
                  }`}
                >
                  {validation.ok
                    ? language === 'id'
                      ? 'Valid'
                      : 'Valid'
                    : `${validation.errors.length} error`}
                </div>
              )}
            </div>
          </div>

          {/* JSON */}
          {rightTab === 'json' && (
            <div className="flex-1 min-h-0 flex flex-col bg-[#0B0D10]">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#262E3A]">
                <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">
                  scenario.json
                </span>
                {validation && !validation.ok && (
                  <span className="text-[10px] text-red-400 font-mono-tabular">
                    {validation.errors[0]}
                  </span>
                )}
              </div>
              <pre className="flex-1 overflow-auto p-3 text-[10px] leading-relaxed font-mono-tabular text-slate-400">
                {scenario ? JSON.stringify(scenario, null, 2) : '// belum ada skenario'}
              </pre>
            </div>
          )}

          {/* Peta 2D — editor lengkap, hasil edit ikut tersimpan di campaign */}
          {rightTab === 'map' && (
            <div className="flex-1 min-h-0 relative flex flex-col">
              {/* Toolbar regenerate peta */}
              <div className="flex items-center gap-2 px-2 py-1.5 bg-[#11151D] border-b border-[#2D3643] shrink-0 flex-wrap">
                <button
                  type="button"
                  disabled={!scenario}
                  onClick={() => regenerateStudioMap(false)}
                  className="px-2.5 py-1 bg-[#14181F] border border-[#2D3643] hover:border-emerald-400 text-slate-200 text-[10px] font-mono-tabular disabled:opacity-35"
                  title={language === 'id' ? 'Bangun ulang dunia dari seed & preset di Setting' : 'Rebuild the world from seed & preset in Settings'}
                >
                  ↺ {language === 'id' ? 'Regenerate dari Setting' : 'Regenerate from Settings'}
                </button>
                <button
                  type="button"
                  disabled={!scenario}
                  onClick={() => regenerateStudioMap(true)}
                  className="px-2.5 py-1 bg-[#14181F] border border-[#2D3643] hover:border-amber-400 text-slate-200 text-[10px] font-mono-tabular disabled:opacity-35"
                  title={language === 'id' ? 'Acak seed baru → terrain sama sekali berbeda' : 'Randomize seed → completely new terrain'}
                >
                  🎲 {language === 'id' ? 'Seed Baru' : 'New Seed'}
                </button>
                <button
                  type="button"
                  disabled={!scenario}
                  onClick={() => void discardCampaignMap()}
                  className="px-2.5 py-1 bg-[#14181F] border border-[#2D3643] hover:border-red-400 text-slate-400 hover:text-red-300 text-[10px] font-mono-tabular disabled:opacity-35"
                  title={language === 'id' ? 'Buang peta tersimpan di campaign — Launch generate ulang dari Setting' : 'Discard the saved campaign map — Launch regenerates from Settings'}
                >
                  🗑 {language === 'id' ? 'Buang Peta Tersimpan' : 'Discard Saved Map'}
                </button>
                <span className="text-[10px] text-slate-500 font-mono-tabular ml-1">
                  {language === 'id'
                    ? 'Dunia digenerate dari seed/preset di tab Setting — deterministik, sama dengan preview.'
                    : 'The world is generated from seed/preset in Settings — deterministic, same as the preview.'}
                </span>
              </div>
              <WorldMapEditor2D
                language={language}
                worldMap={studioMap}
                initialCenter={scenario?.spawn ?? { x: 11, z: 13 }}
                playerPos={scenario?.spawn ?? { x: 11, z: 13 }}
                onChangeWorldMap={(updater) => {
                  setStudioMap((prev) => {
                    const next = updater(prev);
                    syncPlacementEdits(next);
                    savePreviewMap(next);
                    return next;
                  });
                }}
                onResetMap={() => setStudioMap(DEFAULT_WORLD_MAP)}
                onImportMap={(jsonText: string) => {
                  try {
                    const parsed = JSON.parse(jsonText) as WorldMapData;
                    if (!parsed || typeof parsed !== 'object') return false;
                    setStudioMap(parsed);
                    return true;
                  } catch {
                    return false;
                  }
                }}
                onNotify={(msg: string) => {
                  setMessages((prev) => [...prev, { id: uid(), role: 'assistant', text: msg }]);
                }}
                onCenterChange={() => {
                  /* kamera editor internal */
                }}
                onTestIn3D={() => {
                  setPreviewKey((k) => k + 1);
                  setRightTab('preview');
                }}
              />
            </div>
          )}

          {/* Aset 3D — Database Objek penuh (preview 3D, animasi, generator) per theme */}
          {rightTab === 'assets' && (
            <div className="flex-1 min-h-0 relative flex flex-col bg-[#0B0D10]">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-[#2D3643] bg-[#11151D] shrink-0 flex-wrap">
                <span className="text-[10px] text-slate-500 font-mono-tabular">Theme:</span>
                <select
                  value={assetsPackId || listThemePacks()[0]?.id || ''}
                  onChange={(e) => setAssetsPackId(e.target.value)}
                  className="px-2 py-1 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs"
                >
                  {listThemePacks().map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameEn} ({p.objects.length} aset)
                    </option>
                  ))}
                </select>
                {pickCampaignTheme(scenario) && (
                  <span className="px-2 py-1 bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono-tabular">
                    ✓ {language === 'id' ? 'Campaign memakai' : 'Campaign uses'}: {pickCampaignTheme(scenario)!.id}
                  </span>
                )}
                <div className="flex-1" />
                <button
                  type="button"
                  onClick={() => setThemeModalOpen(true)}
                  className="px-3 py-1.5 bg-violet-500 hover:bg-violet-400 text-slate-950 font-display font-bold text-[11px]"
                >
                  {language === 'id' ? 'Kelola Theme Pack' : 'Manage Theme Packs'}
                </button>
              </div>
              {listThemePacks().length > 0 ? (
                <ObjectDatabaseView
                  language={language}
                  packFilter={assetsPackId || listThemePacks()[0]?.id}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs font-mono-tabular">
                  <span>
                    {language === 'id'
                      ? 'Belum ada theme pack — minta AI membuat tema, atau generate aset via chat.'
                      : 'No theme pack yet — ask the AI to create a theme, or generate assets via chat.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setThemeModalOpen(true)}
                    className="px-3 py-1.5 bg-violet-500 hover:bg-violet-400 text-slate-950 font-display font-bold text-[11px]"
                  >
                    {language === 'id' ? 'Buka Theme DB' : 'Open Theme DB'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Alur campaign — rantai misi */}
          {rightTab === 'flow' && (
            <div className="flex-1 min-h-0 overflow-auto p-4 bg-[#0B0D10]">
              {scenario?.missions?.length ? (
                <div className="space-y-0">
                  {scenario.missions.map((m, idx) => (
                    <div key={m.id}>
                      <div className="px-3 py-2 bg-[#11151D] border border-[#242C38]">
                        <div className="flex items-center gap-2">
                          <span className="px-1.5 py-0.5 bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono-tabular">
                            {idx + 1}
                          </span>
                          <span className="font-display font-bold text-slate-200 text-xs">
                            {language === 'id' ? m.titleId : m.titleEn}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono-tabular">D{m.difficulty}</span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 leading-snug">
                          {language === 'id' ? m.briefId : m.briefEn}
                        </div>
                        {m.grantsFlags && m.grantsFlags.length > 0 && (
                          <div className="mt-1 text-[10px] text-emerald-400/80 font-mono-tabular">
                            ↳ flag: {m.grantsFlags.join(', ')}
                          </div>
                        )}
                      </div>
                      {idx < scenario.missions!.length - 1 && (
                        <div className="pl-6 py-0.5 text-slate-600 text-xs">↓</div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-slate-500 text-xs font-mono-tabular">
                  {language === 'id'
                    ? 'Belum ada misi — minta AI membuat skenario dulu.'
                    : 'No missions yet — ask the AI to create a scenario first.'}
                </div>
              )}
            </div>
          )}

          {/* Setting — pengaturan dunia skenario */}
          {rightTab === 'settings' && (
            <div className="flex-1 min-h-0 overflow-auto p-4 bg-[#0B0D10] space-y-3">
              {!scenario ? (
                <div className="text-slate-500 text-xs font-mono-tabular">
                  {language === 'id' ? 'Belum ada skenario.' : 'No scenario yet.'}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-500 font-mono-tabular">Judul (ID)</span>
                      <input
                        value={scenario.title?.id ?? ''}
                        onChange={(e) =>
                          updateScenarioSettings({ title: { ...scenario.title, id: e.target.value } })
                        }
                        className="w-full px-2 py-1 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-500 font-mono-tabular">Title (EN)</span>
                      <input
                        value={scenario.title?.en ?? ''}
                        onChange={(e) =>
                          updateScenarioSettings({ title: { ...scenario.title, en: e.target.value } })
                        }
                        className="w-full px-2 py-1 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-500 font-mono-tabular">Ecosystem</span>
                      <select
                        value={scenario.world?.ecosystem ?? 'mars'}
                        onChange={(e) =>
                          updateScenarioSettings({
                            world: {
                              ...scenario.world,
                              ecosystem: e.target.value,
                              includeDefaultColony: scenario.world?.includeDefaultColony ?? false,
                            } as NonNullable<ScenarioPack['world']>,
                          })
                        }
                        className="w-full px-2 py-1 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs"
                      >
                        {['mars', 'earth_temperate', 'earth_archipelago', 'ice_europa', 'volcanic_io', 'alien_biolum'].map(
                          (eco) => (
                            <option key={eco} value={eco}>
                              {eco}
                            </option>
                          )
                        )}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-500 font-mono-tabular">Terrain Preset</span>
                      <select
                        value={scenario.world?.terrainPreset ?? 'balanced'}
                        onChange={(e) =>
                          updateScenarioSettings({
                            world: {
                              ...scenario.world,
                              terrainPreset: e.target.value,
                              includeDefaultColony: scenario.world?.includeDefaultColony ?? false,
                            } as NonNullable<ScenarioPack['world']>,
                          })
                        }
                        className="w-full px-2 py-1 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs"
                      >
                        {['balanced', 'river_valley', 'archipelago', 'highlands', 'flat_sandbox'].map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[10px] text-slate-500 font-mono-tabular">Seed</span>
                      <input
                        type="number"
                        value={scenario.world?.seed ?? 1337}
                        onChange={(e) =>
                          updateScenarioSettings({
                            world: {
                              ...scenario.world,
                              seed: Number(e.target.value) || 1337,
                              includeDefaultColony: scenario.world?.includeDefaultColony ?? false,
                            } as NonNullable<ScenarioPack['world']>,
                          })
                        }
                        className="w-full px-2 py-1 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs font-mono-tabular"
                      />
                    </label>
                    <label className="flex items-center gap-2 pt-4">
                      <input
                        type="checkbox"
                        checked={scenario.world?.includeDefaultColony ?? true}
                        onChange={(e) =>
                          updateScenarioSettings({
                            world: {
                              ...scenario.world,
                              includeDefaultColony: e.target.checked,
                            } as NonNullable<ScenarioPack['world']>,
                          })
                        }
                        className="accent-amber-400"
                      />
                      <span className="text-[11px] text-slate-300">
                        {language === 'id' ? 'Koloni Primus tampil' : 'Show Primus colony'}
                      </span>
                    </label>
                  </div>

                  {/* TITLE SCREEN — gambar judul */}
                  <div className="pt-2 space-y-2 border-t border-[#242C38]">
                    <span className="text-[10px] text-slate-500 font-mono-tabular uppercase tracking-wider">
                      {language === 'id' ? 'Layar Judul — Gambar Latar' : 'Title Screen — Backdrop Image'}
                    </span>
                    <textarea
                      value={scenario.titleScreen?.imagePrompt ?? ''}
                      onChange={(e) =>
                        updateScenarioSettings({
                          titleScreen: {
                            ...scenario.titleScreen,
                            imagePrompt: e.target.value,
                          },
                        })
                      }
                      rows={2}
                      placeholder={
                        language === 'id'
                          ? 'Deskripsi visual sinematik untuk latar layar judul (mis. hutan bambu kabut pagi, heli jatuh di ceruk)'
                          : 'Cinematic visual description for the title backdrop (e.g. misty bamboo jungle, downed heli in a ravine)'
                      }
                      className="w-full px-2 py-1.5 bg-[#14181F] border border-[#2D3643] text-slate-200 text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={titleImageBusy || !scenario.titleScreen?.imagePrompt?.trim()}
                        onClick={() => {
                          setTitleImageBusy(true);
                          setTitleImageError(null);
                          void (async () => {
                            try {
                              const res = await fetch('/api/campaign/title-image', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  name: scenario.id,
                                  prompt: scenario.titleScreen?.imagePrompt ?? '',
                                }),
                              });
                              const data = (await res.json()) as { url?: string; error?: string };
                              if (!res.ok || !data.url) throw new Error(data.error || `HTTP ${res.status}`);
                              updateScenarioSettings({
                                titleScreen: {
                                  ...scenario.titleScreen,
                                  imageUrl: data.url,
                                },
                              });
                            } catch (err) {
                              setTitleImageError(err instanceof Error ? err.message : 'Gagal generate.');
                            } finally {
                              setTitleImageBusy(false);
                            }
                          })();
                        }}
                        className="px-3 py-1.5 bg-sky-500/20 border border-sky-400/60 hover:bg-sky-400 hover:text-slate-950 text-sky-300 font-display font-bold text-[11px] disabled:opacity-35"
                      >
                        {titleImageBusy
                          ? language === 'id'
                            ? 'Menggambar…'
                            : 'Drawing…'
                          : language === 'id'
                          ? '🎨 Generate Gambar Judul'
                          : '🎨 Generate Title Image'}
                      </button>
                      {scenario.titleScreen?.imageUrl && (
                        <span className="text-[10px] text-emerald-400 font-mono-tabular">
                          ✓ {scenario.titleScreen.imageUrl}
                        </span>
                      )}
                    </div>
                    {titleImageError && (
                      <div className="text-[10px] text-red-400 font-mono-tabular">{titleImageError}</div>
                    )}
                    <div className="text-[10px] text-slate-500 font-mono-tabular">
                      {language === 'id'
                        ? 'Tanpa GEMINI_API_KEY: latar prosedural per-ecosystem tetap dipakai otomatis.'
                        : 'Without GEMINI_API_KEY: the per-ecosystem procedural backdrop is used automatically.'}
                    </div>
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono-tabular">
                    {language === 'id'
                      ? 'Perubahan langsung diterapkan ke preview & draft.'
                      : 'Changes apply to the preview & draft instantly.'}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* JSON drawer */}
      {showJson && (
        <div className="h-[38vh] border-t border-[#2D3643] bg-[#0B0D10] flex flex-col shrink-0">
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#262E3A]">
            <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">
              scenario.json
            </span>
            {validation && !validation.ok && (
              <span className="text-[10px] text-red-400 font-mono-tabular">
                {validation.errors[0]}
              </span>
            )}
          </div>
          <pre className="flex-1 overflow-auto p-3 text-[10px] leading-relaxed font-mono-tabular text-slate-400">
            {scenario ? JSON.stringify(scenario, null, 2) : '// belum ada skenario'}
          </pre>
        </div>
      )}

      {/* Theme pack manager (database aset per tema) */}
      {themeModalOpen && (
        <ThemePackModal
          language={language}
          onClose={() => {
            soundFX.playClick();
            setThemeModalOpen(false);
            // Tema baru bisa berisi model untuk skenario — refresh preview.
            setPreviewKey((k) => k + 1);
          }}
          onThemeChanged={() => {
            // Draft sudah diretarget ke aset tema — muat ulang ke state studio
            // agar chat/JSON tidak stale, lalu preview re-boot.
            setScenario(loadScenarioDraft());
            setPreviewKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
};
