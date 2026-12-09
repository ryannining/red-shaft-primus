import React, { useEffect, useState } from 'react';
import {
  Boxes,
  Download,
  Loader2,
  Package,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';
import { OBJECT_DATABASE } from '../engine/voxelObjectCatalog';
import { loadScenarioDraft, saveScenarioDraft } from '../engine/scenarioDraft';
import { retargetScenarioToTheme } from '../engine/scenarioPack';
import {
  ThemeAssetJob,
  ThemePack,
  activateThemePack,
  deactivateThemePack,
  deleteThemePack,
  exportThemePackJson,
  getThemePack,
  listThemePacks,
  parseThemePackJson,
  saveThemePack,
} from '../engine/themePacks';
import {
  getThemeAgentStatus,
  pauseThemeAgent,
  stopThemeAgent,
  subscribeThemeAgent,
  runThemeAgent,
} from '../engine/themeAgent';

interface ThemePackModalProps {
  language: Language;
  onClose: () => void;
  /** Dipanggil setelah tema berubah — viewport rebuild bila perlu. */
  onThemeChanged: () => void;
}

export const ThemePackModal: React.FC<ThemePackModalProps> = ({
  language,
  onClose,
  onThemeChanged,
}) => {
  const [packs, setPacks] = useState<ThemePack[]>(() => listThemePacks());
  const [selectedId, setSelectedId] = useState<string | null>(
    () => listThemePacks()[0]?.id ?? null
  );
  const [agent, setAgent] = useState(getThemeAgentStatus());
  const [nameInput, setNameInput] = useState('');
  const fileRef = React.useRef<HTMLInputElement | null>(null);

  useEffect(() => subscribeThemeAgent(setAgent), []);

  const refresh = () => setPacks(listThemePacks());
  const selected = selectedId ? getThemePack(selectedId) ?? null : null;

  const createPack = () => {
    const id = nameInput
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    if (!id) return;
    if (packs.some((p) => p.id === id)) return;
    soundFX.playCraft();
    const pack: ThemePack = {
      id,
      nameId: nameInput.trim(),
      nameEn: nameInput.trim(),
      objects: [],
      pending: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    saveThemePack(pack);
    setNameInput('');
    refresh();
    setSelectedId(id);
  };

  const startGeneration = (pack: ThemePack) => {
    soundFX.playCraft();
    refresh();
    void runThemeAgent(pack, { onPackUpdate: () => refresh() });
  };

  const activate = (pack: ThemePack) => {
    soundFX.playCraft();
    const applied = activateThemePack(pack);
    // Retarget skenario aktif: objectIds chr_/fau_ hasil recast → aset tema
    // (berdasarkan peran hero/boss/musuh/NPC). Draft diperbarui → preview
    // re-boot memakai id bertema.
    const draft = loadScenarioDraft();
    if (draft) saveScenarioDraft(retargetScenarioToTheme(draft, pack));
    onThemeChanged();
    refresh();
    setPacks(listThemePacks());
    void applied;
  };

  const deactivate = (pack: ThemePack) => {
    soundFX.playClick();
    deactivateThemePack(pack);
    onThemeChanged();
  };

  const removePack = (pack: ThemePack) => {
    if (agent.running && agent.current?.startsWith(pack.id)) stopThemeAgent();
    deactivateThemePack(pack);
    deleteThemePack(pack.id);
    refresh();
    if (selectedId === pack.id) setSelectedId(null);
  };

  const exportPack = (pack: ThemePack) => {
    const blob = new Blob([exportThemePackJson(pack)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `theme_${pack.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importPack = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseThemePackJson(String(reader.result));
      if (!parsed) return;
      saveThemePack(parsed);
      refresh();
      setSelectedId(parsed.id);
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-black/80 flex items-center justify-center p-2.5 md:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          soundFX.playClick();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-3xl max-h-[88vh] bg-[#0B0D10] border border-[#2D3643] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#2D3643] bg-[#14181F]">
          <div className="flex items-center gap-2">
            <Boxes className="w-4 h-4 text-violet-400" />
            <h2 className="font-display font-bold text-sm text-violet-300">
              {language === 'id' ? 'Theme Pack — Database Aset Tema' : 'Theme Pack — Themed Asset Database'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onClose();
            }}
            className="p-1 text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Create new */}
        <div className="px-4 py-3 border-b border-[#262E3A] flex items-center gap-2">
          <input
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder={language === 'id' ? 'Nama tema baru (mis. Vietnam 1968)' : 'New theme name (e.g. Vietnam 1968)'}
            className="flex-1 px-2.5 py-1.5 bg-[#0B0D10] border border-[#2D3643] focus:border-violet-400 outline-none text-xs text-slate-100"
          />
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              createPack();
            }}
            disabled={!nameInput.trim()}
            className="flex items-center gap-1 px-3 py-1.5 bg-violet-500 hover:bg-violet-400 disabled:opacity-35 text-slate-950 font-display font-bold text-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            {language === 'id' ? 'Buat' : 'Create'}
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="p-1.5 border border-[#2D3643] text-slate-300 hover:border-amber-400"
            title={language === 'id' ? 'Impor theme pack JSON' : 'Import theme pack JSON'}
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importPack(f);
              e.target.value = '';
            }}
          />
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {packs.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-500 border border-[#232A35]">
              {language === 'id'
                ? 'Belum ada theme pack. Buat satu, lalu minta AI di Scenario Studio mengisi daftar asetnya.'
                : 'No theme packs yet. Create one, then ask the Studio AI to fill its asset list.'}
            </div>
          )}

          {packs.map((pack) => {
            const isSelected = pack.id === selectedId;
            const inDb = pack.objects.every((o) =>
              OBJECT_DATABASE.some((m) => m.id === o.id)
            );
            return (
              <div key={pack.id} className="border border-[#262E3A] bg-[#10141B]">
                <button
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setSelectedId(isSelected ? null : pack.id);
                  }}
                  className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-display font-bold text-xs text-slate-100 truncate">
                      {pack.nameId}{' '}
                      <span className="text-[9px] font-mono-tabular text-slate-500">
                        {pack.id}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono-tabular text-slate-500">
                      {pack.objects.length} aset · {pack.pending.length}{' '}
                      {language === 'id' ? 'tugas tertunda' : 'pending jobs'}
                    </div>
                  </div>
                  {inDb && pack.objects.length > 0 && (
                    <span className="text-[9px] font-mono-tabular px-1.5 py-0.5 border border-emerald-500/50 bg-emerald-500/10 text-emerald-300 shrink-0">
                      {language === 'id' ? 'AKTIF' : 'ACTIVE'}
                    </span>
                  )}
                </button>

                {isSelected && (
                  <div className="border-t border-[#262E3A] p-3 space-y-3">
                    {/* Objects */}
                    <div className="space-y-1.5">
                      {pack.objects.length === 0 && (
                        <div className="text-[10px] text-slate-400 space-y-1.5">
                          <div>
                            {language === 'id'
                              ? 'Belum ada aset. Cara mengisinya:'
                              : 'No assets yet. How to fill it:'}
                          </div>
                          <div className="text-slate-300 leading-relaxed">
                            1.{' '}
                            {language === 'id'
                              ? 'Tutup panel ini, tulis deskripsi tema di chat (mis. "vietnam 1968, POW, hutan bambu"), lalu klik tombol 🎨 Aset di header. Daftar aset dibuat deterministik — tanpa menolak.'
                              : 'Close this panel, describe the theme in chat (e.g. "vietnam 1968, POW, bamboo jungle"), then click the 🎨 Assets button in the header. The asset list is generated deterministically — no refusals.'}
                            <br />
                            2.{' '}
                            {language === 'id'
                              ? 'Daftar masuk otomatis ke antrian tema ini.'
                              : 'The list auto-fills this theme queue.'}
                            <br />
                            3.{' '}
                            {language === 'id'
                              ? 'Kembali ke sini, klik "Generate" — background agent bekerja ±1 menit per aset.'
                              : 'Come back here, click "Generate" — background agent runs ~1 min per asset.'}
                          </div>
                        </div>
                      )}
                      {pack.objects.map((o) => (
                        <div
                          key={o.id}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 bg-[#0B0D10] border border-[#232A35]"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-200 truncate">
                              {o.nameId} <span className="text-slate-500">· {o.category}</span>
                            </div>
                            <div className="text-[9px] font-mono-tabular text-slate-500">{o.id}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              soundFX.playClick();
                              const next = { ...pack, objects: pack.objects.filter((x) => x.id !== o.id) };
                              saveThemePack(next);
                              deactivateThemePack({ ...pack, objects: [o] });
                              onThemeChanged();
                              refresh();
                            }}
                            className="p-1 text-slate-500 hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    {/* Pending jobs */}
                    {pack.pending.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-mono-tabular uppercase text-slate-500">
                          {language === 'id' ? 'Antrian generate' : 'Generation queue'}
                        </div>
                        {pack.pending.map((j: ThemeAssetJob) => (
                          <div
                            key={j.id}
                            className="flex items-center justify-between gap-2 px-2 py-1 bg-[#0B0D10] border border-[#232A35]"
                          >
                            <span className="text-[10px] text-slate-300 truncate">{j.id}</span>
                            <span className="text-[9px] font-mono-tabular text-slate-500 uppercase">
                              {j.category}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {pack.pending.length > 0 && (
                        <button
                          type="button"
                          disabled={agent.running}
                          onClick={() => startGeneration(pack)}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-violet-500 hover:bg-violet-400 disabled:opacity-35 text-slate-950 font-display font-bold text-[11px]"
                        >
                          {agent.running ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Package className="w-3.5 h-3.5" />
                          )}
                          {language === 'id'
                            ? `Generate ${pack.pending.length} aset`
                            : `Generate ${pack.pending.length} assets`}
                        </button>
                      )}
                      {pack.objects.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => activate(pack)}
                            className="px-3 py-1.5 bg-emerald-500/15 border border-emerald-500/60 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300 font-display font-semibold text-[11px]"
                          >
                            {language === 'id' ? 'Aktifkan ke DB' : 'Activate to DB'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deactivate(pack)}
                            className="px-3 py-1.5 border border-[#2D3643] hover:border-slate-400 text-slate-300 font-display font-semibold text-[11px]"
                          >
                            {language === 'id' ? 'Nonaktifkan' : 'Deactivate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => exportPack(pack)}
                            className="flex items-center gap-1 px-2.5 py-1.5 border border-[#2D3643] hover:border-amber-400 text-slate-300 text-[11px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            JSON
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => removePack(pack)}
                        className="flex items-center gap-1 px-2.5 py-1.5 border border-red-500/40 hover:bg-red-500 hover:text-slate-950 text-red-400 text-[11px] ml-auto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {language === 'id' ? 'Hapus tema' : 'Delete theme'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Agent status */}
        {(agent.running || agent.paused || agent.done > 0) && (
          <div className="border-t border-[#262E3A] bg-[#14181F] px-4 py-2.5 flex items-center gap-3 text-[11px] font-mono-tabular">
            {agent.running ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400 shrink-0" />
            ) : (
              <Package className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            )}
            <span className="text-slate-300">
              {agent.running
                ? `${agent.current ?? '...'} · ${agent.done}/${agent.total}${
                    agent.failed ? ` · gagal ${agent.failed}` : ''
                  }`
                : `${language === 'id' ? 'Selesai' : 'Done'}: ${agent.done}, ${
                    language === 'id' ? 'gagal' : 'failed'
                  }: ${agent.failed}`}
            </span>
            <div className="flex-1" />
            {agent.running && (
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  agent.paused ? pauseThemeAgent(false) : pauseThemeAgent(true);
                }}
                className="flex items-center gap-1 px-2 py-1 border border-[#2D3643] text-slate-300 hover:border-amber-400"
              >
                {agent.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                {agent.paused ? 'Lanjut' : 'Pause'}
              </button>
            )}
            {agent.running && (
              <button
                type="button"
                onClick={() => {
                  soundFX.playClick();
                  stopThemeAgent();
                }}
                className="flex items-center gap-1 px-2 py-1 border border-red-500/40 text-red-300 hover:bg-red-500 hover:text-slate-950"
              >
                <X className="w-3 h-3" />
                Stop
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
