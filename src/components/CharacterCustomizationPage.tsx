import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  RotateCcw,
  UserPlus,
} from 'lucide-react';
import {
  DEFAULT_PLAYER_NAME,
  DEFAULT_PLAYER_OBJECT_ID,
  PROTAGONIST_DEFAULT_SKILLS,
  SkillKey,
  SKILL_LABELS,
} from '../engine/battleSystem';
import { OBJECT_DATABASE, GameObjectMeta } from '../engine/voxelObjectCatalog';
import { getCustomBlueprint } from '../engine/customVoxelRegistry';
import { getBakedObjectThumbnail } from '../engine/objectThumbnailBaker';
import { Language } from '../types/game';
import { soundFX } from '../utils/sound';

export interface CharacterCustomizationResult {
  name: string;
  objectId: string;
  skills: Record<SkillKey, number>;
}

interface CharacterCustomizationPageProps {
  language: Language;
  onBack: () => void;
  onStart: (result: CharacterCustomizationResult) => void;
  /** Bila di-set (campaign bertema): hanya karakter dalam daftar ini yang tersedia. */
  allowedObjectIds?: string[];
}

/** Models available for the main character: all humanoid character rigs in the object database.
 *  Campaign bertema: dibatasi ke karakter theme pack (astronaut Mars tidak muncul). */
function getCharacterModelOptions(allowedObjectIds?: string[]): GameObjectMeta[] {
  const base = OBJECT_DATABASE.filter((m) => m.category === 'character' && m.rigKind === 'biped');
  if (!allowedObjectIds || allowedObjectIds.length === 0) return base;
  const allowed = new Set(allowedObjectIds);
  const themed = base.filter((m) => allowed.has(m.id));
  return themed.length > 0 ? themed : base;
}

const SKILL_ORDER: SkillKey[] = [
  'handgun',
  'rifle',
  'blade',
  'heavy',
  'medical',
  'tech',
  'administ',
  'street',
];

const Thumb: React.FC<{ objectId: string; alt: string; className?: string }> = ({
  objectId,
  alt,
  className = 'w-16 h-16',
}) => {
  const src = useMemo(() => getBakedObjectThumbnail(objectId), [objectId]);
  if (!src) {
    return (
      <div
        className={`${className} bg-[#0B0D10] border border-[#262E3A] flex items-center justify-center text-[10px] font-mono-tabular text-slate-500`}
      >
        2D
      </div>
    );
  }
  return (
    <img src={src} alt={alt} draggable={false} className={`${className} object-contain select-none`} />
  );
};

export const CharacterCustomizationPage: React.FC<CharacterCustomizationPageProps> = ({
  language,
  onBack,
  onStart,
  allowedObjectIds,
}) => {
  const modelOptions = useMemo(() => getCharacterModelOptions(allowedObjectIds), [allowedObjectIds]);
  const [workerName, setWorkerName] = useState<string>(DEFAULT_PLAYER_NAME);
  const [selectedObjectId, setSelectedObjectId] = useState<string>(
    () => getCharacterModelOptions(allowedObjectIds)[0]?.id ?? DEFAULT_PLAYER_OBJECT_ID
  );
  const [skills, setSkills] = useState<Record<SkillKey, number>>(() => ({
    ...PROTAGONIST_DEFAULT_SKILLS,
  }));

  const selectedModel = modelOptions.find((m) => m.id === selectedObjectId) ?? modelOptions[0];

  const resetSkills = () => {
    soundFX.playClick();
    setSkills({ ...PROTAGONIST_DEFAULT_SKILLS });
  };

  const handleStart = () => {
    soundFX.playCraft();
    onStart({
      name: workerName.trim() || DEFAULT_PLAYER_NAME,
      objectId: selectedObjectId,
      skills: { ...skills },
    });
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-slate-100 flex flex-col">
      {/* Header */}
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between border-b border-[#2D3643] px-6 py-4">
        <button
          type="button"
          onClick={() => {
            soundFX.playClick();
            onBack();
          }}
          className="flex items-center gap-2 px-3 py-1.5 border border-[#2D3643] bg-[#14181F] text-slate-300 hover:border-amber-400 hover:text-amber-400 text-sm font-display font-semibold transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'id' ? 'Kembali' : 'Back'}</span>
        </button>
        <span className="font-display text-lg font-bold text-amber-400">
          {language === 'id' ? 'Customisasi Karakter Utama' : 'Main Character Customization'}
        </span>
        <span className="w-24 text-right text-[11px] font-mono-tabular text-slate-500">
          {language === 'id' ? 'Langkah 2/2' : 'Step 2/2'}
        </span>
      </div>

      <main className="max-w-6xl w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
        {/* Model picker (2D list) */}
        <section className="lg:col-span-7 bg-[#14181F] border border-[#2D3643] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-bold text-sm text-slate-100">
              {language === 'id' ? 'Pilih Model Karakter' : 'Choose Character Model'}
            </h2>
            <span className="text-[10px] font-mono-tabular text-slate-500">
              {modelOptions.length} {language === 'id' ? 'tersedia' : 'available'}
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-snug">
            {language === 'id'
              ? 'Pilih penampilan karakter utama dari database. Mengganti model tidak mengubah skill — skill hanya berubah jika tombol [Reset Skill] ditekan.'
              : 'Pick the main character look from the database. Changing the model does not change skills — skills only change when [Reset Skill] is pressed.'}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {modelOptions.map((m) => {
              const active = m.id === selectedObjectId;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    soundFX.playClick();
                    setSelectedObjectId(m.id);
                  }}
                  className={`relative text-left border p-3 flex flex-col items-center gap-2 transition-colors ${
                    active
                      ? 'bg-[#1C222B] border-amber-400'
                      : 'bg-[#0B0D10] border-[#262E3A] hover:border-slate-500'
                  }`}
                >
                  {active && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 bg-amber-500 text-slate-950 flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                  <Thumb objectId={m.id} alt={language === 'id' ? m.nameId : m.nameEn} className="w-14 h-14" />
                  <span className="text-[11px] font-display font-semibold text-slate-200 text-center leading-tight line-clamp-2">
                    {language === 'id' ? m.nameId : m.nameEn}
                  </span>
                  {allowedObjectIds ? (
                    // Campaign bertema: tampilkan PERAN karakter, bukan biome Mars
                    (() => {
                      const role = getCustomBlueprint(m.id)?.role ?? 'enemy';
                      const roleLabel =
                        role === 'hero'
                          ? language === 'id'
                            ? 'HERO'
                            : 'HERO'
                          : role === 'npc'
                          ? language === 'id'
                            ? 'PENDUDUK'
                            : 'NPC'
                          : language === 'id'
                          ? 'MUSUH'
                          : 'ENEMY';
                      const roleColor =
                        role === 'hero'
                          ? 'text-amber-300'
                          : role === 'npc'
                          ? 'text-emerald-300'
                          : 'text-red-300';
                      return (
                        <span className={`text-[9px] font-mono-tabular uppercase ${roleColor}`}>
                          {roleLabel}
                        </span>
                      );
                    })()
                  ) : (
                    <span className="text-[9px] font-mono-tabular text-slate-500 uppercase">
                      {m.biome === 'all' ? 'Mars' : m.biome}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Name + Skills */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-[#14181F] border border-[#2D3643] p-5 space-y-4">
            <div>
              <label htmlFor="custom-worker-name" className="block text-xs font-mono-tabular text-slate-400 mb-2">
                {language === 'id' ? 'Nama Karakter Utama' : 'Main Character Name'}
              </label>
              <input
                id="custom-worker-name"
                type="text"
                maxLength={24}
                value={workerName}
                onChange={(e) => setWorkerName(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#0B0D10] border border-[#2D3643] text-slate-100 text-sm focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-3 bg-[#0B0D10] border border-[#262E3A] p-3">
              <Thumb objectId={selectedObjectId} alt="" className="w-14 h-14 shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-amber-300 truncate">
                  {language === 'id' ? selectedModel?.nameId : selectedModel?.nameEn}
                </div>
                <div className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                  {language === 'id' ? selectedModel?.descriptionId : selectedModel?.descriptionEn}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-[#14181F] border border-[#2D3643] p-5 space-y-3 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-slate-100">
                {language === 'id' ? 'Skill' : 'Skills'}
              </h3>
              <button
                type="button"
                onClick={resetSkills}
                className="px-2.5 py-1.5 text-[11px] font-display font-bold border border-red-400/70 bg-red-500/15 text-red-300 hover:bg-red-500 hover:text-slate-950 flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Reset Skill' : 'Reset Skill'}</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              {language === 'id'
                ? 'Skill tetap apa adanya saat mengganti model. Tekan [Reset Skill] untuk mengembalikan ke nilai default.'
                : 'Skills stay as-is when switching models. Press [Reset Skill] to restore default values.'}
            </p>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {SKILL_ORDER.map((key) => {
                const label = SKILL_LABELS[key];
                const value = skills[key] ?? 0;
                return (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono-tabular text-slate-300 truncate">
                      {language === 'id' ? label.id : label.en}
                    </span>
                    <span className="text-[11px] font-mono-tabular font-bold text-sky-300 tabular-nums">
                      {value}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStart}
            className="w-full px-5 py-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>{language === 'id' ? 'Mulai Permainan' : 'Start Game'}</span>
          </button>
        </section>
      </main>
    </div>
  );
};
